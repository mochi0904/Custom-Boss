import { createDefaultConfig, STORY_CUTSCENES, ENDINGS } from './core/config.js';
import { assets } from './core/assets.js';
import { sound } from './core/audio.js';
import { BossBattleState } from './core/bossState.js';
import { Battle2DEngine } from './2d/battle2d.js';
import { Battle3DEngine } from './3d/battle3d.js';
import { CustomEditorUI } from './ui/customEditor.js';
import { CutscenePlayer } from './ui/cutscenes.js';

class GameApp {
  constructor() {
    this.selectedDim = '2d'; // '2d' | '3d'
    this.activeConfig = createDefaultConfig('normal');
    this.engine = null;
    this.state = null;
    this.toastTimer = null;

    this.customUI = new CustomEditorUI();
    this.cutscene = new CutscenePlayer();

    this.initAmbientBg();
    this.bindMenuEvents();
    assets.loadAll();
  }

  initAmbientBg() {
    const canvas = document.getElementById('bg-canvas');
    const ctx = canvas.getContext('2d');
    const stars = Array.from({ length: 130 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: 0.6 + Math.random() * 1.8,
      s: 0.015 + Math.random() * 0.04,
      p: Math.random() * Math.PI * 2
    }));

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const draw = (t) => {
      const w = canvas.width;
      const h = canvas.height;
      const g = ctx.createRadialGradient(w * 0.5, h * 0.35, 20, w * 0.5, h * 0.5, Math.max(w, h) * 0.75);
      g.addColorStop(0, '#161138');
      g.addColorStop(0.55, '#070a1b');
      g.addColorStop(1, '#03040a');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);

      stars.forEach((st) => {
        const y = (st.y + t * 0.00002 * st.s * 20) % 1;
        const alpha = 0.35 + 0.55 * Math.sin(t * 0.002 + st.p);
        ctx.fillStyle = `rgba(186, 230, 253, ${alpha})`;
        ctx.beginPath();
        ctx.arc(st.x * w, y * h, st.r, 0, Math.PI * 2);
        ctx.fill();
      });
      requestAnimationFrame(draw);
    };
    requestAnimationFrame(draw);
  }

  showScreen(id) {
    document.querySelectorAll('.screen').forEach((s) => s.classList.remove('active'));
    document.getElementById(id).classList.add('active');
    const topBar = document.getElementById('top-bar');
    if (id === 'screen-menu') topBar.classList.add('hidden');
    else topBar.classList.remove('hidden');
  }

  bindMenuEvents() {
    document.querySelectorAll('.dim-card').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.dim-card').forEach((b) => b.classList.remove('selected'));
        btn.classList.add('selected');
        this.selectedDim = btn.dataset.dim;
      });
    });

    document.getElementById('btn-start-normal').addEventListener('click', async () => {
      sound.ensure();
      await assets.loadAll();
      this.activeConfig = createDefaultConfig('normal');
      this.showScreen('screen-cutscene');
      this.cutscene.play(STORY_CUTSCENES.opening, () => this.launchBattle());
    });

    document.getElementById('btn-open-custom').addEventListener('click', () => {
      sound.ensure();
      this.customUI.render();
      this.showScreen('screen-custom');
    });

    document.getElementById('btn-custom-back').addEventListener('click', () => this.showScreen('screen-menu'));
    document.getElementById('btn-custom-save').addEventListener('click', () => {
      this.customUI.save();
      this.showToast('💾 커스텀 설정이 저장되었습니다!');
    });
    document.getElementById('custom-preset-select').addEventListener('change', (e) => {
      this.customUI.applyPreset(e.target.value);
    });
    document.getElementById('btn-queue-clear').addEventListener('click', () => {
      this.customUI.config.customPatternQueue = [];
      this.customUI.renderQueue();
    });
    document.getElementById('btn-queue-all').addEventListener('click', () => {
      this.customUI.config.customPatternQueue = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
      this.customUI.renderQueue();
    });

    document.getElementById('btn-custom-play').addEventListener('click', async () => {
      sound.ensure();
      await assets.loadAll();
      this.customUI.save();
      this.activeConfig = JSON.parse(JSON.stringify(this.customUI.config));
      this.launchBattle();
    });

    document.getElementById('btn-toggle-bgm').addEventListener('click', (e) => {
      const on = sound.toggle();
      e.target.textContent = on ? '🔊 사운드 ON' : '🔇 사운드 OFF';
    });

    document.getElementById('btn-back-menu').addEventListener('click', () => this.exitToMenu());
    document.getElementById('btn-ending-menu').addEventListener('click', () => this.exitToMenu());
    document.getElementById('btn-ending-retry').addEventListener('click', () => this.launchBattle());

    // 2D turn command deck buttons
    document.querySelectorAll('.cmd-btn').forEach((b) => {
      b.addEventListener('click', () => this.on2DCommand(b.dataset.cmd));
    });
    document.getElementById('turn-rhythm-track').addEventListener('click', () => {
      if (this.engine instanceof Battle2DEngine) this.engine.triggerRhythmHit();
    });
    document.getElementById('btn-bh-mash').addEventListener('click', () => {
      this.engine?.pressBlackHoleEscape?.();
    });
  }

  exitToMenu() {
    this.cleanupBattle();
    sound.stopBGM();
    this.showScreen('screen-menu');
  }

  cleanupBattle() {
    if (this.engine) {
      this.engine.destroy();
      this.engine = null;
    }
  }

  async launchBattle() {
    this.cleanupBattle();
    await assets.loadAll();
    this.showScreen('screen-battle');

    const isNormal = this.activeConfig.mode === 'normal';
    this.state = new BossBattleState(this.activeConfig, {
      onShieldBreak: () => {
        this.showToast('💥 아스트라의 위장 보호막(500) 붕괴! 진정한 체력(5,000)이 드러납니다!');
      },
      onPhaseChange: (p) => {
        this.showToast(`🌌 PHASE ${p} 돌입! 아스트라의 공격 속도와 탄막량이 폭증합니다!`);
      },
      onForm2: () => {
        this.showToast('🔥 제2형태 각성! 남은 HP 3 — 어떤 타격도 1 데미지! [최후의 일격] 주의!');
      },
      onAwakening: () => {
        this.showToast('⚔ 패턴 5회 돌파! 각성기 [은하 절단] 발동! WASD(좌) / 화살표(우)');
      },
      onToast: (msg) => this.showToast(msg),
      onForcePlayerTurn: () => {},
      onVictory: () => this.endBattle(true),
      onDefeat: () => this.endBattle(false)
    });

    sound.startBGM(1);

    const canvas2d = document.getElementById('battle-2d-canvas');
    const div3d = document.getElementById('battle-3d-container');
    const deck2d = document.getElementById('turn-command-deck');
    const reticle3d = document.getElementById('fps-reticle-wrap');
    const quickbar3d = document.getElementById('hud-3d-quickbar');

    const uiHooks = {
      updateHud: () => this.updateBattleHud(),
      showToast: (m) => this.showToast(m),
      setDialogue: (txt) => { document.getElementById('turn-dialogue-line').textContent = txt; },
      setSkillBanner: (txt) => { document.getElementById('hud-skill-banner').textContent = txt; },
      showTurnDeck: (vis) => {
        document.getElementById('turn-buttons').classList.toggle('hidden', !vis);
        document.getElementById('turn-submenu').classList.add('hidden');
        document.getElementById('turn-rhythm-panel').classList.add('hidden');
      },
      showRhythmBar: (vis, hits) => {
        document.getElementById('turn-buttons').classList.add('hidden');
        document.getElementById('turn-rhythm-panel').classList.toggle('hidden', !vis);
        document.getElementById('rhythm-hits-rem').textContent = hits;
        if (vis) document.getElementById('rhythm-last-mult').textContent = '조준 중!';
      },
      updateRhythmCursor: (pos) => {
        document.getElementById('turn-rhythm-cursor').style.left = `${pos * 100}%`;
      },
      updateRhythmResult: (label, rem) => {
        document.getElementById('rhythm-last-mult').textContent = label;
        document.getElementById('rhythm-hits-rem').textContent = rem;
      },
      showBlackHolePrompt: () => {
        document.getElementById('blackhole-escape-overlay').classList.remove('hidden');
        this.updateBlackHoleHud(0, 0);
      },
      updateBlackHolePrompt: (presses, ticks) => this.updateBlackHoleHud(presses, ticks),
      hideBlackHolePrompt: () => document.getElementById('blackhole-escape-overlay').classList.add('hidden'),
      showSplitOverlay: (vis) => document.getElementById('split-divider-overlay').classList.toggle('hidden', !vis),
      hideSplitOverlay: () => document.getElementById('split-divider-overlay').classList.add('hidden'),
      updateFpsRhythm: (pos, ammo) => {
        document.getElementById('fps-rhythm-cursor').style.left = `${pos * 100}%`;
        document.getElementById('fps-combo-left').textContent = ammo > 0 ? `${ammo}발 남음` : '재장전 중...';
      },
      setFpsLockPrompt: (show) => document.getElementById('fps-lock-prompt').classList.toggle('hidden', !show),
      useQuickItem: (kind) => this.useItem(kind)
    };

    if (this.selectedDim === '2d') {
      canvas2d.classList.remove('hidden');
      div3d.classList.add('hidden');
      deck2d.classList.remove('hidden');
      reticle3d.classList.add('hidden');
      quickbar3d.classList.add('hidden');
      this.engine = new Battle2DEngine(canvas2d, this.state, uiHooks);
    } else {
      canvas2d.classList.add('hidden');
      div3d.classList.remove('hidden');
      deck2d.classList.add('hidden');
      reticle3d.classList.remove('hidden');
      quickbar3d.classList.remove('hidden');
      this.engine = new Battle3DEngine(div3d, this.state, uiHooks);
    }

    if (isNormal) {
      document.getElementById('hud-boss-name').textContent = 'ASTRA — 성운의 수호자';
    } else {
      document.getElementById('hud-boss-name').textContent = 'CUSTOM ASTRA — 설계된 성좌';
    }

    this.engine.start();
    this.updateBattleHud();
  }

  on2DCommand(cmd) {
    if (!(this.engine instanceof Battle2DEngine) || this.engine.mode !== 'player_menu') return;
    if (cmd === 'attack') {
      this.engine.startRhythmAttack();
    } else if (cmd === 'guard') {
      this.engine.performGuard();
    } else if (cmd === 'scan') {
      this.engine.performScan();
    } else if (cmd === 'item') {
      const sub = document.getElementById('turn-submenu');
      sub.classList.remove('hidden');
      sub.innerHTML = '';

      const entries = [
        { k: 'apple', label: `🍎 사과 (${this.state.items.apple}) — 10초 최대HP 회복` },
        { k: 'attack', label: `💥 성운 파편 (${this.state.items.attack}) — ${this.activeConfig.attackItemDamage} 피해` },
        { k: 'defense', label: `🛡 성좌 방패 (${this.state.items.defense}) — 보호막 +${this.activeConfig.defenseItemShield}` },
        { k: 'potion', label: `✨ 별빛 물약 (${this.state.items.potion}) — HP +${this.activeConfig.potionHeal}` }
      ];
      entries.forEach((it) => {
        const b = document.createElement('button');
        b.className = 'chip-btn accent';
        b.textContent = it.label;
        b.disabled = this.state.items[it.k] <= 0;
        b.onclick = () => {
          if (this.useItem(it.k)) {
            sub.classList.add('hidden');
            this.updateBattleHud();
          }
        };
        sub.appendChild(b);
      });
    }
  }

  useItem(kind) {
    if (!this.state || this.state.finished) return false;
    let ok = false;
    if (kind === 'apple') {
      ok = this.state.useApple();
      if (!ok && this.state.items.apple > 0) {
        this.showToast(`🍎 이번 턴 사과 사용 횟수(${this.activeConfig.appleMaxPerTurn}회)를 초과했습니다!`);
      }
    } else if (kind === 'attack') {
      ok = !!this.state.useAttackItem();
    } else if (kind === 'defense') {
      ok = this.state.useDefenseItem();
    } else if (kind === 'potion') {
      ok = this.state.usePotion();
    }
    this.updateBattleHud();
    return ok;
  }

  updateBlackHoleHud(presses, ticks) {
    for (let i = 1; i <= 3; i++) {
      document.getElementById(`bh-p${i}`).classList.toggle('pressed', presses >= i);
    }
    document.getElementById('bh-timer-fill').style.width = `${Math.max(0, 100 - ticks * 10)}%`;
    document.getElementById('btn-bh-mash').textContent = `P 연타 탈출! (${presses} / 3)`;
  }

  updateBattleHud() {
    if (!this.state) return;
    const st = this.state;

    // Boss HP Bar (Initially disguises 500 Shield as Boss HP!)
    const hpFill = document.getElementById('hud-boss-hp-fill');
    const hpText = document.getElementById('hud-boss-hp-text');
    const phaseBadge = document.getElementById('hud-phase-badge');

    hpFill.classList.remove('shield-disguise', 'form2');
    phaseBadge.classList.remove('p2', 'p3', 'f2');

    if (!st.shieldBroken && st.bossShield > 0) {
      const pct = (st.bossShield / st.bossShieldMax) * 100;
      hpFill.style.width = `${pct}%`;
      hpFill.classList.add('shield-disguise');
      hpText.textContent = `${Math.ceil(st.bossShield)} / ${st.bossShieldMax}`;
      phaseBadge.textContent = 'PHASE 1';
    } else if (st.inForm2) {
      const pct = (st.form2Hp / st.form2HpMax) * 100;
      hpFill.style.width = `${pct}%`;
      hpFill.classList.add('form2');
      hpText.textContent = `제2형태 HP ${st.form2Hp} / ${st.form2HpMax}` + (st.form2Shield > 0 ? ` (+보호막 ${st.form2Shield})` : '');
      phaseBadge.textContent = '2페이지 (피격=1)';
      phaseBadge.classList.add('f2');
    } else {
      const pct = (st.bossHp / st.bossMaxHp) * 100;
      hpFill.style.width = `${pct}%`;
      hpText.textContent = `${Math.ceil(st.bossHp)} / ${st.bossMaxHp}`;
      const p = st.getCurrentPhase();
      phaseBadge.textContent = `PHASE ${p}`;
      if (p === 2) phaseBadge.classList.add('p2');
      if (p === 3) phaseBadge.classList.add('p3');
    }

    document.getElementById('hud-speed-badge').textContent = `SKILL SPD: ${st.getSkillSpeedValue()} / 5000`;

    // Boss Bleed debuff
    const bDebuff = document.getElementById('hud-boss-debuff');
    if (st.bossBleedTimer > 0) {
      bDebuff.classList.remove('hidden');
      bDebuff.textContent = `별빛의 베임 (${st.bossBleedTimer.toFixed(1)}s)`;
    } else {
      bDebuff.classList.add('hidden');
    }

    // Awakening pips (every 5 patterns)
    const pips = document.querySelectorAll('#hud-awakening-pips .pip');
    pips.forEach((pip, i) => pip.classList.toggle('on', i < st.awakeningCounter));

    // Player HP & Buffs
    const pPct = (st.playerHp / Math.max(1, st.playerMaxHp)) * 100;
    document.getElementById('hud-player-hp-fill').style.width = `${Math.min(100, Math.max(0, pPct))}%`;
    document.getElementById('hud-player-hp-num').textContent =
      `${Math.ceil(st.playerHp)} / ${st.playerMaxHp}` + (st.tempShield > 0 ? ` (+${Math.ceil(st.tempShield)})` : '');

    const buffsEl = document.getElementById('hud-player-buffs');
    buffsEl.innerHTML = '';
    if (st.appleHealActive) {
      const chip = document.createElement('span');
      chip.className = `buff-chip ${st.appleHealPauseTimer > 0 ? 'paused' : ''}`;
      chip.textContent = st.appleHealPauseTimer > 0
        ? `🍎 회복 정지 (${st.appleHealPauseTimer.toFixed(1)}s)`
        : `🍎 사과 회복 중 (${st.appleHealRemaining.toFixed(1)}s)`;
      buffsEl.appendChild(chip);
    }
    if (st.playerBleedTimer > 0) {
      const chip = document.createElement('span');
      chip.className = 'buff-chip debuff';
      chip.textContent = `🩸 별빛의 베임 (${st.playerBleedTimer.toFixed(1)}s)`;
      buffsEl.appendChild(chip);
    }
    if (st.maxHpHalvedTimer > 0) {
      const chip = document.createElement('span');
      chip.className = 'buff-chip debuff';
      chip.textContent = `⚔ 은하 절단: 최대HP 절반 (${st.maxHpHalvedTimer.toFixed(1)}s)`;
      buffsEl.appendChild(chip);
    }

    // 3D Quickbar buttons
    if (this.selectedDim === '3d') {
      const qb = document.getElementById('hud-3d-quickbar');
      qb.innerHTML = `
        <button class="qb-btn" data-it="apple" ${st.items.apple <= 0 ? 'disabled' : ''}>[1] 🍎${st.items.apple}</button>
        <button class="qb-btn" data-it="attack" ${st.items.attack <= 0 ? 'disabled' : ''}>[2] 💥${st.items.attack}</button>
        <button class="qb-btn" data-it="defense" ${st.items.defense <= 0 ? 'disabled' : ''}>[3] 🛡${st.items.defense}</button>
        <button class="qb-btn" data-it="potion" ${st.items.potion <= 0 ? 'disabled' : ''}>[4] ✨${st.items.potion}</button>
      `;
      qb.querySelectorAll('.qb-btn').forEach((btn) => {
        btn.onclick = () => this.useItem(btn.dataset.it);
      });
    }

    // Total Damage Counter (+ 추가규칙)
    const tdEl = document.getElementById('total-damage-counter');
    if (st.totalDamageShown > 0) {
      tdEl.classList.remove('hidden');
      document.getElementById('td-value').textContent = `-${Math.round(st.totalDamageShown)}`;
    } else {
      tdEl.classList.add('hidden');
    }
  }

  showToast(msg) {
    const el = document.getElementById('battle-toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => el.classList.add('hidden'), 2800);
  }

  endBattle(victory) {
    const stats = {
      dealt: Math.round(this.state.totalPlayerDamageDealt),
      taken: Math.round(this.state.totalDamageTaken),
      patterns: this.state.patternsPassed
    };
    setTimeout(() => {
      this.cleanupBattle();
      sound.stopBGM();
      this.showScreen('screen-ending');

      const data = victory ? ENDINGS.victory : ENDINGS.defeat;
      const badge = document.getElementById('ending-badge');
      badge.textContent = data.badge;
      badge.classList.toggle('defeat', !victory);
      document.getElementById('ending-title').textContent = data.title;
      document.getElementById('ending-story').textContent = data.story;
      document.getElementById('ending-stats').innerHTML = `
        <div class="stat-box"><small>총 가한 피해</small><strong>${stats.dealt.toLocaleString()}</strong></div>
        <div class="stat-box"><small>총 받은 피해</small><strong>${stats.taken.toLocaleString()}</strong></div>
        <div class="stat-box"><small>돌파한 패턴</small><strong>${stats.patterns}회</strong></div>
      `;
      if (victory) sound.playHeal();
      else sound.playDamage(true);
    }, 650);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__astraApp = new GameApp();
});
