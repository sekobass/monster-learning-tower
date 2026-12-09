export const config = {
  saveVersion: 2,
  teamLimit: 50,
  maxLevel: 35,
  battle: {
    step: 420,
    rounds: 16,
    comboLimit: 3,
    comboAttack: 0.07,
    comboDefense: 0.05,
    comboLoot: 0.1,
    bossSupport: 0.04,
  },
  link: { statMultiplier: 1.14, heal: 0.16, proc: 0.14, crit: 7 },
  training: {
    xp: 25,
    points: 3,
    reviewRewardGap: 8,
    recent: 10,
    weights: { reading: 40, word: 25, calculation: 15, language: 10, science: 10 },
    rewards: [
      { count: 3, item: 'ore', amount: 1, repeat: true },
      { count: 5, item: 'gearTicket', amount: 1, repeat: true },
      { count: 10, item: 'evolution', amount: 1, repeat: true },
      { count: 20, item: 'awakening', amount: 1, repeat: true },
      { count: 30, item: 'monsterTicket', amount: 1, repeat: false },
    ],
  },
  costs: {
    summon: 4,
    evolve: { points: 12, level: 4 },
    awaken: { level: 6 },
    skill: { points: 6 },
    level: { gold: 30, ore: 1, xp: 24 },
  },
};
export const items = {
  ore: '星砂',
  shard: '召喚のかけら',
  gearTicket: 'レア装備交換券',
  evolution: '進化の結晶',
  awakening: '覚醒の結晶',
  monsterTicket: 'レアモンスター交換券',
  essence: 'マモノの魂',
};
export const attributes = { fire: '火', water: '水', wood: '木', light: '光', dark: '闇', neutral: '無' };
export const roles = {
  attack: '攻撃型',
  guard: '防御型',
  magic: '魔法型',
  heal: '回復型',
  speed: '速度型',
  support: '支援型',
};
export const subjects = {
  reading: '国語・文章読解',
  word: '算数・文章問題',
  calculation: '算数・計算',
  language: '漢字・語彙',
  science: '理科・社会',
};
export const statLabels = {
  hp: '最大HP',
  atk: '攻撃力',
  def: '防御力',
  mag: '魔法攻撃力',
  res: '魔法防御力',
  spd: '素早さ',
  crit: 'クリティカル率',
};
export const modes = {
  mixed: ['おまかせ修行', Object.keys(subjects)],
  reading: ['国語修行', ['reading']],
  math: ['算数修行', ['word', 'calculation']],
  language: ['漢字・語彙修行', ['language']],
  science: ['理科・社会修行', ['science']],
  review: ['苦手克服修行', Object.keys(subjects)],
};
