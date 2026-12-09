const plans = [
  ['雲の入り口', 'bird', 'mushroom'],
  ['風の回廊', 'cat', 'bee'],
  ['光る石畳', 'squirrel', 'cloud', 'bird'],
  ['水音の広場', 'turtle', 'axolotl', 'cat'],
  ['夕灯の番人', 'lamp', 'hedgehog', 'bee'],
  ['ツタの庭', 'snake', 'mushroom', 'cloud'],
  ['折れた石柱', 'golem', 'horse', 'bee'],
  ['黒い渡り廊下', 'ghost', 'hedgehog', 'cat'],
  ['星の足場', 'horse', 'halo', 'cloud', 'squirrel'],
  ['火口のとりで', 'crab', 'dragon', 'halo', 'lamp'],
  ['白霧の橋', 'wind', 'ice', 'cat', 'turtle'],
  ['夜見の書庫', 'owl', 'ghost', 'hedgehog', 'wolf'],
  ['枝角の小径', 'deer', 'snake', 'tree', 'mushroom'],
  ['雲海の小窓', 'ray', 'mirror', 'wind', 'halo'],
  ['あかつきの巣', 'phoenix', 'tiger', 'dragon', 'halo', 'mirror'],
  ['吹雪の天文台', 'ice', 'ray', 'turtle', 'cat', 'wind'],
  ['大樹の天井', 'tree', 'deer', 'snake', 'golem', 'bee'],
  ['影の星座', 'wolf', 'owl', 'ghost', 'mirror', 'ice'],
  ['雷鳴の門', 'tiger', 'mirror', 'ray', 'horse', 'halo'],
  ['天球の王座', 'orb', 'phoenix', 'owl', 'tiger', 'tree', 'wolf'],
];
const tactics = [
  '前衛から順に攻めよう。',
  '回復役が長い戦いを支える。',
  '速い敵の足止めが有効。',
  '盾役と回復役の組み合わせに注意。',
  'ボスは必殺技で形勢を変えてくる。',
];
export const floors = plans.map(([name, ...enemies], i) => {
  const number = i + 1;
  const boss = number % 5 === 0;
  return {
    number,
    name,
    enemies,
    boss,
    zone: number <= 10 ? '浮雲の庭園' : '星影の天文台',
    slots: enemies.map((_, j) => [0, 3, 1, 4, 2, 5][j]),
    tactic: tactics[boss ? 4 : i % 4],
    requirement: number >= 16 ? 12 : number >= 11 ? 5 : 0,
    recruit: boss
      ? { 5: 'lamp', 10: 'crab', 15: 'phoenix', 20: 'orb' }[number]
      : {
          1: 'bird',
          2: 'bee',
          3: 'squirrel',
          4: 'turtle',
          6: 'snake',
          7: 'golem',
          8: 'ghost',
          9: 'halo',
          11: 'wind',
          12: 'owl',
          13: 'deer',
          14: 'ray',
          16: 'ice',
          17: 'tree',
          18: 'wolf',
          19: 'tiger',
        }[number],
    level: 1 + Math.floor(i * 0.57),
    scale: 0.74 + i * 0.014 + (boss ? 0.16 : 0) - (number >= 15 ? 0.055 : 0),
  };
});
