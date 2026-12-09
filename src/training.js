import { config, modes, subjects } from './data/config.js';
import { generateQuestion, questions, questionsById } from './data/questions.js';
import { grantXp, nextXp, stats, power } from './game.js';

const { training } = config;
export const localDay = (date = new Date()) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
export const localWeek = (date) => {
  const copy = new Date(date);
  copy.setDate(copy.getDate() - ((copy.getDay() + 6) % 7));
  return localDay(copy);
};
export const accuracy = (rows) =>
  rows.length ? Math.round((100 * rows.filter((row) => row.correct).length) / rows.length) : null;
export const firstAttempts = (game) => game.history.filter((row) => !row.retry);
export function difficulty(game, subject) {
  const recent = firstAttempts(game)
    .filter((row) => !subject || row.subject === subject)
    .slice(-training.recent);
  if (recent.length < 3) return 1;
  const previous = recent.at(-1).level,
    rate = accuracy(recent),
    unassisted = accuracy(recent.map((row) => ({ ...row, correct: row.correct && row.hints === 0 })));
  return rate < 55 ? Math.max(1, previous - 1) : unassisted >= 80 ? Math.min(5, previous + 1) : previous;
}
export function reviewQuestions(game) {
  const missed = new Map();
  for (const row of game.history) {
    if (!row.correct) missed.set(row.id, row);
    else if (row.hints === 0) missed.delete(row.id);
  }
  return [...missed.values()].reverse();
}
function weighted(list, random) {
  let point = random() * list.reduce((sum, entry) => sum + entry[1], 0);
  return (list.find((entry) => (point -= entry[1]) < 0) || list[0])[0];
}
export function chooseQuestion(game, mode, seen = [], random = Math.random) {
  const allowed = modes[mode]?.[1] || modes.mixed[1];
  const missed = reviewQuestions(game).filter(
    (row) => allowed.includes(row.subject) && !seen.includes(row.id),
  );
  if (mode === 'review' && missed.length) {
    const row = missed[0];
    return questionsById[row.id] || row.generated;
  }
  const first = firstAttempts(game);
  const subject = weighted(
    allowed.map((id) => {
      const rows = first.filter((row) => row.subject === id).slice(-8);
      return [id, training.weights[id] * (rows.length >= 3 && accuracy(rows) < 65 ? 1.22 : 1)];
    }),
    random,
  );
  const level = difficulty(game, subject);
  if (subject === 'calculation' && random() < 0.26) {
    const dynamic = generateQuestion(level, random);
    if (!seen.includes(dynamic.id)) return dynamic;
  }
  const recent = game.history.slice(-8).map((row) => row.id);
  const firstIds = new Set(first.map((row) => row.id)),
    weak = new Set(missed.map((row) => row.unit));
  let candidates = questions.filter(
    (q) => q.subject === subject && !seen.includes(q.id) && !recent.includes(q.id),
  );
  if (!candidates.length) candidates = questions.filter((q) => q.subject === subject && !seen.includes(q.id));
  if (!candidates.length) candidates = questions.filter((q) => q.subject === subject);
  return weighted(
    candidates.map((q) => [
      q,
      Math.pow(0.27, Math.abs(q.level - level)) * (firstIds.has(q.id) ? 1 : 3) * (weak.has(q.unit) ? 1.5 : 1),
    ]),
    random,
  );
}
export const shuffled = (choices, random = Math.random) => {
  const copy = [...choices];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};
export const normalizeNumber = (value) => String(value).normalize('NFKC').trim().replace('−', '-');
export function isCorrect(question, value) {
  if (question.options) return question.answer === value;
  const normalized = normalizeNumber(value);
  return /^-?(?:\d+(?:\.\d+)?|\.\d+)$/.test(normalized) && Number(normalized) === Number(question.answer);
}
export function recordAnswer(
  game,
  question,
  input,
  { target, hints = 0, seconds = 0, date = new Date(), immediate = false } = {},
) {
  if (!game.owned[target]) return null;
  const retry = game.history.some((row) => row.id === question.id);
  const correct = isCorrect(question, input),
    row = {
      date: date.toISOString(),
      day: localDay(date),
      week: localWeek(date),
      id: question.id,
      subject: question.subject,
      unit: question.unit,
      level: question.level,
      correct,
      retry,
      hints,
      seconds: Math.round(Math.max(0, seconds)),
    };
  if (!question.options) row.generated = question;
  const previous = game.claim[question.id];
  // A correct response must be spaced apart by credits from other questions after the first reward.
  const rewarded =
    correct && !immediate && (previous === undefined || game.credits - previous >= training.reviewRewardGap);
  const materials = [];
  let leveled = false;
  if (rewarded) {
    game.credits++;
    game.claim[question.id] = game.credits;
    game.points += training.points;
    leveled = grantXp(game.owned[target], training.xp);
    for (const reward of training.rewards) {
      if (game.credits % reward.count !== 0 || (!reward.repeat && game.milestones.includes(reward.item)))
        continue;
      game.items[reward.item] += reward.amount;
      materials.push(reward.item);
      if (!reward.repeat) game.milestones.push(reward.item);
    }
  }
  row.rewarded = rewarded;
  game.history.push(row);
  return { correct, rewarded, leveled, materials };
}
export const rewardGoals = (game) =>
  training.rewards
    .filter((r) => r.repeat || !game.milestones.includes(r.item))
    .map((r) => ({ ...r, remaining: r.count - (game.credits % r.count) }));
export const correctToday = (game) =>
  game.history.filter((row) => row.day === localDay() && row.correct && row.rewarded).length;
export function growthGoals(game, id) {
  const member = game.owned[id],
    { evolve, awaken } = config.costs;
  function toLevel(level) {
    let xp = -member.xp;
    for (let lv = member.level; lv < level; lv++) xp += nextXp(lv);
    return Math.max(0, Math.ceil(xp / training.xp));
  }
  const crystals = Object.fromEntries(rewardGoals(game).map((row) => [row.item, row.remaining]));
  const evolution = Math.max(
    toLevel(evolve.level),
    Math.ceil(Math.max(0, evolve.points - game.points) / training.points),
    game.items.evolution === 0 ? crystals.evolution : 0,
  );
  const awakening = Math.max(
    toLevel(awaken.level),
    game.items.awakening === 0 ? crystals.awakening : 0,
    member.evolved ? 0 : evolution,
  );
  return { evolution: member.evolved ? 0 : evolution, awakening: member.awakened >= 3 ? 0 : awakening };
}
export function trainingSnapshot(game, id) {
  const member = game.owned[id],
    s = stats(id, member);
  return {
    level: member.level,
    xp: member.xp,
    hp: s.hp,
    atk: s.atk,
    def: s.def,
    power: power(s),
    points: game.points,
  };
}
export function learningReport(game) {
  const first = firstAttempts(game),
    rows = game.history;
  function groups(key, source) {
    const indexed = new Map();
    for (const row of source) {
      const group = indexed.get(row[key]) || [];
      group.push(row);
      indexed.set(row[key], group);
    }
    return [...indexed].map(([name, group]) => {
      const originals = group.filter((row) => !row.retry);
      return {
        name,
        count: group.length,
        first: originals.length,
        rate: accuracy(originals),
        withoutHints: originals.filter((row) => row.correct && row.hints === 0).length,
        seconds: group.reduce((sum, row) => sum + row.seconds, 0),
      };
    });
  }
  return {
    days: groups('day', rows).sort((a, b) => b.name.localeCompare(a.name)),
    weeks: groups('week', rows).sort((a, b) => b.name.localeCompare(a.name)),
    subjects: groups('subject', rows),
    units: groups('unit', rows)
      .filter((row) => row.first)
      .sort((a, b) => a.rate - b.rate),
    missed: reviewQuestions(game),
    count: rows.length,
    first: accuracy(first),
    correct: rows.filter((row) => row.correct).length,
    unassisted: first.filter((row) => row.correct && !row.hints).length,
    seconds: rows.reduce((sum, row) => sum + row.seconds, 0),
    rewarded: game.credits,
  };
}
const csvCell = (value) => '"' + String(value ?? '').replaceAll('"', '""') + '"';
export function learningCsv(game) {
  const headers = [
    '学習日時',
    '日付',
    '週の開始日',
    '問題ID',
    '教科',
    '単元',
    '難易度',
    '初回回答',
    '再挑戦',
    'ヒント使用回数',
    '回答時間（秒）',
    '報酬対象',
  ];
  const rows = game.history.map((row) => [
    row.date,
    row.day,
    row.week,
    row.id,
    subjects[row.subject],
    row.unit,
    row.level,
    row.retry ? '' : row.correct ? '正解' : '不正解',
    row.retry ? (row.correct ? '正解' : '不正解') : '',
    row.hints,
    row.seconds,
    row.rewarded ? 'はい' : '',
  ]);
  return '\uFEFF' + [headers, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
}
