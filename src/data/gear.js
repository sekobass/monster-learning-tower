export const slots = { weapon: '武器', armor: '防具', accessory: 'アクセサリー' };
export const gear = [
  ['twig', '若枝の杖', 'weapon', 1, { mag: 7 }, '回復と魔法攻撃を強化'],
  ['sword', '雲鉄の剣', 'weapon', 1, { atk: 8 }, '通常攻撃を強化'],
  ['vest', '旅人のマント', 'armor', 1, { hp: 19, def: 4 }, '前衛の耐久力を強化'],
  ['bell', '風鳴りの鈴', 'accessory', 1, { spd: 7 }, '行動順を早める'],
  ['prism', '月晶のつえ', 'weapon', 2, { mag: 15, crit: 3 }, '魔法と回復を強化'],
  ['blade', '火鳥のつるぎ', 'weapon', 2, { atk: 15, crit: 4 }, '攻撃と会心を強化'],
  ['shell', '雲亀のよろい', 'armor', 2, { hp: 36, def: 9, res: 5 }, '物理に強い防具'],
  ['robe', '夜見のローブ', 'armor', 2, { hp: 30, res: 11, mag: 4 }, '敵の魔法に備える'],
  ['kite', '風渡りのお守り', 'accessory', 2, { spd: 11, crit: 5 }, '行動順と会心を強化'],
  ['star', '星環のかざり', 'accessory', 3, { hp: 23, mag: 9, crit: 7 }, '回復や魔法にも使える希少品'],
  ['nova', '天球の杖', 'weapon', 3, { mag: 24, spd: 5 }, '魔法と行動順を強化'],
  ['aegis', '暁のプレート', 'armor', 3, { hp: 50, def: 12, res: 12 }, '物理と魔法の両方を防ぐ'],
].map(([id, name, slot, rarity, stats, note]) => ({ id, name, slot, rarity, stats, note }));
export const gearById = Object.fromEntries(gear.map((item) => [item.id, item]));
