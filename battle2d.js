import { assets } from '../core/assets.js';
import { sound } from '../core/audio.js';

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function randRange(a, b) {
  return a + Math.random() * (b - a);
}

// Distance from point (px, py) to line segment (x1, y1)-(x2, y2)
function distPointToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / len2;
  t = clamp(t, 0, 1);
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

export class Battle2DEngine {
  constructor(canvas, state, uiHooks) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.state = state;
    this.ui = uiHooks; // { updateHud, showToast, openMenu, onCutIn }

    this.running = false;
    this.rafId = null;
    this.lastTime = 0;

    // Turn state: 'player_menu' | 'player_rhythm' | 'boss_attack' | 'transition'
    this.mode = 'player_menu';
    this.keys = {};

    // Arena dimensions (computed in resize)
    this.w = 960;
    this.h = 540;
    this.arena = { x: 200, y: 180, w: 560, h: 320 };

    // Player soul(s)
    this.player = { x: 480, y: 340, r: 7, grazeR: 25, invuln: 0 };
    this.playerRight = { x: 640, y: 340, r: 7, grazeR: 25, invuln: 0 };

    // Boss visual state
    this.bossVisual = { shake: 0, flash: 0, bobT: 0, slashAnim: 0 };

    // Active skill entities
    this.activeSkill = null;
    this.projectiles = [];
    this.blackHoles = [];
    this.twilightTelegraphs = [];
    this.twilightSlashes = [];
    this.lasers = [];
    this.comets = [];
    this.particles = [];
    this.floatingTexts = [];
    this.splitActive = false;
    this.splitTimer = 0;
    this.cornerSafeZones = false;
    this.cornerBlinkTimer = 0;

    // Black hole escape state
    this.bhCapture = null; // { hole, presses, ticks, tickTimer, isWeak }

    // Rhythm mini-game state
    this.rhythm = {
      active: false,
      pos: 0, // 0..1
      dir: 1,
      hitsRemaining: 4,
      hitFlash: 0
    };

    this._onKeyDown = (e) => this.handleKeyDown(e);
    this._onKeyUp = (e) => { this.keys[e.code] = false; };
    this._onResize = () => this.resize();
  }

  start() {
    this.running = true;
    this.resize();
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('resize', this._onResize);

    this.enterPlayerTurn();
    this.lastTime = performance.now();
    const loop = (now) => {
      if (!this.running) return;
      const dt = Math.min(0.05, (now - this.lastTime) / 1000);
      this.lastTime = now;
      this.update(dt);
      this.render();
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  destroy() {
    this.running = false;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('resize', this._onResize);
    this.ui.hideBlackHolePrompt();
    this.ui.hideSplitOverlay();
  }

  resize() {
    const rect = this.canvas.parentElement.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.w = Math.max(640, rect.width);
    this.h = Math.max(400, rect.height);
    this.canvas.width = Math.floor(this.w * dpr);
    this.canvas.height = Math.floor(this.h * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const aw = Math.min(680, this.w * 0.68);
    const ah = Math.min(340, this.h * 0.60);
    this.arena = {
      x: (this.w - aw) / 2,
      y: this.h - ah - 18,
      w: aw,
      h: ah
    };
  }

  handleKeyDown(e) {
    this.keys[e.code] = true;

    // P key for Black Hole escape
    if (e.code === 'KeyP' && this.bhCapture) {
      e.preventDefault();
      this.pressBlackHoleEscape();
      return;
    }

    // Rhythm attack strike
    if (this.mode === 'player_rhythm' && (e.code === 'Space' || e.code === 'KeyZ' || e.code === 'Enter')) {
      e.preventDefault();
      this.triggerRhythmHit();
    }
  }

  pressBlackHoleEscape() {
    if (!this.bhCapture) return;
    this.bhCapture.presses++;
    sound.tone(420 + this.bhCapture.presses * 140, 0.08, 'triangle', 0.14);
    this.ui.updateBlackHolePrompt(this.bhCapture.presses, this.bhCapture.ticks);

    if (this.bhCapture.presses >= 3) {
      const hole = this.bhCapture.hole;
      const wasWeak = this.bhCapture.isWeak;
      this.bhCapture = null;
      this.ui.hideBlackHolePrompt();
      if (!wasWeak) {
        // Escaped main Black Hole -> immediately spawn 50 non-overlapping curved stars (20 left, 10 center, 20 right)!
        this.ui.showToast('✦ 블랙홀 탈출 성공! 휘어진 별 50개(좌20·중10·우20) 폭발!');
        this.spawn50CurvedStarsFromBlackHole(hole.x, hole.y);
      } else {
        this.ui.showToast('✦ 약한 블랙홀에서 탈출!');
      }
      this.blackHoles = this.blackHoles.filter((b) => b !== hole);
    }
  }

  enterPlayerTurn() {
    if (this.state.finished) return;
    this.clearSkillEntities();
    this.state.startPlayerTurn();
    this.mode = 'player_menu';
    this.ui.showTurnDeck(true);
    this.ui.setDialogue(this.getPhaseDialogue());
    this.ui.updateHud();
  }

  getPhaseDialogue() {
    if (this.state.inForm2) return '⚡ 제2형태 [아스트라]: 남은 불씨 3! 어떤 공격도 1 데미지만 입는다!';
    const p = this.state.getCurrentPhase();
    if (p === 1) return '✦ 성운의 수호자 아스트라가 별빛의 검을 겨누고 있다.';
    if (p === 2) return '✦ 황혼의 각성! 아스트라의 공세가 한층 빨라졌다.';
    return '✦ 종말의 은하! 아스트라의 모든 궤적이 광속으로 폭주하고 있다!';
  }

  startRhythmAttack() {
    if (this.mode !== 'player_menu') return;
    this.mode = 'player_rhythm';
    this.rhythm.active = true;
    this.rhythm.pos = 0.02;
    this.rhythm.dir = 1;
    this.rhythm.hitsRemaining = this.state.getStrikesForTurn();
    this.ui.showRhythmBar(true, this.rhythm.hitsRemaining);
  }

  triggerRhythmHit() {
    if (!this.rhythm.active || this.mode !== 'player_rhythm') return;
    // Distance from center (0.5):
    // Black: |d| <= 0.03 (10.2x)
    // Red: |d| <= 0.11 (5.8x)
    // Yellow: |d| <= 0.26 (3.7x)
    // Green: |d| <= 0.42 (1.5x)
    // Outside: miss/1.0x
    const d = Math.abs(this.rhythm.pos - 0.5);
    let mult = 1.0;
    let label = '빗나감 ×1.0';
    let color = '#94a3b8';

    if (d <= 0.035) {
      mult = Number(this.state.cfg.multBlack) || 10.2;
      label = `완벽한 심연! ×${mult}`;
      color = '#ffffff';
    } else if (d <= 0.115) {
      mult = Number(this.state.cfg.multRed) || 5.8;
      label = `붉은 일격! ×${mult}`;
      color = '#fb7185';
    } else if (d <= 0.265) {
      mult = Number(this.state.cfg.multYellow) || 3.7;
      label = `노란 섬광! ×${mult}`;
      color = '#facc15';
    } else if (d <= 0.425) {
      mult = Number(this.state.cfg.multGreen) || 1.5;
      label = `초록 베기 ×${mult}`;
      color = '#34d399';
    }

    const res = this.state.applyPlayerAttack(mult, label);
    sound.playHit(mult);
    this.bossVisual.shake = Math.min(18, 5 + mult);
    this.bossVisual.flash = 0.25;
    this.bossVisual.slashAnim = 0.35;

    this.addFloatingText(
      this.w / 2 + randRange(-50, 50),
      this.arena.y - 60,
      `-${res.dealt} (${label})`,
      color,
      20
    );
    this.spawnBurst(this.w / 2, this.arena.y - 80, color, 16);

    this.rhythm.hitsRemaining--;
    this.ui.updateRhythmResult(label, this.rhythm.hitsRemaining);
    this.ui.updateHud();

    if (this.state.finished) return;

    if (this.rhythm.hitsRemaining <= 0) {
      this.rhythm.active = false;
      this.ui.showRhythmBar(false, 0);
      this.mode = 'transition';
      setTimeout(() => {
        if (this.running && !this.state.finished) this.startBossTurn();
      }, 450);
    } else {
      // Reset cursor smoothly for next combo hit
      this.rhythm.pos = this.rhythm.dir > 0 ? 0.04 : 0.96;
    }
  }

  performGuard() {
    this.state.playerGuardMult = 0.5;
    this.ui.showToast('🛡 방어 태세! 이번 턴 받는 피해 50% 감소');
    this.mode = 'transition';
    this.ui.showTurnDeck(false);
    setTimeout(() => {
      if (this.running && !this.state.finished) this.startBossTurn();
    }, 350);
  }

  performScan() {
    const spd = this.state.getSkillSpeedValue();
    const hpStr = this.state.shieldBroken
      ? `HP ${Math.ceil(this.state.bossHp)}/${this.state.bossMaxHp}`
      : `외곽 보호막 ${Math.ceil(this.state.bossShield)}/${this.state.bossShieldMax} (체력 위장 중)`;
    this.ui.setDialogue(`✦ [분석] 아스트라 — ${hpStr} | 현재 스킬 스피드: ${spd}/5000 | 제2형태 남은 불씨: ${this.state.form2Hp}`);
  }

  startBossTurn(forcedSkillId = null) {
    if (this.state.finished) return;
    this.clearSkillEntities();
    this.ui.showTurnDeck(false);
    this.mode = 'boss_attack';

    this.player.x = this.arena.x + this.arena.w / 2;
    this.player.y = this.arena.y + this.arena.h / 2;
    this.player.invuln = 0;

    const skillId = forcedSkillId ?? this.state.pickNextSkillId();
    this.launchSkill(skillId);
  }

  clearSkillEntities() {
    this.activeSkill = null;
    this.projectiles = [];
    this.blackHoles = [];
    this.twilightTelegraphs = [];
    this.twilightSlashes = [];
    this.lasers = [];
    this.comets = [];
    this.bhCapture = null;
    this.splitActive = false;
    this.splitTimer = 0;
    this.cornerSafeZones = false;
    this.cornerBlinkTimer = 0;
    this.ui.hideBlackHolePrompt();
    this.ui.hideSplitOverlay();
  }

  launchSkill(skillId) {
    sound.playSkillCast(skillId);
    const spdMult = this.state.getSpeedMultiplier();
    const qtyMult = this.state.getQuantityMultiplier();
    const durMult = Number(this.state.cfg.bossAttackDuration) || 1.0;
    const sizeMult = Number(this.state.cfg.bossProjectileSize) || 1.0;

    const names = {
      1: '스킬 1 : 블랙홀 소환',
      2: '스킬 2 : 은하수의 검',
      3: '스킬 3 : 공허의 검',
      4: '스킬 4 : 황혼의 검',
      5: '스킬 5 : 은하수 레이저',
      6: '스킬 6 : 휘어진 별',
      7: '스킬 7 : 별빛 화살',
      8: '스킬 8 : 혜성 충돌',
      9: '각성기 9 : 은하 절단',
      10: '궁극기 10 : 최후의 일격'
    };
    this.ui.setSkillBanner(names[skillId] || `스킬 ${skillId}`);

    switch (skillId) {
      case 1: {
        // 블랙홀 소환: move player to center, 1 dmg every 0.1s, P x3 escape
        const cx = this.arena.x + this.arena.w / 2;
        const cy = this.arena.y + this.arena.h / 2;
        this.player.x = cx;
        this.player.y = cy;
        const bh = { x: cx, y: cy, radius: 52 * sizeMult, pull: 260, rot: 0, isDeath: false };
        this.blackHoles.push(bh);
        this.bhCapture = { hole: bh, presses: 0, ticks: 0, tickTimer: 0, isWeak: false };
        this.ui.showBlackHolePrompt();
        this.activeSkill = { id: 1, elapsed: 0, duration: 5.5 * durMult, extraWait: 0 };
        break;
      }

      case 2: {
        // 은하수의 검: top/bottom/side swords aimed at player. Hit=30, Graze=50!
        const count = Math.round(10 * qtyMult);
        this.activeSkill = {
          id: 2,
          elapsed: 0,
          duration: 5.0 * durMult,
          spawnInterval: (3.2 * durMult) / Math.max(4, count),
          spawnTimer: 0,
          spawned: 0,
          maxSpawns: count,
          hitCount: 0,
          hiddenActive: false,
          hiddenTimer: 0,
          spdMult,
          sizeMult
        };
        break;
      }

      case 3: {
        // 공허의 검: darker, thinner, 0.2s purple trail, NO graze dmg!
        const count = Math.round(10 * qtyMult);
        this.activeSkill = {
          id: 3,
          elapsed: 0,
          duration: 5.2 * durMult,
          spawnInterval: (3.2 * durMult) / Math.max(4, count),
          spawnTimer: 0,
          spawned: 0,
          maxSpawns: count,
          hitTriggered: false,
          outcomeTriggered: false,
          spdMult,
          sizeMult
        };
        break;
      }

      case 4: {
        // 황혼의 검: 6s, 20~100 slashes, slow -> faster, angle 14..45 deg, 2s red warning box
        const hpRatio = this.state.getBossHpRatio();
        const totalSlashes = clamp(Math.round((20 + (1 - hpRatio) * 65) * qtyMult), 20, 100);
        const totalTime = 6.0 * durMult;
        // Generate progressive accelerating spawn timestamps between 0 and totalTime - 2.0
        const spawnWindow = Math.max(1.8, totalTime - 1.5);
        const times = [];
        for (let i = 0; i < totalSlashes; i++) {
          // u in [0..1]; u^0.65 compresses later spawns so interval starts slow and gets faster
          const u = i / Math.max(1, totalSlashes - 1);
          times.push(Math.pow(u, 0.65) * spawnWindow);
        }
        this.activeSkill = {
          id: 4,
          elapsed: 0,
          duration: spawnWindow + 2.5,
          times,
          nextIdx: 0,
          sizeMult
        };
        break;
      }

      case 5: {
        // 은하수: 3s laser, 1 dmg/0.1s, 50% 3-way split, hp===70 -> 별빛의 베임
        const split3 = Math.random() < 0.5;
        const angles = split3 ? [-0.36, 0, 0.36] : [0];
        const cx = this.arena.x + this.arena.w / 2;
        const topY = this.arena.y - 25;
        angles.forEach((ang) => {
          this.lasers.push({
            x1: cx,
            y1: topY,
            angle: Math.PI / 2 + ang,
            width: 36 * sizeMult,
            duration: 3.0 * durMult,
            elapsed: 0,
            tickTimer: 0,
            sweepDir: ang === 0 ? (Math.random() < 0.5 ? 1 : -1) : Math.sign(ang)
          });
        });
        this.ui.showToast(split3 ? '🌌 은하수가 3갈래로 분열했습니다!' : '🌌 은하수 광선 발사!');
        this.activeSkill = { id: 5, elapsed: 0, duration: 3.2 * durMult };
        break;
      }

      case 6: {
        // 휘어진 별: 3~99 stars curve & follow player, 1~33 random dmg, 10% chance heal boss +20
        const hpRatio = this.state.getBossHpRatio();
        const count = clamp(Math.round((16 + (1 - hpRatio) * 60) * qtyMult), 3, 99);
        if (Math.random() < 0.10) {
          if (!this.state.inForm2 && this.state.shieldBroken) {
            this.state.bossHp = Math.min(this.state.bossMaxHp, this.state.bossHp + 20);
            this.addFloatingText(this.w / 2, this.arena.y - 50, '+20 HP 회복!', '#34d399', 18);
            this.ui.showToast('✨ 휘어진 별의 공명! 보스 HP +20 회복!');
          }
        }
        this.activeSkill = {
          id: 6,
          elapsed: 0,
          duration: 5.5 * durMult,
          spawnTimer: 0,
          spawned: 0,
          total: count,
          interval: (3.2 * durMult) / Math.max(3, count),
          spdMult,
          sizeMult
        };
        break;
      }

      case 7: {
        // 별빛 화살: 50 non-overlapping arrows (20 left, 10 center homing 4s, 20 right), 5 dmg, 5% -> HP=1 + hidden skill 2
        this.activeSkill = {
          id: 7,
          elapsed: 0,
          duration: 6.2 * durMult,
          hiddenTriggered: false,
          hiddenTimer: 0,
          spdMult,
          sizeMult
        };
        this.spawn50StarlightArrows(spdMult, sizeMult);
        break;
      }

      case 8: {
        // 혜성 충돌: random Solar System planet crashes -> player 별빛의 베임; 30% boss 별빛의 베임 10s + immediate player turn
        const planet = assets.planets[Math.floor(Math.random() * assets.planets.length)];
        const tx = randRange(this.arena.x + 80, this.arena.x + this.arena.w - 80);
        const ty = randRange(this.arena.y + 70, this.arena.y + this.arena.h - 70);
        this.comets.push({
          planet,
          x: tx - 260,
          y: ty - 340,
          tx,
          ty,
          progress: 0,
          speed: 1.15 * spdMult,
          impacted: false,
          fade: 1.0
        });
        this.ui.showToast(`☄ 태양계 행성 [${planet.name}] 충돌 경보!`);
        this.activeSkill = { id: 8, elapsed: 0, duration: 3.2 * durMult };
        break;
      }

      case 9: {
        // 은하 절단: split screen Left (WASD) / Right (Arrows) for 10s, summons Black Hole + center strike!
        this.splitActive = true;
        this.splitTimer = 10.0 * durMult;
        this.ui.showSplitOverlay(true);
        const cx = this.arena.x + this.arena.w / 2;
        const cy = this.arena.y + this.arena.h / 2;
        this.player.x = this.arena.x + this.arena.w * 0.25;
        this.player.y = cy;
        this.playerRight.x = this.arena.x + this.arena.w * 0.75;
        this.playerRight.y = cy;
        this.playerRight.invuln = 0;

        this.blackHoles.push({ x: cx, y: cy, radius: 44, pull: 45, rot: 0, isDeath: false });
        // Center severance strike telegraph -> hit
        this.twilightTelegraphs.push({
          x1: cx, y1: this.arena.y,
          x2: cx, y2: this.arena.y + this.arena.h,
          angle: Math.PI / 2,
          timer: 0,
          delay: 0.9,
          width: 34,
          isSeverance: true
        });
        this.activeSkill = {
          id: 9,
          elapsed: 0,
          duration: 10.2 * durMult,
          barrageTimer: 0,
          spdMult,
          sizeMult
        };
        break;
      }

      case 10: {
        // 최후의 일격: 0.3s green corner blinks every 0.15s -> drop HP to 1 -> countless barrage (corners invincible!)
        this.cornerSafeZones = true;
        this.cornerBlinkTimer = 0;
        this.activeSkill = {
          id: 10,
          elapsed: 0,
          duration: 6.0 * durMult,
          hpDropped: false,
          barrageTimer: 0,
          spdMult,
          sizeMult
        };
        this.ui.showToast('⚡ 최후의 일격! 녹색 모서리 무적공간으로 대피하세요!');
        break;
      }
    }
  }

  // Non-overlapping 50 curved stars (20 left, 10 center, 20 right)
  spawn50CurvedStarsFromBlackHole(ox, oy) {
    const spd = 210 * this.state.getSpeedMultiplier();
    const size = 15 * (Number(this.state.cfg.bossProjectileSize) || 1.0);
    const groups = [
      { count: 20, baseAngle: Math.PI, spread: 1.05, curve: -0.95, tag: 'L' },
      { count: 10, baseAngle: Math.PI / 2, spread: 0.65, curve: 0.0, tag: 'C' },
      { count: 20, baseAngle: 0, spread: 1.05, curve: 0.95, tag: 'R' }
    ];
    let idx = 0;
    groups.forEach((g) => {
      for (let i = 0; i < g.count; i++) {
        const t = g.count === 1 ? 0 : (i / (g.count - 1)) - 0.5;
        const ang = g.baseAngle + t * g.spread;
        const ringDelayOffset = (i % 4) * 18; // radial stagger guarantees non-overlap!
        this.projectiles.push({
          kind: 'curved_star',
          x: ox + Math.cos(ang) * (24 + ringDelayOffset),
          y: oy + Math.sin(ang) * (24 + ringDelayOffset),
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          curveRate: g.curve * (0.8 + (i % 3) * 0.15),
          dmg: 8,
          r: size,
          age: 0,
          life: 4.5,
          noOverlapRadius: size * 2.1,
          id: idx++
        });
      }
    });
  }

  // Non-overlapping 50 Starlight Arrows: 20 left-curving, 10 center (4s homing), 20 right-curving
  spawn50StarlightArrows(spdMult, sizeMult) {
    const spd = 240 * spdMult;
    const r = 13 * sizeMult;
    const topY = this.arena.y - 24;
    const cx = this.arena.x + this.arena.w / 2;

    // 20 Left-curving arrows (spaced cleanly on left lane)
    for (let i = 0; i < 20; i++) {
      const col = i % 5;
      const row = Math.floor(i / 5);
      const sx = this.arena.x + 28 + col * 36;
      const sy = topY - row * 42;
      this.projectiles.push({
        kind: 'starlight_arrow',
        x: sx, y: sy,
        vx: -40 * spdMult, vy: spd * 0.95,
        curveX: 110 * spdMult, // curves toward player horizontally
        homingTime: 0,
        dmg: 5, r, age: 0, life: 5.5,
        fromSkill7: true,
        noOverlapRadius: r * 2.0
      });
    }

    // 10 Center homing arrows (follow player for 4s!)
    for (let i = 0; i < 10; i++) {
      const sx = cx - 90 + i * 20;
      const sy = topY - (i % 2) * 34;
      this.projectiles.push({
        kind: 'starlight_arrow',
        x: sx, y: sy,
        vx: 0, vy: spd * 0.88,
        curveX: 0,
        homingTime: 4.0,
        speedMag: spd * 0.92,
        dmg: 5, r, age: 0, life: 5.8,
        fromSkill7: true,
        noOverlapRadius: r * 2.0
      });
    }

    // 20 Right-curving arrows
    for (let i = 0; i < 20; i++) {
      const col = i % 5;
      const row = Math.floor(i / 5);
      const sx = this.arena.x + this.arena.w - 28 - col * 36;
      const sy = topY - row * 42;
      this.projectiles.push({
        kind: 'starlight_arrow',
        x: sx, y: sy,
        vx: 40 * spdMult, vy: spd * 0.95,
        curveX: -110 * spdMult,
        homingTime: 0,
        dmg: 5, r, age: 0, life: 5.5,
        fromSkill7: true,
        noOverlapRadius: r * 2.0
      });
    }
  }

  triggerHiddenSwordStorm(skillObj) {
    if (skillObj.hiddenActive) return;
    skillObj.hiddenActive = true;
    skillObj.hiddenTimer = 3.8;
    skillObj.duration = Math.max(skillObj.duration, skillObj.elapsed + 4.0);
    this.ui.showToast('⚡ 히든 스킬 발동! 시계·반시계 20검 동시 회전!');
    sound.playSkillCast(2);

    const cx = this.arena.x + this.arena.w / 2;
    const cy = this.arena.y + this.arena.h / 2;
    const r = 14 * (Number(this.state.cfg.bossProjectileSize) || 1.0);
    const spd = 250 * this.state.getSpeedMultiplier();

    // 20 Clockwise + 20 Counter-Clockwise swords simultaneously
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      [-1, 1].forEach((dir) => {
        const dist = dir > 0 ? 220 : 250;
        const sx = cx + Math.cos(a) * dist;
        const sy = cy + Math.sin(a) * dist;
        const tang = a + dir * (Math.PI / 2 + 0.35);
        this.projectiles.push({
          kind: 'milky_sword',
          x: sx, y: sy,
          vx: Math.cos(tang) * spd,
          vy: Math.sin(tang) * spd,
          spinDir: dir * 1.4,
          dmg: 30,
          grazeDmg: 50,
          r,
          age: 0,
          life: 4.0,
          isHiddenSword: true
        });
      });
    }
  }

  spawnDirectionalSword(kind, spdMult, sizeMult) {
    const side = Math.floor(Math.random() * 4); // 0:top, 1:bottom, 2:left, 3:right
    let sx, sy;
    if (side === 0) { sx = randRange(this.arena.x, this.arena.x + this.arena.w); sy = this.arena.y - 45; }
    else if (side === 1) { sx = randRange(this.arena.x, this.arena.x + this.arena.w); sy = this.arena.y + this.arena.h + 45; }
    else if (side === 2) { sx = this.arena.x - 45; sy = randRange(this.arena.y, this.arena.y + this.arena.h); }
    else { sx = this.arena.x + this.arena.w + 45; sy = randRange(this.arena.y, this.arena.y + this.arena.h); }

    const ang = Math.atan2(this.player.y - sy, this.player.x - sx);
    const spd = (kind === 'void_sword' ? 340 : 300) * spdMult;
    this.projectiles.push({
      kind,
      x: sx, y: sy,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd,
      dmg: kind === 'void_sword' ? 25 : 30,
      grazeDmg: kind === 'void_sword' ? 0 : 50,
      r: (kind === 'void_sword' ? 10 : 14) * sizeMult,
      age: 0,
      life: 4.5,
      trail: []
    });
  }

  update(dt) {
    this.bossVisual.bobT += dt;
    if (this.bossVisual.shake > 0) this.bossVisual.shake = Math.max(0, this.bossVisual.shake - dt * 28);
    if (this.bossVisual.flash > 0) this.bossVisual.flash = Math.max(0, this.bossVisual.flash - dt);
    if (this.bossVisual.slashAnim > 0) this.bossVisual.slashAnim = Math.max(0, this.bossVisual.slashAnim - dt);

    this.state.update(dt);
    if (this.state.finished) return;

    // Rhythm cursor update
    if (this.mode === 'player_rhythm' && this.rhythm.active) {
      const rSpd = 1.45 * (Number(this.state.cfg.rhythmSpeed) || 1.0);
      this.rhythm.pos += this.rhythm.dir * rSpd * dt;
      if (this.rhythm.pos >= 1) { this.rhythm.pos = 1; this.rhythm.dir = -1; }
      if (this.rhythm.pos <= 0) { this.rhythm.pos = 0; this.rhythm.dir = 1; }
      this.ui.updateRhythmCursor(this.rhythm.pos);
    }

    if (this.mode === 'boss_attack') {
      this.updatePlayerMovement(dt);
      this.updateActiveSkill(dt);
      this.updateBlackHoles(dt);
      this.updateTwilight(dt);
      this.updateLasers(dt);
      this.updateComets(dt);
      this.updateProjectiles(dt);
    }

    // Particles & floating texts
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }
    for (let i = this.floatingTexts.length - 1; i >= 0; i--) {
      const ft = this.floatingTexts[i];
      ft.y -= 28 * dt;
      ft.life -= dt;
      if (ft.life <= 0) this.floatingTexts.splice(i, 1);
    }

    if (this.state.forcedPlayerTurnRequested && this.mode === 'boss_attack') {
      this.state.forcedPlayerTurnRequested = false;
      this.enterPlayerTurn();
      return;
    }

    this.ui.updateHud();
  }

  updatePlayerMovement(dt) {
    const moveSpd = Number(this.state.cfg.playerMoveSpeed) || 260;

    if (this.player.invuln > 0) this.player.invuln = Math.max(0, this.player.invuln - dt);
    if (this.playerRight.invuln > 0) this.playerRight.invuln = Math.max(0, this.playerRight.invuln - dt);

    if (this.splitActive) {
      // Left player: WASD strictly!
      let lx = 0, ly = 0;
      if (this.keys['KeyA']) lx -= 1;
      if (this.keys['KeyD']) lx += 1;
      if (this.keys['KeyW']) ly -= 1;
      if (this.keys['KeyS']) ly += 1;
      if (lx || ly) {
        const len = Math.hypot(lx, ly);
        this.player.x += (lx / len) * moveSpd * dt;
        this.player.y += (ly / len) * moveSpd * dt;
      }
      const midX = this.arena.x + this.arena.w / 2;
      this.player.x = clamp(this.player.x, this.arena.x + 12, midX - 14);
      this.player.y = clamp(this.player.y, this.arena.y + 12, this.arena.y + this.arena.h - 12);

      // Right player: Arrow keys strictly!
      let rx = 0, ry = 0;
      if (this.keys['ArrowLeft']) rx -= 1;
      if (this.keys['ArrowRight']) rx += 1;
      if (this.keys['ArrowUp']) ry -= 1;
      if (this.keys['ArrowDown']) ry += 1;
      if (rx || ry) {
        const len = Math.hypot(rx, ry);
        this.playerRight.x += (rx / len) * moveSpd * dt;
        this.playerRight.y += (ry / len) * moveSpd * dt;
      }
      this.playerRight.x = clamp(this.playerRight.x, midX + 14, this.arena.x + this.arena.w - 12);
      this.playerRight.y = clamp(this.playerRight.y, this.arena.y + 12, this.arena.y + this.arena.h - 12);
    } else if (!this.bhCapture || this.bhCapture.isWeak) {
      let mx = 0, my = 0;
      if (this.keys['KeyA'] || this.keys['ArrowLeft']) mx -= 1;
      if (this.keys['KeyD'] || this.keys['ArrowRight']) mx += 1;
      if (this.keys['KeyW'] || this.keys['ArrowUp']) my -= 1;
      if (this.keys['KeyS'] || this.keys['ArrowDown']) my += 1;
      if (mx || my) {
        const len = Math.hypot(mx, my);
        this.player.x += (mx / len) * moveSpd * dt;
        this.player.y += (my / len) * moveSpd * dt;
      }
      this.player.x = clamp(this.player.x, this.arena.x + 12, this.arena.x + this.arena.w - 12);
      this.player.y = clamp(this.player.y, this.arena.y + 12, this.arena.y + this.arena.h - 12);
    }
  }

  isPlayerInCornerSafeZone(p) {
    if (!this.cornerSafeZones) return false;
    const cs = 54;
    const inLeft = p.x <= this.arena.x + cs;
    const inRight = p.x >= this.arena.x + this.arena.w - cs;
    const inTop = p.y <= this.arena.y + cs;
    const inBottom = p.y >= this.arena.y + this.arena.h - cs;
    return (inLeft || inRight) && (inTop || inBottom);
  }

  hitTargetPlayer(p, dmg, opts = {}) {
    if (p.invuln > 0 || this.isPlayerInCornerSafeZone(p)) return 0;
    const dealt = this.state.damagePlayer(dmg, opts);
    p.invuln = opts.noInvuln ? 0 : 0.35;
    if (dealt > 0) {
      this.addFloatingText(p.x, p.y - 14, `-${Math.round(dealt)}`, opts.isCritical ? '#facc15' : '#fb7185', opts.isCritical ? 18 : 14);
      this.spawnBurst(p.x, p.y, '#fb7185', 8);
    }
    return dealt;
  }

  updateActiveSkill(dt) {
    const sk = this.activeSkill;
    if (!sk) return;
    sk.elapsed += dt;

    if (sk.id === 2) {
      // 은하수의 검 spawning
      sk.spawnTimer += dt;
      if (sk.spawned < sk.maxSpawns && sk.spawnTimer >= sk.spawnInterval) {
        sk.spawnTimer = 0;
        sk.spawned++;
        this.spawnDirectionalSword('milky_sword', sk.spdMult, sk.sizeMult);
      }
      // After wave finishes, if hitCount === 0 -> 20% Hidden Skill!
      if (!sk.hiddenActive && sk.spawned >= sk.maxSpawns && sk.elapsed >= sk.duration - 1.0) {
        if (sk.hitCount === 0 && Math.random() < 0.20) {
          this.triggerHiddenSwordStorm(sk);
        }
      }
    } else if (sk.id === 3) {
      // 공허의 검 spawning
      sk.spawnTimer += dt;
      if (sk.spawned < sk.maxSpawns && sk.spawnTimer >= sk.spawnInterval) {
        sk.spawnTimer = 0;
        sk.spawned++;
        this.spawnDirectionalSword('void_sword', sk.spdMult, sk.sizeMult);
      }
      // If dodged all Void Swords by wave end -> 4 corner Black Holes shoot Starlight Arrows to center!
      if (!sk.hitTriggered && !sk.outcomeTriggered && sk.spawned >= sk.maxSpawns && sk.elapsed >= sk.duration - 1.5) {
        sk.outcomeTriggered = true;
        this.spawnVoidCornerArrows();
      }
    } else if (sk.id === 4) {
      // 황혼의 검: spawn red warning rectangles 2s before slash at 14..45 deg
      while (sk.nextIdx < sk.times.length && sk.elapsed >= sk.times[sk.nextIdx]) {
        sk.nextIdx++;
        const deg = randRange(14, 45) * (Math.random() < 0.5 ? 1 : -1);
        const rad = (deg * Math.PI) / 180;
        const cx = randRange(this.arena.x + 40, this.arena.x + this.arena.w - 40);
        const cy = randRange(this.arena.y + 30, this.arena.y + this.arena.h - 30);
        const len = 460;
        this.twilightTelegraphs.push({
          x1: cx - Math.cos(rad) * len,
          y1: cy - Math.sin(rad) * len,
          x2: cx + Math.cos(rad) * len,
          y2: cy + Math.sin(rad) * len,
          angle: rad,
          timer: 0,
          delay: 2.0,
          width: 24 * sk.sizeMult,
          isSeverance: false
        });
      }
    } else if (sk.id === 6) {
      // 휘어진 별: 3~99 homing curved stars, 1~33 dmg each
      sk.spawnTimer += dt;
      while (sk.spawned < sk.total && sk.spawnTimer >= sk.interval) {
        sk.spawnTimer -= sk.interval;
        sk.spawned++;
        const edgeX = Math.random() < 0.5 ? randRange(this.arena.x - 20, this.arena.x + this.arena.w + 20) : (Math.random() < 0.5 ? this.arena.x - 20 : this.arena.x + this.arena.w + 20);
        const edgeY = this.arena.y - 25;
        const ang = Math.atan2(this.player.y - edgeY, this.player.x - edgeX) + randRange(-0.8, 0.8);
        const spd = 200 * sk.spdMult;
        this.projectiles.push({
          kind: 'curved_star',
          x: edgeX, y: edgeY,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          curveRate: randRange(-1.4, 1.4),
          homingSoft: true,
          dmg: Math.floor(randRange(1, 34)),
          r: 12 * sk.sizeMult,
          age: 0,
          life: 4.5
        });
      }
    } else if (sk.id === 9) {
      // 은하 절단 continuous barrage for 10s
      this.splitTimer -= dt;
      sk.barrageTimer += dt;
      if (sk.barrageTimer >= 0.24 / Math.max(0.5, this.state.getQuantityMultiplier())) {
        sk.barrageTimer = 0;
        // Fire alternating stars into left & right halves
        [true, false].forEach((isLeft) => {
          const minX = isLeft ? this.arena.x + 20 : this.arena.x + this.arena.w / 2 + 20;
          const maxX = isLeft ? this.arena.x + this.arena.w / 2 - 20 : this.arena.x + this.arena.w - 20;
          const sx = randRange(minX, maxX);
          this.projectiles.push({
            kind: 'curved_star',
            x: sx, y: this.arena.y - 18,
            vx: randRange(-35, 35) * sk.spdMult,
            vy: 210 * sk.spdMult,
            curveRate: randRange(-0.5, 0.5),
            dmg: 12,
            r: 11 * sk.sizeMult,
            age: 0,
            life: 3.5
          });
        });
      }
    } else if (sk.id === 10) {
      // 최후의 일격: 0.3s green blinking corners (every 0.15s), then HP=1 + countless star barrage
      this.cornerBlinkTimer += dt;
      if (!sk.hpDropped && sk.elapsed >= 0.35) {
        sk.hpDropped = true;
        this.state.setPlayerHpTo1();
        this.addFloatingText(this.player.x, this.player.y - 24, 'HP -> 1 !', '#f43f5e', 20);
      }
      if (sk.hpDropped) {
        sk.barrageTimer += dt;
        if (sk.barrageTimer >= 0.055) {
          sk.barrageTimer = 0;
          const cx = this.arena.x + this.arena.w / 2;
          const cy = this.arena.y + this.arena.h / 2;
          const a = randRange(0, Math.PI * 2);
          const spd = 250 * sk.spdMult;
          this.projectiles.push({
            kind: 'starlight_arrow',
            x: cx, y: cy,
            vx: Math.cos(a) * spd,
            vy: Math.sin(a) * spd,
            dmg: 10,
            r: 10 * sk.sizeMult,
            age: 0,
            life: 3.2
          });
        }
      }
    }

    if (sk.elapsed >= sk.duration && !this.bhCapture) {
      this.state.onPatternFinished();
      this.enterPlayerTurn();
    }
  }

  spawnVoidCornerArrows() {
    this.ui.showToast('🕳 공허의 검 회피! 모서리 블랙홀에서 별빛 화살 발사 (5% 즉사!)');
    const corners = [
      { x: this.arena.x + 26, y: this.arena.y + 26 },
      { x: this.arena.x + this.arena.w - 26, y: this.arena.y + 26 },
      { x: this.arena.x + 26, y: this.arena.y + this.arena.h - 26 },
      { x: this.arena.x + this.arena.w - 26, y: this.arena.y + this.arena.h - 26 }
    ];
    const cx = this.arena.x + this.arena.w / 2;
    const cy = this.arena.y + this.arena.h / 2;
    const spd = 240 * this.state.getSpeedMultiplier();

    corners.forEach((c) => {
      this.blackHoles.push({ x: c.x, y: c.y, radius: 28, pull: 0, rot: 0, isDeath: false });
      for (let k = -1; k <= 1; k++) {
        const ang = Math.atan2(cy - c.y, cx - c.x) + k * 0.16;
        this.projectiles.push({
          kind: 'void_corner_arrow',
          x: c.x, y: c.y,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd,
          dmg: 5,
          instantKillChance: 0.05,
          r: 11,
          age: 0,
          life: 3.5
        });
      }
    });
  }

  updateBlackHoles(dt) {
    for (const bh of this.blackHoles) {
      bh.rot += dt * 3.2;
      if (bh.pull > 0 && !this.splitActive) {
        const dx = bh.x - this.player.x;
        const dy = bh.y - this.player.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 4) {
          this.player.x += (dx / dist) * bh.pull * dt;
          this.player.y += (dy / dist) * bh.pull * dt;
        }
      }
    }

    if (this.bhCapture) {
      const cap = this.bhCapture;
      cap.tickTimer += dt;
      if (cap.tickTimer >= 0.1) {
        cap.tickTimer -= 0.1;
        cap.ticks++;
        const tickDmg = cap.isWeak ? 0.1 : 1;
        this.state.damagePlayer(tickDmg, { ignoreMult: true, noInvuln: true });
        this.ui.updateBlackHolePrompt(cap.presses, cap.ticks);

        if (cap.ticks >= 10) {
          // Failed to escape! Explode for 50 dmg (or 5 if weak) & knock away!
          const expDmg = cap.isWeak ? 5 : 50;
          this.state.damagePlayer(expDmg, { isCritical: true });
          this.spawnBurst(cap.hole.x, cap.hole.y, '#a855f7', 36);
          this.addFloatingText(this.player.x, this.player.y - 20, `폭발! -${expDmg}`, '#f43f5e', 22);
          sound.playDamage(true);
          // Fling player to random far spot
          this.player.x = randRange(this.arena.x + 40, this.arena.x + this.arena.w - 40);
          this.player.y = randRange(this.arena.y + 40, this.arena.y + this.arena.h - 40);
          this.blackHoles = this.blackHoles.filter((b) => b !== cap.hole);
          this.bhCapture = null;
          this.ui.hideBlackHolePrompt();
        }
      }
    } else {
      // Weak corner black hole proximity damage (1/10)
      for (const bh of this.blackHoles) {
        if (bh.pull > 0 && bh.pull <= 30) {
          const d = Math.hypot(this.player.x - bh.x, this.player.y - bh.y);
          if (d < bh.radius) {
            this.hitTargetPlayer(this.player, 1, { ignoreMult: true });
          }
        }
      }
    }
  }

  updateTwilight(dt) {
    for (let i = this.twilightTelegraphs.length - 1; i >= 0; i--) {
      const t = this.twilightTelegraphs[i];
      t.timer += dt;
      if (t.timer >= t.delay) {
        sound.playSkillCast(t.isSeverance ? 9 : 4);
        this.twilightSlashes.push({ ...t, life: 0.24, maxLife: 0.24, hitChecked: false });
        this.twilightTelegraphs.splice(i, 1);
      }
    }

    for (let i = this.twilightSlashes.length - 1; i >= 0; i--) {
      const s = this.twilightSlashes[i];
      s.life -= dt;
      if (!s.hitChecked) {
        s.hitChecked = true;
        const targets = this.splitActive ? [this.player, this.playerRight] : [this.player];
        targets.forEach((p) => {
          const d = distPointToSegment(p.x, p.y, s.x1, s.y1, s.x2, s.y2);
          if (d <= s.width * 0.55 + p.r) {
            if (s.isSeverance) {
              this.state.applyGalaxySeveranceHit();
            } else {
              this.hitTargetPlayer(p, 18);
            }
          }
        });
      }
      if (s.life <= 0) this.twilightSlashes.splice(i, 1);
    }
  }

  updateLasers(dt) {
    for (let i = this.lasers.length - 1; i >= 0; i--) {
      const l = this.lasers[i];
      l.elapsed += dt;
      l.tickTimer += dt;
      // Gentle cosmic sweep
      l.angle += l.sweepDir * 0.18 * dt;

      if (l.tickTimer >= 0.1) {
        l.tickTimer -= 0.1;
        const x2 = l.x1 + Math.cos(l.angle) * 700;
        const y2 = l.y1 + Math.sin(l.angle) * 700;
        const targets = this.splitActive ? [this.player, this.playerRight] : [this.player];
        targets.forEach((p) => {
          if (this.isPlayerInCornerSafeZone(p)) return;
          const d = distPointToSegment(p.x, p.y, l.x1, l.y1, x2, y2);
          if (d <= l.width * 0.5 + p.r) {
            this.state.damagePlayer(1, { ignoreMult: true, noInvuln: true });
            // If player HP is 70, inflict 별빛의 베임 (3 dmg/s for 2s)
            if (Math.round(this.state.playerHp) === 70 && this.state.hp70BleedCooldown <= 0) {
              this.state.hp70BleedCooldown = 2.5;
              this.state.applyPlayerStarlightBleed(2.0);
              this.ui.showToast('⚡ HP 70 공명! 2초간 [별빛의 베임] 부여!');
            }
          }
        });
      }
      if (l.elapsed >= l.duration) this.lasers.splice(i, 1);
    }
  }

  updateComets(dt) {
    for (let i = this.comets.length - 1; i >= 0; i--) {
      const c = this.comets[i];
      if (!c.impacted) {
        c.progress += c.speed * dt;
        if (c.progress >= 1) {
          c.progress = 1;
          c.impacted = true;
          sound.playSkillCast(8);
          this.bossVisual.shake = 14;
          this.spawnBurst(c.tx, c.ty, c.planet.colorA, 34);
          this.state.applyPlayerStarlightBleed(2.0);
          this.hitTargetPlayer(this.player, 15);
          // 30% chance Boss gets 별빛의 베임 for 10s -> immediate player turn!
          if (Math.random() < 0.30) {
            this.state.applyBossStarlightBleed(10.0);
          }
        }
      } else {
        c.fade -= dt * 1.4;
        if (c.fade <= 0) this.comets.splice(i, 1);
      }
    }
  }

  updateProjectiles(dt) {
    const targets = this.splitActive ? [this.player, this.playerRight] : [this.player];

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.age += dt;
      pr.life -= dt;
      if (pr.life <= 0) {
        this.projectiles.splice(i, 1);
        continue;
      }

      // Motion variants
      if (pr.kind === 'curved_star') {
        const ang = Math.atan2(pr.vy, pr.vx);
        const spd = Math.hypot(pr.vx, pr.vy);
        let newAng = ang + (pr.curveRate || 0) * dt;
        if (pr.homingSoft && pr.age < 2.2) {
          const desired = Math.atan2(this.player.y - pr.y, this.player.x - pr.x);
          let diff = ((desired - newAng + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
          newAng += clamp(diff, -1.6 * dt, 1.6 * dt);
        }
        pr.vx = Math.cos(newAng) * spd;
        pr.vy = Math.sin(newAng) * spd;
      } else if (pr.kind === 'starlight_arrow') {
        if (pr.homingTime > 0 && pr.age <= pr.homingTime) {
          const desired = Math.atan2(this.player.y - pr.y, this.player.x - pr.x);
          const cur = Math.atan2(pr.vy, pr.vx);
          let diff = ((desired - cur + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
          const next = cur + clamp(diff, -2.5 * dt, 2.5 * dt);
          const spd = pr.speedMag || Math.hypot(pr.vx, pr.vy);
          pr.vx = Math.cos(next) * spd;
          pr.vy = Math.sin(next) * spd;
        } else if (pr.curveX) {
          pr.vx += pr.curveX * dt;
        }
      } else if (pr.spinDir) {
        // Hidden sword spin curve
        const cur = Math.atan2(pr.vy, pr.vx) + pr.spinDir * dt;
        const spd = Math.hypot(pr.vx, pr.vy);
        pr.vx = Math.cos(cur) * spd;
        pr.vy = Math.sin(cur) * spd;
      }

      // Non-overlap separation for flagged projectiles
      if (pr.noOverlapRadius) {
        for (let j = i - 1; j >= Math.max(0, i - 12); j--) {
          const o = this.projectiles[j];
          if (!o.noOverlapRadius) continue;
          const dx = pr.x - o.x;
          const dy = pr.y - o.y;
          const d = Math.hypot(dx, dy);
          const minD = (pr.noOverlapRadius + o.noOverlapRadius) * 0.5;
          if (d > 0.1 && d < minD) {
            const push = (minD - d) * 0.5;
            pr.x += (dx / d) * push;
            pr.y += (dy / d) * push;
          }
        }
      }

      pr.x += pr.vx * dt;
      pr.y += pr.vy * dt;

      // Void sword 0.2s purple trail
      if (pr.kind === 'void_sword') {
        pr.trail.push({ x: pr.x, y: pr.y, ang: Math.atan2(pr.vy, pr.vx), t: 0.2 });
        for (let k = pr.trail.length - 1; k >= 0; k--) {
          pr.trail[k].t -= dt;
          if (pr.trail[k].t <= 0) pr.trail.splice(k, 1);
        }
      }

      // Collision & Graze check
      let consumed = false;
      for (const p of targets) {
        if (this.isPlayerInCornerSafeZone(p)) continue;
        const dist = Math.hypot(p.x - pr.x, p.y - pr.y);
        const directHit = dist <= pr.r + p.r;
        const grazeHit = !directHit && pr.grazeDmg > 0 && dist <= pr.r + p.grazeR && !pr.grazed;

        if (directHit) {
          if (pr.kind === 'milky_sword') {
            if (this.activeSkill?.id === 2) this.activeSkill.hitCount++;
            this.hitTargetPlayer(p, 30);
            if (pr.isHiddenSword) {
              // 20% hidden skill sword hit -> immediately end skill & switch to player turn!
              this.ui.showToast('⚔ 히든 검에 피격! 스킬이 즉시 종료되고 플레이어 턴으로 전환됩니다.');
              this.state.onPatternFinished();
              this.enterPlayerTurn();
              return;
            }
          } else if (pr.kind === 'void_sword') {
            if (this.activeSkill?.id === 3) this.activeSkill.hitTriggered = true;
            this.hitTargetPlayer(p, 25);
            this.spawnWeakCornerBlackHoles();
          } else if (pr.kind === 'void_corner_arrow') {
            if (Math.random() < (pr.instantKillChance || 0.05)) {
              // 5% Instant Kill + Super High-Quality Black Hole at death location!
              this.blackHoles.push({ x: p.x, y: p.y, radius: 95, pull: 0, rot: 0, isDeath: true });
              this.ui.showToast('💀 5% 공허의 화살 즉사 발동!!');
              this.state.instantKillPlayer();
              return;
            } else {
              this.hitTargetPlayer(p, 5);
            }
          } else if (pr.fromSkill7) {
            this.hitTargetPlayer(p, 5);
            if (Math.random() < 0.05) {
              // 5% chance: HP becomes 1 + triggers Milky Way Sword 20% hidden skill!
              this.state.setPlayerHpTo1();
              this.ui.showToast('⚡ 5% 별빛 화살 공명! HP 1 + 은하수의 검 히든 스킬 발동!');
              if (this.activeSkill) this.triggerHiddenSwordStorm(this.activeSkill);
            }
          } else {
            this.hitTargetPlayer(p, pr.dmg || 10);
          }
          consumed = true;
          break;
        } else if (grazeHit) {
          pr.grazed = true;
          if (this.activeSkill?.id === 2) this.activeSkill.hitCount++;
          this.hitTargetPlayer(p, pr.grazeDmg, { isCritical: true });
          this.addFloatingText(p.x, p.y - 26, 'GRAZE CRITICAL! -50', '#facc15', 16);
        }
      }

      if (consumed) {
        this.projectiles.splice(i, 1);
      }
    }
  }

  spawnWeakCornerBlackHoles() {
    if (this.blackHoles.length >= 4) return;
    this.ui.showToast('🕳 공허의 검 피격! 4모서리에 약한 블랙홀 소환 (피해 1/10)');
    const corners = [
      { x: this.arena.x + 28, y: this.arena.y + 28 },
      { x: this.arena.x + this.arena.w - 28, y: this.arena.y + 28 },
      { x: this.arena.x + 28, y: this.arena.y + this.arena.h - 28 },
      { x: this.arena.x + this.arena.w - 28, y: this.arena.y + this.arena.h - 28 }
    ];
    corners.forEach((c) => {
      this.blackHoles.push({ x: c.x, y: c.y, radius: 34, pull: 22, rot: 0, isDeath: false });
    });
  }

  addFloatingText(x, y, text, color = '#fff', size = 15) {
    this.floatingTexts.push({ x, y, text, color, size, life: 1.0 });
  }

  spawnBurst(x, y, color, count = 12) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = randRange(50, 220);
      this.particles.push({
        x, y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        color,
        size: randRange(2, 5),
        life: randRange(0.25, 0.65)
      });
    }
  }

  render() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.w, this.h);

    // 1. Background nebula art
    if (assets.sprites.cosmicBg) {
      ctx.save();
      ctx.globalAlpha = 0.45;
      ctx.drawImage(assets.sprites.cosmicBg, 0, 0, this.w, this.h);
      ctx.restore();
    }

    // 2. Boss Astra Sprite floating above arena
    const bossSprite = (this.state.getCurrentPhase() >= 3 && assets.sprites.astraAwakened)
      ? assets.sprites.astraAwakened
      : assets.sprites.astra;
    const bx = this.w / 2 + (this.bossVisual.shake ? randRange(-this.bossVisual.shake, this.bossVisual.shake) : 0);
    const by = Math.max(85, this.arena.y - 95) + Math.sin(this.bossVisual.bobT * 2.2) * 8;

    ctx.save();
    // Constellation halo behind boss
    ctx.translate(bx, by);
    ctx.rotate(this.bossVisual.bobT * 0.25);
    ctx.strokeStyle = this.state.inForm2 ? 'rgba(251,191,36,0.55)' : 'rgba(92,225,230,0.4)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([6, 6]);
    ctx.beginPath(); ctx.arc(0, 0, 96, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);
    ctx.restore();

    if (bossSprite) {
      const bw = 190;
      const bh = 190;
      ctx.save();
      if (this.bossVisual.flash > 0) ctx.filter = 'brightness(2.2)';
      ctx.drawImage(bossSprite, bx - bw / 2, by - bh / 2, bw, bh);
      ctx.restore();
    }

    // Boss slash feedback animation
    if (this.bossVisual.slashAnim > 0) {
      const p = 1 - this.bossVisual.slashAnim / 0.35;
      ctx.save();
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 5 * (1 - p);
      ctx.shadowColor = '#f43f5e';
      ctx.shadowBlur = 18;
      ctx.beginPath();
      ctx.moveTo(bx - 90, by - 70 + p * 30);
      ctx.lineTo(bx + 90, by + 70 - p * 30);
      ctx.stroke();
      ctx.restore();
    }

    // 3. Arena Box
    const ar = this.arena;
    ctx.save();
    ctx.fillStyle = 'rgba(4, 7, 18, 0.84)';
    ctx.strokeStyle = this.splitActive ? '#a855f7' : '#5ce1e6';
    ctx.lineWidth = 3;
    ctx.shadowColor = this.splitActive ? '#a855f7' : '#5ce1e6';
    ctx.shadowBlur = 16;
    ctx.fillRect(ar.x, ar.y, ar.w, ar.h);
    ctx.strokeRect(ar.x, ar.y, ar.w, ar.h);
    ctx.restore();

    // 4. Corner Green Safe Zones (Final Strike #10)
    if (this.cornerSafeZones) {
      const blinkOn = Math.floor(this.cornerBlinkTimer / 0.15) % 2 === 0;
      const cs = 54;
      const corners = [
        [ar.x, ar.y],
        [ar.x + ar.w - cs, ar.y],
        [ar.x, ar.y + ar.h - cs],
        [ar.x + ar.w - cs, ar.y + ar.h - cs]
      ];
      ctx.save();
      corners.forEach(([cx, cy]) => {
        ctx.fillStyle = this.activeSkill?.hpDropped
          ? 'rgba(16, 185, 129, 0.34)'
          : (blinkOn ? 'rgba(34, 197, 94, 0.68)' : 'rgba(34, 197, 94, 0.15)');
        ctx.strokeStyle = '#4ade80';
        ctx.lineWidth = 2;
        ctx.fillRect(cx, cy, cs, cs);
        ctx.strokeRect(cx, cy, cs, cs);
      });
      ctx.restore();
    }

    // Clip arena contents inside arena box (plus slight margin for entering swords)
    ctx.save();
    ctx.beginPath();
    ctx.rect(ar.x - 16, ar.y - 16, ar.w + 32, ar.h + 32);
    ctx.clip();

    // 5. Black Holes
    for (const bh of this.blackHoles) {
      ctx.save();
      ctx.translate(bh.x, bh.y);
      ctx.rotate(bh.rot);
      const sz = bh.radius * 2.7;
      if (assets.sprites.blackhole) {
        ctx.drawImage(assets.sprites.blackhole, -sz / 2, -sz / 2, sz, sz);
      } else {
        ctx.fillStyle = '#000';
        ctx.beginPath(); ctx.arc(0, 0, bh.radius, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }

    // 6. Twilight Red Warning Rectangles (2s before slash)
    for (const t of this.twilightTelegraphs) {
      const prog = clamp(t.timer / t.delay, 0, 1);
      const cx = (t.x1 + t.x2) / 2;
      const cy = (t.y1 + t.y2) / 2;
      const len = Math.hypot(t.x2 - t.x1, t.y2 - t.y1);
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(t.angle);
      ctx.fillStyle = `rgba(244, 63, 94, ${0.15 + prog * 0.42})`;
      ctx.strokeStyle = t.isSeverance ? '#e879f9' : '#fb7185';
      ctx.lineWidth = 2;
      ctx.fillRect(-len / 2, -t.width / 2, len, t.width);
      ctx.strokeRect(-len / 2, -t.width / 2, len, t.width);
      ctx.restore();
    }

    // 7. Twilight Active Slashes (using ornate Twilight Sword sprite!)
    for (const s of this.twilightSlashes) {
      const a = s.life / s.maxLife;
      const cx = (s.x1 + s.x2) / 2;
      const cy = (s.y1 + s.y2) / 2;
      ctx.save();
      ctx.globalAlpha = a;
      ctx.translate(cx, cy);
      ctx.rotate(s.angle + Math.PI / 2);
      if (assets.sprites.swordTwilight) {
        ctx.drawImage(assets.sprites.swordTwilight, -36, -240, 72, 480);
      }
      ctx.restore();
    }

    // 8. Milky Way Laser Beams
    for (const l of this.lasers) {
      ctx.save();
      ctx.translate(l.x1, l.y1);
      ctx.rotate(l.angle);
      const grad = ctx.createLinearGradient(0, -l.width / 2, 0, l.width / 2);
      grad.addColorStop(0, 'rgba(56, 189, 248, 0)');
      grad.addColorStop(0.25, 'rgba(56, 189, 248, 0.78)');
      grad.addColorStop(0.5, '#ffffff');
      grad.addColorStop(0.75, 'rgba(168, 85, 247, 0.78)');
      grad.addColorStop(1, 'rgba(168, 85, 247, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, -l.width / 2, 720, l.width);
      ctx.restore();
    }

    // 9. Comets (Solar System Planets)
    for (const c of this.comets) {
      const px = c.x + (c.tx - c.x) * c.progress;
      const py = c.y + (c.ty - c.y) * c.progress;
      ctx.save();
      ctx.globalAlpha = c.fade;
      const r = c.planet.radius * 1.3;
      ctx.drawImage(c.planet.canvas, px - r, py - r, r * 2, r * 2);
      ctx.restore();
    }

    // 10. Projectiles (High-craft sprites, NEVER boxes!)
    for (const pr of this.projectiles) {
      const ang = Math.atan2(pr.vy, pr.vx);

      // Void sword 0.2s purple trail
      if (pr.trail && pr.trail.length > 0) {
        for (const tr of pr.trail) {
          ctx.save();
          ctx.globalAlpha = clamp(tr.t / 0.2, 0, 1) * 0.55;
          ctx.translate(tr.x, tr.y);
          ctx.rotate(tr.ang + Math.PI / 2);
          if (assets.sprites.swordVoid) {
            ctx.drawImage(assets.sprites.swordVoid, -12, -38, 24, 76);
          }
          ctx.restore();
        }
      }

      ctx.save();
      ctx.translate(pr.x, pr.y);
      if (pr.kind === 'milky_sword') {
        ctx.rotate(ang + Math.PI / 2);
        const sw = pr.r * 2.8;
        const sh = pr.r * 6.2;
        if (assets.sprites.swordMilky) ctx.drawImage(assets.sprites.swordMilky, -sw / 2, -sh / 2, sw, sh);
      } else if (pr.kind === 'void_sword') {
        ctx.rotate(ang + Math.PI / 2);
        const sw = pr.r * 2.1; // thinner
        const sh = pr.r * 6.6;
        if (assets.sprites.swordVoid) ctx.drawImage(assets.sprites.swordVoid, -sw / 2, -sh / 2, sw, sh);
      } else if (pr.kind === 'starlight_arrow' || pr.kind === 'void_corner_arrow') {
        ctx.rotate(ang); // arrow sprite points right!
        const sz = pr.r * 3.4;
        if (assets.sprites.arrow) ctx.drawImage(assets.sprites.arrow, -sz / 2, -sz / 2, sz, sz);
      } else {
        // curved_star
        ctx.rotate(pr.age * 4);
        const sz = pr.r * 2.8;
        if (assets.sprites.curvedStar) ctx.drawImage(assets.sprites.curvedStar, -sz / 2, -sz / 2, sz, sz);
      }
      ctx.restore();
    }

    // 11. Player Soul(s) — Original 4-Point Astral Crystal Star + Graze Ring
    const souls = this.splitActive ? [this.player, this.playerRight] : [this.player];
    souls.forEach((p, idx) => {
      if (p.invuln > 0 && Math.floor(p.invuln * 20) % 2 === 0) return;
      ctx.save();
      ctx.translate(p.x, p.y);
      // Outer graze sensor ring
      ctx.strokeStyle = 'rgba(92, 225, 230, 0.24)';
      ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(0, 0, p.grazeR, 0, Math.PI * 2); ctx.stroke();

      // Original Astral Crystal Soul (cyan left / violet right)
      ctx.fillStyle = idx === 1 ? '#e879f9' : '#5ce1e6';
      ctx.shadowColor = idx === 1 ? '#e879f9' : '#5ce1e6';
      ctx.shadowBlur = 14;
      ctx.beginPath();
      const s = p.r * 1.45;
      ctx.moveTo(0, -s);
      ctx.lineTo(s * 0.35, -s * 0.35);
      ctx.lineTo(s, 0);
      ctx.lineTo(s * 0.35, s * 0.35);
      ctx.lineTo(0, s);
      ctx.lineTo(-s * 0.35, s * 0.35);
      ctx.lineTo(-s, 0);
      ctx.lineTo(-s * 0.35, -s * 0.35);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath(); ctx.arc(0, 0, 3, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    });

    ctx.restore(); // end arena clip

    // 12. Particles & Floating Damage Numbers
    for (const pt of this.particles) {
      ctx.save();
      ctx.globalAlpha = clamp(pt.life * 2, 0, 1);
      ctx.fillStyle = pt.color;
      ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    for (const ft of this.floatingTexts) {
      ctx.save();
      ctx.globalAlpha = clamp(ft.life, 0, 1);
      ctx.font = `900 ${ft.size}px Pretendard, sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = ft.color;
      ctx.shadowColor = '#000';
      ctx.shadowBlur = 6;
      ctx.fillText(ft.text, ft.x, ft.y);
      ctx.restore();
    }
  }
}
