import { sound } from './audio.js';

export class BossBattleState {
  constructor(config, hooks = {}) {
    this.cfg = config;
    this.hooks = hooks; // { onShieldBreak, onPhaseChange, onForm2, onAwakening, onVictory, onDefeat, onToast, onForcePlayerTurn }

    // Boss stats
    this.bossShieldMax = Math.max(0, Number(config.bossShield) || 0);
    this.bossShield = this.bossShieldMax;
    this.bossMaxHp = Math.max(1, Number(config.bossMaxHp) || 5000);
    this.bossHp = this.bossMaxHp;

    this.inForm2 = false;
    this.form2Shield = Math.max(0, Number(config.bossForm2Shield) || 0);
    this.form2HpMax = Math.max(1, Number(config.bossForm2Hp) || 3);
    this.form2Hp = this.form2HpMax;

    this.shieldBroken = this.bossShieldMax === 0;
    this.currentPhase = 1; // 1 (>66%), 2 (33%..66%), 3 (<=33%)

    // Player stats
    this.basePlayerMaxHp = Math.max(1, Number(config.playerMaxHp) || 100);
    this.playerMaxHp = this.basePlayerMaxHp;
    this.playerHp = this.playerMaxHp;
    this.playerGuardMult = 1.0;

    // Items
    this.items = {
      apple: Number(config.appleCount) || 0,
      attack: Number(config.attackItemCount) || 0,
      defense: Number(config.defenseItemCount) || 0,
      potion: Number(config.potionCount) || 0
    };
    this.applesUsedThisTurn = 0;
    this.tempShield = 0;

    // Apple HoT: 10s full heal, pauses 1s on taking damage
    this.appleHealActive = false;
    this.appleHealRemaining = 0;
    this.appleHealPauseTimer = 0;

    // Starlight Laceration (별빛의 베임)
    this.playerBleedTimer = 0;
    this.playerBleedAcc = 0;
    this.bossBleedTimer = 0;
    this.bossBleedAcc = 0;

    // Galaxy Severance Max HP halve timer (10s)
    this.maxHpHalvedTimer = 0;

    // Total damage tracker (+ 추가규칙: 0.1초마다 누적 데미지, 2초간 무피격 시 사라짐)
    this.damageTickBuffer = 0;
    this.damageTickTimer = 0;
    this.totalDamageShown = 0;
    this.noDamageTimer = 0;

    // Progression & stats
    this.patternsPassed = 0;
    this.awakeningCounter = 0; // triggers #9 every 5 patterns
    this.skillIndex = 0;
    this.totalPlayerDamageDealt = 0;
    this.totalDamageTaken = 0;
    this.turnsElapsed = 0;
    this.finished = false;
    this.forcedPlayerTurnRequested = false;

    // Trigger guards
    this.hp70BleedCooldown = 0;
  }

  getBossHpRatio() {
    if (this.inForm2) return this.form2Hp / this.form2HpMax;
    return this.bossHp / this.bossMaxHp;
  }

  getCurrentPhase() {
    if (this.inForm2) return 4;
    const r = this.getBossHpRatio();
    if (r > 0.66) return 1;
    if (r > 0.33) return 2;
    return 3;
  }

  // Skill Speed = 5000 - remainingHp (max 5000)
  getSkillSpeedValue() {
    if (this.cfg.bossSpeedScaleMode === 'fixed') {
      return Math.min(5000, Math.max(0, Number(this.cfg.bossSpeedFixed) || 1500));
    }
    if (this.inForm2) return 5000;
    const remaining = this.bossHp;
    const val = Math.min(5000, Math.max(0, 5000 - remaining));
    // Also scale proportionally if custom maxHp != 5000
    if (this.bossMaxHp !== 5000 && this.bossMaxHp > 0) {
      const lostRatio = 1 - remaining / this.bossMaxHp;
      return Math.min(5000, Math.round(lostRatio * 5000));
    }
    return val;
  }

  // Normalized multiplier for physics movement (1.0x at 5000 HP -> 2.35x at 0 HP)
  getSpeedMultiplier() {
    const spd = this.getSkillSpeedValue();
    return 1.0 + (spd / 5000) * 1.35;
  }

  // Boss projectile quantity multiplier increases as HP decreases
  getQuantityMultiplier() {
    const phase = this.getCurrentPhase();
    const base = phase === 1 ? 0.85 : phase === 2 ? 1.1 : phase === 3 ? 1.35 : 1.5;
    return base * (Number(this.cfg.bossAttackRate) || 1.0);
  }

  getStrikesForTurn() {
    const p = this.getCurrentPhase();
    if (p === 4) return 1;
    if (p === 1) return Math.max(1, Number(this.cfg.strikesP1) || 4);
    if (p === 2) return Math.max(1, Number(this.cfg.strikesP2) || 3);
    return Math.max(1, Number(this.cfg.strikesP3) || 2);
  }

  applyPlayerAttack(multiplier, label = '') {
    if (this.finished) return { dealt: 0, label };
    const raw = Math.round((Number(this.cfg.playerBaseAtk) || 24) * multiplier);
    return this.damageBoss(raw, true, label);
  }

  damageBoss(amount, isPlayerHit = true, label = '') {
    if (this.finished) return { dealt: 0, label };
    let dmg = Math.max(1, Math.round(amount));

    if (!this.shieldBroken && this.bossShield > 0) {
      const absorbed = Math.min(this.bossShield, dmg);
      this.bossShield -= absorbed;
      this.totalPlayerDamageDealt += absorbed;
      if (this.bossShield <= 0) {
        this.shieldBroken = true;
        sound.playShieldBreak();
        this.hooks.onShieldBreak?.();
      }
      return { dealt: absorbed, hitShield: true, label };
    }

    if (this.inForm2) {
      if (this.form2Shield > 0) {
        const sAbs = Math.min(this.form2Shield, 1);
        this.form2Shield -= sAbs;
        return { dealt: sAbs, hitShield: true, form2: true, label };
      }
      // 2페이지에 받는 피해는 배수가 몇배든 무조건 1
      dmg = isPlayerHit ? 1 : dmg;
      this.form2Hp = Math.max(0, this.form2Hp - dmg);
      this.totalPlayerDamageDealt += dmg;
      if (this.form2Hp <= 0) {
        this.finished = true;
        this.hooks.onVictory?.();
      }
      return { dealt: dmg, form2: true, label };
    }

    this.bossHp = Math.max(0, this.bossHp - dmg);
    this.totalPlayerDamageDealt += dmg;

    const newPhase = this.getCurrentPhase();
    if (newPhase !== this.currentPhase && this.bossHp > 0) {
      this.currentPhase = newPhase;
      sound.startBGM(newPhase);
      this.hooks.onPhaseChange?.(newPhase);
    }

    if (this.bossHp <= 0) {
      this.inForm2 = true;
      this.currentPhase = 4;
      sound.startBGM(4);
      this.hooks.onForm2?.();
    }

    return { dealt: dmg, label };
  }

  useApple() {
    if (this.items.apple <= 0) return false;
    if (this.applesUsedThisTurn >= (Number(this.cfg.appleMaxPerTurn) || 1)) return false;
    this.items.apple -= 1;
    this.applesUsedThisTurn += 1;
    this.appleHealActive = true;
    this.appleHealRemaining = Math.max(1, Number(this.cfg.appleHealSeconds) || 10);
    this.appleHealPauseTimer = 0;
    sound.playHeal();
    this.hooks.onToast?.('🍎 사과 사용! 10초 동안 최대 HP까지 회복 (피격 시 1초 정지)');
    return true;
  }

  useAttackItem() {
    if (this.items.attack <= 0) return null;
    this.items.attack -= 1;
    const dmg = Math.max(1, Number(this.cfg.attackItemDamage) || 180);
    sound.playHit(6);
    const res = this.damageBoss(dmg, false, '성운 파편');
    this.hooks.onToast?.(`💥 성운 파편 투척! 아스트라에게 ${res.dealt} 피해!`);
    return res;
  }

  useDefenseItem() {
    if (this.items.defense <= 0) return false;
    this.items.defense -= 1;
    const shield = Math.max(1, Number(this.cfg.defenseItemShield) || 40);
    this.tempShield += shield;
    sound.playHeal();
    this.hooks.onToast?.(`🛡 성좌의 방패 발동! 임시 보호막 +${shield}`);
    return true;
  }

  usePotion() {
    if (this.items.potion <= 0) return false;
    this.items.potion -= 1;
    const heal = Math.max(1, Number(this.cfg.potionHeal) || 50);
    this.playerHp = Math.min(this.playerMaxHp, this.playerHp + heal);
    sound.playHeal();
    this.hooks.onToast?.(`✨ 별빛 물약 사용! HP +${heal} 회복`);
    return true;
  }

  damagePlayer(rawAmount, options = {}) {
    if (this.finished) return 0;
    const {
      ignoreMult = false,
      isCritical = false,
      allowDeath = true,
      exactSet = false
    } = options;

    let dmg = ignoreMult ? rawAmount : rawAmount * (Number(this.cfg.bossDamageMult) || 1.0);
    dmg = dmg * this.playerGuardMult;

    if (!exactSet && this.tempShield > 0 && dmg > 0) {
      const block = Math.min(this.tempShield, dmg);
      this.tempShield -= block;
      dmg -= block;
    }

    const applied = Math.max(0, Math.round(dmg * 10) / 10);
    if (applied <= 0) return 0;

    if (allowDeath) {
      this.playerHp = Math.max(0, this.playerHp - applied);
    } else {
      this.playerHp = Math.max(1, this.playerHp - applied);
    }

    // Apple HoT pause rule: if damaged while healing, pause 1.0 second
    if (this.appleHealActive) {
      this.appleHealPauseTimer = 1.0;
    }

    // Track 0.1s damage accumulation
    this.damageTickBuffer += applied;
    this.noDamageTimer = 0;
    this.totalDamageTaken += applied;

    sound.playDamage(isCritical);

    if (this.playerHp <= 0 && !this.finished) {
      this.playerHp = 0;
      this.finished = true;
      this.hooks.onDefeat?.();
    }
    return applied;
  }

  instantKillPlayer() {
    if (this.finished) return;
    this.damageTickBuffer += this.playerHp;
    this.totalDamageTaken += this.playerHp;
    this.playerHp = 0;
    this.finished = true;
    sound.playDamage(true);
    this.hooks.onDefeat?.();
  }

  setPlayerHpTo1() {
    if (this.finished) return;
    if (this.playerHp > 1) {
      const diff = this.playerHp - 1;
      this.damageTickBuffer += diff;
      this.noDamageTimer = 0;
      this.totalDamageTaken += diff;
      this.playerHp = 1;
      if (this.appleHealActive) this.appleHealPauseTimer = 1.0;
      sound.playDamage(true);
    }
  }

  applyPlayerStarlightBleed(duration = 2.0) {
    this.playerBleedTimer = Math.max(this.playerBleedTimer, duration);
  }

  applyBossStarlightBleed(duration = 10.0) {
    this.bossBleedTimer = Math.max(this.bossBleedTimer, duration);
    this.forcedPlayerTurnRequested = true;
    this.hooks.onToast?.('☄ 보스에게 [별빛의 베임] 부여! 즉시 플레이어 턴 전환!');
    this.hooks.onForcePlayerTurn?.();
  }

  // Galaxy Severance hit effect: halves total HP for 10s, restores current HP to halved max
  applyGalaxySeveranceHit() {
    const halved = Math.max(1, Math.floor(this.basePlayerMaxHp / 2));
    this.playerMaxHp = halved;
    this.playerHp = halved;
    this.maxHpHalvedTimer = 10.0;
    this.hooks.onToast?.(`⚔ 은하 절단 피격! 10초간 최대 HP 절반(${halved}) & 현재 HP 최대 회복!`);
  }

  update(dt) {
    if (this.finished) return;

    if (this.hp70BleedCooldown > 0) this.hp70BleedCooldown -= dt;

    // 1. Apple HoT (10s to reach max HP, pauses 1s if damaged)
    if (this.appleHealActive) {
      if (this.appleHealPauseTimer > 0) {
        this.appleHealPauseTimer = Math.max(0, this.appleHealPauseTimer - dt);
      } else {
        const healDuration = Math.max(1, Number(this.cfg.appleHealSeconds) || 10);
        const ratePerSec = this.playerMaxHp / healDuration;
        this.playerHp = Math.min(this.playerMaxHp, this.playerHp + ratePerSec * dt);
        this.appleHealRemaining -= dt;
        if (this.appleHealRemaining <= 0) {
          this.appleHealActive = false;
          this.appleHealRemaining = 0;
        }
      }
    }

    // 2. Player Starlight Laceration (별빛의 베임: 3 dmg/sec)
    if (this.playerBleedTimer > 0) {
      this.playerBleedTimer = Math.max(0, this.playerBleedTimer - dt);
      this.playerBleedAcc += dt;
      if (this.playerBleedAcc >= 0.5) {
        this.playerBleedAcc -= 0.5;
        this.damagePlayer(1.5, { ignoreMult: true });
      }
    }

    // 3. Boss Starlight Laceration (10s, 3 dmg/sec)
    if (this.bossBleedTimer > 0) {
      this.bossBleedTimer = Math.max(0, this.bossBleedTimer - dt);
      this.bossBleedAcc += dt;
      if (this.bossBleedAcc >= 1.0) {
        this.bossBleedAcc -= 1.0;
        this.damageBoss(3, false, '별빛의 베임');
      }
    }

    // 4. Galaxy Severance Max HP halve recovery
    if (this.maxHpHalvedTimer > 0) {
      this.maxHpHalvedTimer -= dt;
      if (this.maxHpHalvedTimer <= 0) {
        this.maxHpHalvedTimer = 0;
        const ratio = this.playerHp / Math.max(1, this.playerMaxHp);
        this.playerMaxHp = this.basePlayerMaxHp;
        this.playerHp = Math.min(this.playerMaxHp, Math.max(1, Math.round(this.playerMaxHp * ratio)));
      }
    }

    // 5. 0.1s Total Damage Counter + 2s vanish
    this.damageTickTimer += dt;
    if (this.damageTickTimer >= 0.1) {
      this.damageTickTimer -= 0.1;
      if (this.damageTickBuffer > 0) {
        this.totalDamageShown += this.damageTickBuffer;
        this.damageTickBuffer = 0;
      }
    }
    this.noDamageTimer += dt;
    if (this.noDamageTimer >= 2.0 && this.totalDamageShown > 0) {
      this.totalDamageShown = 0;
    }
  }

  pickNextSkillId() {
    // Check 5-pattern Awakening trigger (#9 은하 절단)
    if (this.cfg.enableAwakeningEvery5 && this.awakeningCounter >= 5) {
      this.awakeningCounter = 0;
      this.hooks.onAwakening?.();
      return 9;
    }

    const enabled = (this.cfg.enabledSkills && this.cfg.enabledSkills.length > 0)
      ? this.cfg.enabledSkills
      : [1, 2, 3, 4, 5, 6, 7, 8];

    if (this.inForm2 && enabled.includes(10)) {
      this.awakeningCounter++;
      return 10;
    }

    if (this.cfg.patternOrderMode === 'queue' && this.cfg.customPatternQueue?.length > 0) {
      const id = this.cfg.customPatternQueue[this.skillIndex % this.cfg.customPatternQueue.length];
      this.skillIndex++;
      this.awakeningCounter++;
      return id;
    }

    if (this.cfg.patternOrderMode === 'scripted') {
      const phase = this.getCurrentPhase();
      const pools = {
        1: [2, 6, 7, 1, 8, 2, 5],
        2: [3, 4, 1, 5, 7, 8, 6, 2],
        3: [4, 3, 7, 1, 5, 8, 6, 10]
      };
      const seq = pools[phase] || pools[1];
      const id = seq[this.skillIndex % seq.length];
      this.skillIndex++;
      this.awakeningCounter++;
      return id;
    }

    // Random from enabled (excluding #9 if auto-awakening handles it, unless only #9)
    const pool = enabled.filter((id) => id !== 9 || enabled.length === 1);
    const id = pool[Math.floor(Math.random() * pool.length)];
    this.awakeningCounter++;
    return id;
  }

  onPatternFinished() {
    this.patternsPassed++;
    this.turnsElapsed++;
  }

  startPlayerTurn() {
    this.applesUsedThisTurn = 0;
    this.playerGuardMult = 1.0;
    this.forcedPlayerTurnRequested = false;
  }
}
