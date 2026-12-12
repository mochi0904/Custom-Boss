export const SKILL_CATALOG = [
  {
    id: 1,
    name: '블랙홀 소환',
    en: 'Black Hole Summon',
    desc: '중앙으로 끌어당겨 0.1초마다 1피해. P키 3회로 탈출! 실패(10피해) 시 폭발 50피해+튕겨남. 탈출 시 겹치지 않는 휘어진 별 50개(좌20·중10·우20) 발사.'
  },
  {
    id: 2,
    name: '은하수의 검',
    en: 'Sword of the Milky Way',
    desc: '상/하/좌/우에서 날아오는 은하수의 검. 직격 30, 스침(그레이즈) 50 크리티컬! 무피격 시 20% 확률로 시계·반시계 20검 동시 회전 발동(피격 시 즉시 턴 종료).'
  },
  {
    id: 3,
    name: '공허의 검',
    en: 'Sword of the Void',
    desc: '어둡고 얇은 검과 0.2초 보라색 트레일. 스침 피해 없음! 피격 시 4모서리에 약한 블랙홀(피해 1/10) 소환. 회피 시 모서리에서 중앙으로 별빛 화살(5피해, 5% 즉사+고퀄 블랙홀).'
  },
  {
    id: 4,
    name: '황혼의 검',
    en: 'Sword of Twilight',
    desc: '6초간 14~45도 각도로 화면을 20~100회 가른다. 갈리기 2초 전 붉은 경고 네모가 생성되며 소환 속도가 점점 빨라진다.'
  },
  {
    id: 5,
    name: '은하수',
    en: 'Milky Way Beam',
    desc: '초당 10(0.1초당 1) 피해의 레이저 3초 지속. 50% 확률로 3갈래 분열. 플레이어 HP가 70이 되면 2초간 초당 3 피해 [별빛의 베임] 부여.'
  },
  {
    id: 6,
    name: '휘어진 별',
    en: 'Curved Stars',
    desc: '3~99개의 별이 랜덤으로 휘어지며 플레이어를 추적한다. 개당 1~33 랜덤 피해. 10% 확률로 보스 HP 20 회복.'
  },
  {
    id: 7,
    name: '별빛 화살',
    en: 'Starlight Arrows',
    desc: '겹치지 않는 50발(좌20·중앙 유도4초 10·우20). 발당 5피해, 피격 시 5% 확률로 HP가 1이 되고 은하수의 검 히든 스킬 즉시 발동.'
  },
  {
    id: 8,
    name: '혜성 충돌',
    en: 'Comet Impact',
    desc: '태양계 랜덤 행성이 충돌하여 플레이어에게 [별빛의 베임] 부여. 30% 확률로 보스도 10초간 별빛의 베임을 입으며 즉시 플레이어 턴이 된다.'
  },
  {
    id: 9,
    name: '은하 절단',
    en: 'Galaxy Severance',
    desc: '패턴 5회마다 발동하는 각성기. 화면이 좌(WASD)/우(화살표)로 10초간 분할된다. 일격 피격 시 전체 HP가 10초간 절반이 되는 대신 현재 HP가 최대로 회복된다.'
  },
  {
    id: 10,
    name: '최후의 일격',
    en: 'Final Strike',
    desc: '0.3초간 0.15초마다 깜빡이는 모서리 초록 무적공간 예고 후, 플레이어 HP를 1로 만들고 무수한 별빛 탄막을 퍼붓는다.'
  }
];

export const SOLAR_PLANETS = [
  { name: '수성 (Mercury)', colorA: '#9ca3af', colorB: '#4b5563', radius: 34, rings: false, bands: false },
  { name: '금성 (Venus)', colorA: '#fde68a', colorB: '#d97706', radius: 42, rings: false, bands: true },
  { name: '지구 (Earth)', colorA: '#38bdf8', colorB: '#10b981', radius: 44, rings: false, bands: false },
  { name: '화성 (Mars)', colorA: '#fb7185', colorB: '#9f1239', radius: 38, rings: false, bands: false },
  { name: '목성 (Jupiter)', colorA: '#fed7aa', colorB: '#b45309', radius: 58, rings: false, bands: true },
  { name: '토성 (Saturn)', colorA: '#fef08a', colorB: '#ca8a04', radius: 50, rings: true, bands: true },
  { name: '천왕성 (Uranus)', colorA: '#a5f3fc', colorB: '#0891b2', radius: 46, rings: true, bands: false },
  { name: '해왕성 (Neptune)', colorA: '#60a5fa', colorB: '#1d4ed8', radius: 46, rings: false, bands: true }
];

export function createDefaultConfig(mode = 'normal') {
  return {
    mode, // 'normal' | 'custom'
    // Player settings
    playerMaxHp: 100,
    playerBaseAtk: 24,
    playerMoveSpeed: 260, // 2D px/s (3D maps proportionally)
    rhythmSpeed: 1.0,
    multGreen: 1.5,
    multYellow: 3.7,
    multRed: 5.8,
    multBlack: 10.2,
    strikesP1: 4,
    strikesP2: 3,
    strikesP3: 2,

    // Items
    appleCount: 4,
    appleMaxPerTurn: 1,
    appleHealSeconds: 10,
    attackItemCount: mode === 'custom' ? 2 : 0,
    attackItemDamage: 180,
    defenseItemCount: mode === 'custom' ? 2 : 0,
    defenseItemShield: 40,
    potionCount: mode === 'custom' ? 2 : 0,
    potionHeal: 50,

    // Boss settings
    bossShield: 500,
    bossMaxHp: 5000,
    bossForm2Hp: 3,
    bossForm2Shield: 0,
    bossSpeedScaleMode: 'dynamic', // 'dynamic' (5000 - remainingHp) | 'fixed'
    bossSpeedFixed: 1500,
    bossAttackRate: 1.0,
    bossAttackDuration: 1.0,
    bossProjectileSize: 1.0,
    bossDamageMult: 1.0,
    enableAwakeningEvery5: true,

    // Skill pool
    enabledSkills: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
    patternOrderMode: mode === 'custom' ? 'queue' : 'scripted',
    customPatternQueue: [1, 2, 3, 4, 5, 6, 7, 8]
  };
}

export const STORY_CUTSCENES = {
  opening: [
    {
      speaker: '나레이션',
      chapter: 'PROLOGUE : 무너진 성좌',
      portrait: 'assets/astra_boss.jpg',
      text: '은하의 끝자락, 별빛이 얼어붙은 제단 위에서 한때 별들을 엮던 수호자 [아스트라]가 홀로 눈을 떴다.'
    },
    {
      speaker: '아스트라',
      chapter: 'PROLOGUE : 별빛의 시련',
      portrait: 'assets/astra_boss.jpg',
      text: '"수천 년의 밤을 버텨온 나의 성운을… 작은 불꽃 하나가 건드리려 하는가. 좋지. 네 리듬과 의지가 별의 심연을 견뎌낼 수 있는지 시험해주마."'
    },
    {
      speaker: '시스템 가이드',
      chapter: 'BATTLE TIP',
      portrait: 'assets/apple_item.jpg',
      text: '리듬 공격의 검은 중심(×10.2)을 노리세요! 위기 시 [사과]는 10초에 걸쳐 최대 HP까지 회복시켜 줍니다(피격 시 1초 정지). 처음 보이는 HP 500은 아스트라의 외곽 보호막입니다!'
    }
  ],
  shieldBreak: [
    {
      speaker: '아스트라',
      chapter: 'SHIELD SHATTERED',
      portrait: 'assets/astra_boss.jpg',
      text: '"호오… 그 500의 성운 장막을 찢어냈군. 하지만 방금 무너진 것은 내 껍질에 불과해. 진짜 별빛의 무게(HP 5,000)를 마주해라!"'
    }
  ],
  phase2: [
    {
      speaker: '아스트라',
      chapter: 'PHASE 2 : 황혼의 각성',
      portrait: 'assets/astra_boss.jpg',
      text: '"HP 66% 이하… 내 심장부의 황혼이 깨어나고 있어! 이제부터 검은 더 빠르고, 별빛은 더욱 날카롭게 너를 베어낼 것이다!"'
    }
  ],
  phase3: [
    {
      speaker: '아스트라',
      chapter: 'PHASE 3 : 종말의 은하',
      portrait: 'assets/astra_awakened.jpg',
      text: '"성좌의 붕괴가 시작되었다! 남은 생명력이 줄어들수록, 우주의 모든 궤적이 광속으로 폭주한다!"'
    }
  ],
  awakening: [
    {
      speaker: '아스트라',
      chapter: 'AWAKENING : 은하 절단',
      portrait: 'assets/astra_awakened.jpg',
      text: '"다섯 번의 별을 견뎠다면… 차원 자체를 둘로 가르겠다! 좌측은 WASD, 우측은 화살표로 버텨내라!"'
    }
  ],
  form2: [
    {
      speaker: '아스트라',
      chapter: 'FINAL FORM : 제2형태 (HP 3)',
      portrait: 'assets/astra_awakened.jpg',
      text: '"아직 끝나지 않았어…! 내 모든 마력을 단 3의 불씨에 응축한다. 어떤 치명타도 단 1의 피해만 입힐 수 있을 뿐… [최후의 일격]을 받아라!"'
    }
  ]
};

export const ENDINGS = {
  victory: {
    badge: 'ENDING 01 // SUCCESS',
    title: '여명의 별빛 — 새로운 성좌의 탄생',
    story:
      '마지막 제2형태의 불씨마저 꿰뚫은 순간, 아스트라를 묶고 있던 공허의 사슬이 빛의 가루가 되어 흩어졌다.\n\n"훌륭해… 너의 리듬이 얼어붙었던 은하를 다시 뛰게 했구나."\n\n아스트라는 미소 지으며 왕관을 벗어 밤하늘로 띄웠고, 무너졌던 별자리들이 하나둘 제자리를 찾으며 새벽빛이 차원을 물들였다.'
  },
  defeat: {
    badge: 'ENDING 02 // FAILURE',
    title: '심연의 정적 — 블랙홀에 삼켜진 빛',
    story:
      '수많은 별빛의 검과 끝없는 중력 앞에서, 마지막 불꽃이 서서히 식어갔다.\n\n"안타깝군. 아직 이 우주의 무게를 짊어지기엔 이른 모양이다…"\n\n아스트라는 조용히 고개를 저으며 당신이 쓰러진 자리에 작은 블랙홀을 남겼다. 성좌의 제단에는 다시 영원한 밤이 찾아왔다.'
  }
};
