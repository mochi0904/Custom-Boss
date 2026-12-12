import { SKILL_CATALOG, createDefaultConfig } from '../core/config.js';

const STORAGE_KEY = 'astra_custom_boss_cfg_v1';

const BOSS_FIELDS = [
  { key: 'bossShield', label: '보스 초기 보호막 (체력 위장)', min: 0, max: 5000, step: 50 },
  { key: 'bossMaxHp', label: '보스 본체 HP', min: 100, max: 30000, step: 100 },
  { key: 'bossForm2Hp', label: '제2형태(2페이지) HP', min: 1, max: 50, step: 1 },
  { key: 'bossForm2Shield', label: '제2형태(2페이지) 보호막', min: 0, max: 50, step: 1 },
  { key: 'bossSpeedFixed', label: '고정 스킬 속도 (고정 모드일 때)', min: 0, max: 5000, step: 100 },
  { key: 'bossAttackRate', label: '보스 공격 빈도 / 생성 속도 배율', min: 0.3, max: 3.0, step: 0.1 },
  { key: 'bossAttackDuration', label: '공격 유지 시간(초) 배율', min: 0.4, max: 2.5, step: 0.1 },
  { key: 'bossProjectileSize', label: '공격 크기 배율', min: 0.5, max: 2.5, step: 0.1 },
  { key: 'bossDamageMult', label: '보스 공격 데미지 배율', min: 0.1, max: 4.0, step: 0.1 }
];

const PLAYER_FIELDS = [
  { key: 'playerMaxHp', label: '플레이어 최대 HP', min: 10, max: 1000, step: 10 },
  { key: 'playerBaseAtk', label: '플레이어 기본 공격력', min: 1, max: 300, step: 1 },
  { key: 'playerMoveSpeed', label: '플레이어 이동 속도', min: 120, max: 550, step: 10 },
  { key: 'rhythmSpeed', label: '리듬 차징(커서) 속도', min: 0.4, max: 3.0, step: 0.1 },
  { key: 'strikesP1', label: '페이즈1 공격 횟수', min: 1, max: 10, step: 1 },
  { key: 'strikesP2', label: '페이즈2 공격 횟수', min: 1, max: 10, step: 1 },
  { key: 'strikesP3', label: '페이즈3 공격 횟수', min: 1, max: 10, step: 1 },
  { key: 'appleCount', label: '🍎 사과 개수', min: 0, max: 50, step: 1 },
  { key: 'appleMaxPerTurn', label: '🍎 한 턴당 사과 사용 제한', min: 1, max: 10, step: 1 },
  { key: 'appleHealSeconds', label: '🍎 사과 회복 시간(초)', min: 1, max: 30, step: 1 },
  { key: 'attackItemCount', label: '💥 공격 아이템(성운 파편) 개수', min: 0, max: 30, step: 1 },
  { key: 'attackItemDamage', label: '💥 공격 아이템 피해량', min: 20, max: 1500, step: 20 },
  { key: 'defenseItemCount', label: '🛡 방어 아이템(성좌의 방패) 개수', min: 0, max: 30, step: 1 },
  { key: 'defenseItemShield', label: '🛡 방어 아이템 보호막', min: 10, max: 500, step: 10 },
  { key: 'potionCount', label: '✨ 즉시 회복 물약 개수', min: 0, max: 30, step: 1 },
  { key: 'potionHeal', label: '✨ 물약 회복량', min: 10, max: 500, step: 10 }
];

export class CustomEditorUI {
  constructor() {
    this.config = this.loadSaved() || createDefaultConfig('custom');
  }

  loadSaved() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return { ...createDefaultConfig('custom'), ...JSON.parse(raw) };
    } catch {}
    return null;
  }

  save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.config));
    } catch {}
  }

  applyPreset(name) {
    const base = createDefaultConfig('custom');
    if (name === 'bullet_hell') {
      base.bossAttackRate = 2.0;
      base.bossAttackDuration = 1.4;
      base.bossDamageMult = 1.3;
      base.appleCount = 8;
      base.appleMaxPerTurn = 2;
    } else if (name === 'speedster') {
      base.bossSpeedScaleMode = 'fixed';
      base.bossSpeedFixed = 5000;
      base.rhythmSpeed = 1.5;
      base.playerMoveSpeed = 360;
    } else if (name === 'glass_cannon') {
      base.playerMaxHp = 50;
      base.playerBaseAtk = 120;
      base.bossMaxHp = 3500;
      base.bossDamageMult = 2.0;
    }
    this.config = base;
    this.render();
  }

  render() {
    this.renderFieldGroup('custom-boss-fields', BOSS_FIELDS, true);
    this.renderFieldGroup('custom-player-fields', PLAYER_FIELDS, false);
    this.renderSkills();
    this.renderQueue();
  }

  renderFieldGroup(containerId, fields, includeBossToggles) {
    const wrap = document.getElementById(containerId);
    wrap.innerHTML = '';

    if (includeBossToggles) {
      const modeDiv = document.createElement('div');
      modeDiv.className = 'cfg-field';
      modeDiv.innerHTML = `
        <div class="cfg-field-top">
          <span>스킬 속도 계산 방식</span>
          <select id="cfg-speed-mode" class="styled-select">
            <option value="dynamic" ${this.config.bossSpeedScaleMode === 'dynamic' ? 'selected' : ''}>동적 (5000 - 남은HP)</option>
            <option value="fixed" ${this.config.bossSpeedScaleMode === 'fixed' ? 'selected' : ''}>고정 속도 사용</option>
          </select>
        </div>
        <label style="font-size:12px; display:flex; align-items:center; gap:6px; margin-top:6px;">
          <input type="checkbox" id="cfg-awakening-5" ${this.config.enableAwakeningEvery5 ? 'checked' : ''} />
          5패턴마다 [은하 절단] 각성기 자동 발동
        </label>
      `;
      wrap.appendChild(modeDiv);
      modeDiv.querySelector('#cfg-speed-mode').addEventListener('change', (e) => {
        this.config.bossSpeedScaleMode = e.target.value;
      });
      modeDiv.querySelector('#cfg-awakening-5').addEventListener('change', (e) => {
        this.config.enableAwakeningEvery5 = e.target.checked;
      });
    }

    fields.forEach((f) => {
      const div = document.createElement('div');
      div.className = 'cfg-field';
      const val = this.config[f.key];
      div.innerHTML = `
        <div class="cfg-field-top">
          <span>${f.label}</span>
          <input type="number" min="${f.min}" max="${f.max}" step="${f.step}" value="${val}" />
        </div>
        <input type="range" min="${f.min}" max="${f.max}" step="${f.step}" value="${val}" />
      `;
      const num = div.querySelector('input[type="number"]');
      const rng = div.querySelector('input[type="range"]');
      const sync = (v) => {
        const parsed = Number(v);
        this.config[f.key] = Number.isNaN(parsed) ? f.min : parsed;
        num.value = this.config[f.key];
        rng.value = Math.min(f.max, Math.max(f.min, this.config[f.key]));
      };
      num.addEventListener('input', (e) => sync(e.target.value));
      rng.addEventListener('input', (e) => sync(e.target.value));
      wrap.appendChild(div);
    });
  }

  renderSkills() {
    const cat = document.getElementById('custom-skills-catalog');
    cat.innerHTML = '';

    document.querySelectorAll('input[name="patternOrderMode"]').forEach((r) => {
      r.checked = r.value === this.config.patternOrderMode;
      r.onchange = () => {
        if (r.checked) this.config.patternOrderMode = r.value;
      };
    });

    SKILL_CATALOG.forEach((sk) => {
      const enabled = this.config.enabledSkills.includes(sk.id);
      const card = document.createElement('div');
      card.className = `skill-card ${enabled ? 'enabled' : ''}`;
      card.innerHTML = `
        <div class="skill-card-head">
          <span>#${sk.id} ${sk.name}</span>
          <input type="checkbox" ${enabled ? 'checked' : ''} title="랜덤 풀 포함" />
        </div>
        <div class="skill-card-desc">${sk.desc}</div>
        <div class="skill-card-btns">
          <button class="chip-btn small accent btn-add-q">+ 큐에 추가</button>
        </div>
      `;
      card.querySelector('input[type="checkbox"]').addEventListener('change', (e) => {
        if (e.target.checked) {
          if (!this.config.enabledSkills.includes(sk.id)) this.config.enabledSkills.push(sk.id);
        } else {
          this.config.enabledSkills = this.config.enabledSkills.filter((id) => id !== sk.id);
        }
        card.classList.toggle('enabled', e.target.checked);
      });
      card.querySelector('.btn-add-q').addEventListener('click', () => {
        this.config.customPatternQueue.push(sk.id);
        this.renderQueue();
      });
      cat.appendChild(card);
    });
  }

  renderQueue() {
    const qEl = document.getElementById('custom-pattern-queue');
    const cntEl = document.getElementById('queue-count');
    qEl.innerHTML = '';
    cntEl.textContent = `(${this.config.customPatternQueue.length})`;
    this.config.customPatternQueue.forEach((id, idx) => {
      const sk = SKILL_CATALOG.find((s) => s.id === id);
      const pill = document.createElement('span');
      pill.className = 'queue-pill';
      pill.title = '클릭하여 제거';
      pill.textContent = `${idx + 1}. ${sk ? sk.name : id} ✕`;
      pill.addEventListener('click', () => {
        this.config.customPatternQueue.splice(idx, 1);
        this.renderQueue();
      });
      qEl.appendChild(pill);
    });
  }
}
