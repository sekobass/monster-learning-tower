import { config, items, attributes, roles, subjects, statLabels, modes } from './data/config.js';
import { byId, monsters } from './data/monsters.js';
import { gear, gearById, slots } from './data/gear.js';
import { floors } from './data/tower.js';
import { questionsById } from './data/questions.js';
import { messages, pickMessage } from './data/messages.js';
import * as game from './game.js';
import { enemiesFor, battleFor, battleDelay, effects, skillHelp } from './battle.js';
import * as training from './training.js';
import { loadGame, saveGame, exportSave, importSave } from './storage.js';
import { sprite, icon } from './art.js';

const app = document.querySelector('#app');
let state,
  notice = '';
try {
  state = loadGame();
} catch {
  state = game.newGame();
  notice = 'セーブを読み込めませんでした。その他からバックアップを読み込めます。';
}
const ui = {
  view: 'home',
  floor: Math.min(state.nextFloor, floors.length),
  target: Object.keys(state.owned)[0],
  member: null,
  filters: { element: '', rarity: '', role: '', sort: 'power' },
  gearSlot: '',
  gearSort: 'rarity',
  gearSelected: new Set(),
  session: null,
  battle: null,
  recruit: null,
  tutorial: 0,
  visit: 0,
};
const nav = [
  ['home', 'ホーム', 'home'],
  ['adventure', '冒険', 'tower'],
  ['teams', '編成', 'teams'],
  ['friends', '仲間', 'friends'],
  ['training', '修行', 'train'],
  ['dex', '図鑑', 'book'],
  ['more', 'その他', 'settings'],
];
const directions = { right: '→', left: '←', up: '↑', down: '↓' };
const linkNames = { ...statLabels, heal: '回復力', proc: 'スキル発動率' };
const n = (value) => Number(value).toLocaleString('ja-JP');
const signed = (value) => (value > 0 ? `+${n(value)}` : n(value));
const e = (value) =>
  String(value ?? '').replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char],
  );
const resultText = (rate) => (rate === null ? '—' : rate + '%');
const btn = (label, action, value = '', style = 'secondary', disabled = false) =>
  `<button class="btn ${style}" data-act="${action}" data-value="${e(value)}" ${disabled ? 'disabled' : ''}>${label}</button>`;
const go = (label, view, style = 'secondary') => btn(label, 'nav', view, style);
const mark = (name, label) => `<span class="with-icon">${icon(name)}${label}</span>`;
const badge = (m) => `<span class="element ${m.element}">${attributes[m.element]}</span>`;
const stars = (count) => '★'.repeat(count);
const label = (id) => byId[id].name;
const memberName = (id) => (state.owned[id]?.evolved ? byId[id].evolutionName : label(id));
const tip = (group, offset = 0) => pickMessage(group, ui.visit + offset);
const reward = (id, count) => `${items[id]} ×${n(count)}`;
const select = (key, value, options, labelText) =>
  `<select aria-label="${labelText}" data-change="${key}">${options.map(([id, label]) => `<option value="${e(id)}" ${String(id) === String(value) ? 'selected' : ''}>${e(label)}</option>`).join('')}</select>`;
const heading = (title, description = '', extra = '') =>
  `<div class="page-head"><div><h1>${title}</h1>${description ? `<p>${description}</p>` : ''}</div>${extra}</div>`;
const empty = (text) => `<p class="empty">${text}</p>`;
const floorTitle = (f) => `${f.number}階 · ${f.name}`;
const nextReward = () => training.rewardGoals(state).sort((a, b) => a.remaining - b.remaining)[0];
const toReward = (id) => training.rewardGoals(state).find((r) => r.item === id)?.remaining;
const iconForReward = {
  ore: 'train',
  evolution: 'train',
  awakening: 'train',
  gearTicket: 'sword',
  monsterTicket: 'friends',
};
function persist() {
  try {
    saveGame(state);
  } catch {
    notice = '自動セーブに失敗しました。その他からセーブを書き出してください。';
  }
}
function notify(text) {
  notice = text;
  render(true);
}
function navigate(view) {
  if (ui.battle && !ui.battle.done) {
    notify('戦闘が終わると移動できます。');
    return;
  }
  if (ui.session?.status === 'question' && view !== 'training') finishTraining(false);
  if (view === 'adventure') ui.floor = Math.min(state.nextFloor, floors.length);
  if (ui.view === 'friends') ui.friendScroll = window.scrollY;
  ui.view = view;
  ui.visit++;
  notice = '';
  render();
  window.scrollTo(0, view === 'friends' ? ui.friendScroll || 0 : 0);
  app.querySelector('main')?.focus({ preventScroll: true });
}
function scene() {
  return `<div class="hero">
   <div class="hero-copy"><p class="hero-kicker"><span></span> 天空の冒険へ</p><h1>マモノ探検隊<strong>〜天空の魔塔〜</strong></h1>
   <p class="hero-line">修行するたび、強くなる。<br>キミの知識が、仲間の力になる！</p>
   <div class="actions">${go(mark('sword', '冒険へ出発'), 'adventure', 'gold')}${go(mark('train', '修行をはじめる'), 'training', 'hero-secondary')}</div></div>
   <div class="hero-creatures"><div>${sprite('seed')}</div><div>${sprite('flame')}</div><div>${sprite('axolotl')}</div></div>
  </div>`;
}
function metric(symbol, name, value, unit, style = '') {
  return `<div class="metric ${style}"><span class="metric-icon">${icon(symbol)}</span><div><div class="metric-label">${name}</div><strong>${n(value)}</strong> <span class="metric-unit">${unit}</span></div></div>`;
}
function home() {
  const f = floors[Math.min(state.nextFloor, floors.length) - 1],
    id = state.teams[state.active].find(Boolean) || Object.keys(state.owned)[0],
    r = nextReward(),
    goals = training.growthGoals(state, id);
  return `<div class="home-top"><p>冒険の拠点</p><span class="save-dot">自動セーブ</span></div>
   ${scene()}
   <div class="metrics">
   ${metric('tower', '現在の魔塔', f.number, '階', 'violet')}${metric('sword', 'チーム総合戦力', game.teamPower(state), '', 'peach')}
   ${metric('coin', '所持ゴールド', state.gold, 'G', 'golden')}${metric('train', '修行ポイント', state.points, 'TP', 'mint')}</div>
   <div class="two-columns home-panels">
    <section class="panel expedition"><div class="panel-head"><span class="section-icon">${icon('tower')}</span><div><h2>次の冒険</h2><p>${f.zone}</p></div><span class="level-tag">${state.nextFloor > floors.length ? '全階制覇' : f.number + 'F'}</span></div>
    <h3>${f.name}</h3><div class="enemy-strip">${f.enemies.map((enemy) => `<div title="${label(enemy)}">${sprite(enemy)}</div>`).join('')}<p>${f.tactic}</p></div>
    ${go(mark('arrow', '魔塔へ向かう'), 'adventure', 'subtle')}</section>
    <section class="panel challenge"><div class="panel-head"><span class="section-icon">${icon('train')}</span><div><h2>修行の記録</h2><p>今日の正解 <strong>${training.correctToday(state)}問</strong></p></div></div>
    <div class="reward-progress"><div class="progress-title"><span>次の報酬 · ${items[r.item]}</span><b>あと ${r.remaining} 問</b></div><progress value="${r.count - r.remaining}" max="${r.count}"></progress></div>
    <div class="speech mini">${sprite(id, state.owned[id].evolved)}<div><b>${memberName(id)}</b><p>${state.owned[id].evolved ? byId[id].line : goals.evolution ? `あと${goals.evolution}問正解すると進化の修行条件を満たせるよ！` : byId[id].line}</p></div></div>
    ${go(mark('train', '修行へ'), 'training', 'subtle')}</section>
   </div>
   <p class="field-tip">${icon('target')}${tip('home')}</p>`;
}
function tutorialDialog() {
  if (state.tutorial) return '';
  const steps = [
    [
      '冒険のはじまり',
      messages.title,
      'ポルン、ヒノコロ、ルルナが仲間になりました。まずは魔塔の1階に出発してみよう。',
    ],
    [
      '仲間と戦おう',
      '前衛が敵を引きつけ、後衛が支えます。',
      '戦闘は自動。編成で隣の仲間とのリンクをつなぐと、能力が上がります。勝つと装備や仲間を獲得できます。',
    ],
    [
      '修行で仲間を育てよう',
      '1問正解するたび、選んだ仲間に修行経験値が入ります。',
      '問題がむずかしいときはヒントを使おう。獲得した報酬は、途中でやめても残ります。',
    ],
  ];
  const [title, lead, body] = steps[ui.tutorial];
  return `<div class="welcome panel" aria-label="はじめての冒険"><div class="welcome-art">${sprite(['seed', 'flame', 'axolotl'][ui.tutorial])}</div><div><span class="overline">はじめての冒険 ${ui.tutorial + 1} / 3</span><h2>${title}</h2><p class="accent-text">${lead}</p><p>${body}</p><div class="actions">${btn(ui.tutorial === 2 ? '冒険をはじめる' : '次へ', 'tutorial', '', 'gold')}${btn('閉じる', 'close-tutorial', '', 'text-btn')}</div></div></div>`;
}
function adventure() {
  const f = floors[ui.floor - 1],
    options = state.teams.map((_, i) => [i, `チーム ${i + 1}`]),
    combo = game.comboFor(state);
  return `${heading('天空の魔塔', '待ち受ける敵を見て、出撃するチームを選ぼう。')}
  <div class="tower-layout"><section class="panel floor-panel"><h2>階層を選ぶ</h2><div class="floors">${floors.map((floor) => `<button data-act="floor" data-value="${floor.number}" class="floor ${floor.number === ui.floor ? 'selected' : ''} ${floor.boss ? 'boss' : ''}" aria-pressed="${floor.number === ui.floor}"><b>${floor.number}F</b><span>${floor.name}</span><small>${floor.number < state.nextFloor ? 'クリア' : floor.number === state.nextFloor ? '挑戦先' : '未到達'}${floor.boss ? ' · ボス' : ''}</small></button>`).join('')}</div></section>
  <section class="panel floor-detail"><div class="zone-banner"><p>${f.zone}</p><h2>${floorTitle(f)}</h2><span>${f.boss ? 'ボスが待ち受ける階層' : '敵の編成を確認'}</span></div>
  <div class="floor-inside"><p class="accent-text">${f.tactic}</p><div class="enemy-grid">${enemiesFor(f)
    .map(
      (m) =>
        `<div class="enemy-preview">${sprite(m.id, m.evolved)}<strong>${badge(m)} ${m.name}</strong><small>${m.slot < 3 ? '前衛' : '後衛'} · Lv.${m.level} · ${roles[m.role]}</small></div>`,
    )
    .join('')}</div>
  <p>${tip(f.boss ? 'boss' : 'before')}</p>${f.requirement ? `<p class="requirement">入場条件 · 修行で ${f.requirement} 問正解 <strong>（${Math.min(f.requirement, state.credits)} / ${f.requirement}）</strong></p>` : ''}
  ${f.number >= state.nextFloor ? `<p>初回報酬 · ${f.recruit ? label(f.recruit) + 'の加入・' : ''}装備・素材</p>` : ''}
  <div class="toolbar"><label>出撃チーム ${select('team', state.active, options, '出撃チーム')}</label><span>戦力 <strong>${n(game.teamPower(state))}</strong></span></div>
  <p class="muted">出撃コンボ ${combo} / ${config.battle.comboLimit}${combo ? ` · 攻撃・魔法 +${Math.round(combo * (config.battle.comboAttack + (f.boss ? config.battle.bossSupport : 0)) * 100)}% · 防御 +${Math.round(combo * config.battle.comboDefense * 100)}%` : ''}</p>
  <div class="actions">${btn(mark('sword', 'オートバトル開始'), 'battle', f.number, 'gold', !game.canEnter(state, f.number) || !game.teamPower(state))}${go('編成を見直す', 'teams')}${go('修行する', 'training')}</div></div></section></div>`;
}
function linkCondition(m) {
  const { kind, value } = m.link;
  return kind === 'element' ? attributes[value] + '属性' : kind === 'role' ? roles[value] : label(value);
}
function teams() {
  const team = state.teams[state.active],
    links = game.linksFor(team);
  return `${heading('チーム編成', '前衛3枠、後衛3枠。方向と条件が合う仲間を隣に置こう。', btn('自動編成', 'auto-team', '', 'gold'))}
   <div class="tabs">${Array.from({ length: config.teamLimit }, (_, i) => (i < state.teams.length ? btn(`チーム ${i + 1}`, 'team', i, state.active === i ? 'selected' : 'secondary') : i < game.openTeams(state) ? btn(`＋ チーム ${i + 1}`, 'add-team') : `<span class="locked-tab">${i + 1}隊目 · ${config.teamUnlocks[i]}階で解放</span>`)).join('')}</div>
   <div class="two-columns team-layout"><section class="panel"><div class="panel-head"><h2>チーム ${state.active + 1}</h2><span class="level-tag">戦力 ${n(game.teamPower(state))}</span></div>
   ${[0, 1]
     .map(
       (row) =>
         `<div class="formation-label">${row ? '後衛' : '前衛'}</div><div class="formation">${team
           .slice(row * 3, row * 3 + 3)
           .map((id, j) => {
             const i = row * 3 + j,
               m = byId[id];
             return `<div class="formation-slot ${links.some((l) => l.from === i || l.to === i) ? 'linked' : ''}">
    ${id ? `<div class="formation-art">${sprite(id, state.owned[id].evolved)}${badge(m)}</div><b>${memberName(id)}</b><small>${directions[m.link.direction]} ${linkCondition(m)}</small>` : '<div class="formation-art vacant">＋</div><small>空き枠</small>'}
    ${select('slot-' + i, id || '', [['', '（空き枠）'], ...Object.keys(state.owned).map((key) => [key, memberName(key)])], `${row ? '後衛' : '前衛'} ${j + 1}`)}
    ${links
      .filter((l) => l.from === i)
      .map(
        (l) => `<span class="link-edge ${l.direction}" aria-hidden="true">${directions[l.direction]}</span>`,
      )
      .join('')}
    </div>`;
           })
           .join('')}</div>`,
     )
     .join('')}</section>
   <section class="panel"><h2>チームリンク</h2>${links.length ? links.map((l) => `<div class="link-line"><b>${label(team[l.from])} ${directions[l.direction]} ${label(team[l.to])}</b><span>${linkNames[l.stat]} 上昇</span></div>`).join('') : empty('成立したリンクはありません。仲間の矢印方向に、条件に合う仲間を置こう。')}
    <h2>出撃コンボ</h2><p>異なるチームで勝つと後続チームを支援。直前の連勝に参加していない仲間が半数以上必要です。同じチームの出撃や敗北で連鎖が途切れます。</p>
    <p class="accent-text">現在のチームで発動するコンボ · ${game.comboFor(state)} / ${config.battle.comboLimit}</p>
    <div class="actions">${go('冒険へ', 'adventure', 'gold')}${go('仲間を育てる', 'friends')}</div></section></div>`;
}
function upgradeDetail(id) {
  const m = byId[id],
    member = state.owned[id],
    before = game.stats(id, member),
    goals = training.growthGoals(state, id);
  const gearSelect = Object.entries(slots)
    .map(([slot, name]) => {
      const held = member.gear[slot],
        opts = gear.filter(
          (item) => item.slot === slot && (state.gear[item.id] || 0) > game.equippedCount(state, item.id, id),
        );
      return `<div class="gear-option"><label>${name}${select('equip-' + slot, held || '', [['', '装備なし'], ...opts.map((item) => [item.id, item.name])], name)}</label>
      <details><summary>装備の比較</summary>${[
        ['', '装備なし', {}],
        ...opts.map((item) => [item.id, item.name, item.stats]),
      ]
        .map(([gid, title, stats]) => {
          const delta = Object.keys(statLabels).flatMap((key) => {
            const d = (stats[key] || 0) - (gearById[held]?.stats[key] || 0);
            return d ? [`${statLabels[key]} ${signed(d)}`] : [];
          });
          return `<p><b>${title}</b> · ${gid === held ? '装備中' : delta.join(' / ') || '変化なし'}</p>`;
        })
        .join('')}</details></div>`;
    })
    .join('');
  return `<section class="panel member-detail"><div class="member-head">${sprite(id, member.evolved)}<div><div class="stars">${stars(m.rarity)}</div><h2>${memberName(id)} ${badge(m)}</h2><p>Lv.${member.level} · ${roles[m.role]} · 戦力 ${n(game.power(before))}</p><progress aria-label="経験値" value="${member.xp}" max="${game.nextXp(member.level)}"></progress><small>経験値 ${member.xp} / ${game.nextXp(member.level)}</small></div>
  ${btn(member.favorite ? '★ お気に入り' : '☆ お気に入り', 'favorite', id, 'text-btn')}</div>
  <div class="stats">${Object.entries(statLabels)
    .map(
      ([key, name]) => `<div><span>${name}</span><b>${n(before[key])}${key === 'crit' ? '%' : ''}</b></div>`,
    )
    .join('')}</div>
  <p><b>${member.evolved ? m.evolutionSkill : m.skill}</b> Lv.${member.skill} · ${skillHelp[m.effect]} · 覚醒 ${member.awakened}/3</p>
  <p class="speech-inline">「${m.line}」</p><p class="muted">${tip('grow')} ${member.evolved ? '' : `進化の修行条件まであと${goals.evolution}問。`} ${member.awakened < 3 ? `覚醒の修行条件まであと${goals.awakening}問。` : ''}</p>
  <div class="upgrades">${Object.entries(game.upgradeList(state, id))
    .map(([type, info]) => {
      const after = game.stats(id, game.previewUpgrade(member, type));
      const changes = Object.keys(statLabels)
        .filter((key) => after[key] !== before[key])
        .map((key) => `${statLabels[key]} ${signed(after[key] - before[key])}`);
      return `<div class="upgrade"><h3>${info.name}</h3><p>${info.detail}</p><small>${`戦力 ${n(game.power(before))} → ${n(game.power(after))}${type === 'skill' ? ' · スキル効果量が上昇' : ''}`}</small>${changes.length ? `<small>${changes.join(' / ')}</small>` : ''}${btn(info.name, 'upgrade', id + '|' + type, info.available ? 'gold' : 'secondary', !info.available)}</div>`;
    })
    .join('')}</div>
  <div class="panel-head divided"><h3>装備</h3>${btn('自動最適装備', 'auto-gear', id)}</div><div class="gear-options">${gearSelect}</div>
  <div class="actions">${btn('この仲間と修行', 'train-member', id, 'gold')}${go('装備を管理', 'inventory')}</div></section>`;
}
function friends() {
  const f = ui.filters;
  const ids = Object.keys(state.owned).filter(
    (id) =>
      (!f.element || byId[id].element === f.element) &&
      (!f.rarity || byId[id].rarity === Number(f.rarity)) &&
      (!f.role || byId[id].role === f.role),
  );
  if (f.sort !== 'acquired')
    ids.sort((a, b) =>
      f.sort === 'level'
        ? state.owned[b].level - state.owned[a].level
        : f.sort === 'favorite'
          ? Number(state.owned[b].favorite) - Number(state.owned[a].favorite)
          : game.power(game.stats(b, state.owned[b])) - game.power(game.stats(a, state.owned[a])),
    );
  let cards = '';
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i],
      m = byId[id],
      member = state.owned[id],
      available = Object.values(game.upgradeList(state, id)).some((option) => option.available);
    cards += `<button class="creature-card ${ui.member === id ? 'selected' : ''}" data-act="member" data-value="${id}" aria-expanded="${ui.member === id}">${available ? '<span class="upgrade-dot" title="強化できます">↑</span>' : ''}${sprite(id, member.evolved)}<span class="stars">${stars(m.rarity)}</span><strong>${badge(m)} ${memberName(id)}${member.favorite ? ' ★' : ''}</strong><small>Lv.${member.level} · 戦力 ${game.power(game.stats(id, member))}</small></button>`;
    if (
      ui.member &&
      i ===
        Math.min(
          ids.length - 1,
          Math.floor(ids.indexOf(ui.member) / ui.columns) * ui.columns + ui.columns - 1,
        )
    )
      cards += upgradeDetail(ui.member);
  }
  return `${heading('仲間', `探検隊に ${Object.keys(state.owned).length} 体のマモノがいます。`, go('召喚・交換', 'shop', 'gold'))}
  <div class="toolbar filters">${select('filter-element', f.element, [['', 'すべての属性'], ...Object.entries(attributes)], '属性で絞り込む')}
  ${select('filter-rarity', f.rarity, [['', 'すべてのレア度'], ...[1, 2, 3, 4, 5].map((num) => [num, stars(num)])], 'レア度で絞り込む')}
  ${select('filter-role', f.role, [['', 'すべてのタイプ'], ...Object.entries(roles)], 'タイプで絞り込む')}
  ${select(
    'filter-sort',
    f.sort,
    [
      ['power', '戦力順'],
      ['level', 'レベル順'],
      ['acquired', '獲得順'],
      ['favorite', 'お気に入り順'],
    ],
    '並べ替え',
  )}</div>
  <div class="creatures">${cards || empty('条件に合う仲間がいません。')}</div>`;
}
function dex() {
  const count = Object.keys(state.owned).length;
  return `${heading('マモノ図鑑', '出会ったマモノの特徴と、次に仲間にする方法。')}
  <section class="panel dex-progress"><strong>${count} / ${monsters.length} 体</strong><progress value="${count}" max="${monsters.length}"></progress><span>達成率 ${Math.round((count / monsters.length) * 100)}%</span></section>
  <div class="dex-grid">${monsters.map((m) => `<details class="panel dex-card"><summary>${sprite(m.id, state.owned[m.id]?.evolved)}<span><b>${m.name}</b><small>${state.owned[m.id] ? '加入済み' : '未加入'} · ${stars(m.rarity)}</small></span></summary><div class="dex-body"><p>${badge(m)} ${roles[m.role]} · 成長しやすい能力 ${statLabels[m.growth]}</p><p>${m.description}</p><p>固有スキル · ${m.skill}（${skillHelp[m.effect]}）</p><p>リンク ${directions[m.link.direction]} ${linkCondition(m)} · ${linkNames[m.link.stat]}</p><p>獲得 · ${m.rarity === 5 ? `${m.floor}階ボスの初回報酬／レアモンスター交換券` : `${m.floor}階付近で召喚・交換の候補に登場。敵として出る階層では勝利時に加入することも。`}</p><p>進化 · ${m.evolutionName}（Lv.${config.costs.evolve.level}・${config.costs.evolve.points} TP・進化の結晶）<br>進化後スキル · ${m.evolutionSkill}</p></div></details>`).join('')}</div>`;
}
function shop() {
  return `${heading('召喚・交換', '集めたかけらや修行ポイントで、新しい仲間と装備を迎えよう。', go('仲間へ', 'friends'))}
  <div class="two-columns"><section class="panel"><h2>マモノ召喚</h2><p>召喚のかけら ${state.items.shard} 個。未加入のマモノが出やすく、すでに仲間のマモノは覚醒やスキルに使える魂になります。</p>${btn(`かけら ${config.costs.summon} 個で召喚`, 'summon', '', 'gold', state.items.shard < config.costs.summon)}</section>
  <section class="panel"><h2>レア装備交換</h2><p>交換券 ${state.items.gearTicket} 枚。好きな装備を選んで1枚で交換。</p><div class="actions">${gear
    .filter((item) => item.rarity === 2)
    .map((item) => btn(item.name, 'gear-ticket', item.id, 'secondary', !state.items.gearTicket))
    .join('')}</div></section></div>
  <section class="panel"><h2>マモノを指名して交換</h2><p>${state.points} TP · レアモンスター交換券 ${state.items.monsterTicket} 枚</p><div class="shop-grid">
  ${
    monsters
      .filter((m) => !state.owned[m.id])
      .map(
        (
          m,
        ) => `<div class="shop-card">${sprite(m.id)}<div><b>${m.name}</b><small class="stars">${stars(m.rarity)}</small></div>
  ${btn(m.floor > state.nextFloor + 1 ? '探索を進めよう' : `${game.exchangeCost(m.id)} TP`, 'exchange', m.id, 'secondary', m.floor > state.nextFloor + 1 || state.points < game.exchangeCost(m.id))}
  ${state.items.monsterTicket ? btn('交換券 1枚', 'ticket', m.id) : ''}</div>`,
      )
      .join('') || empty('すべてのマモノが仲間になりました。')
  }</div></section>`;
}
function inventory() {
  const list = gear.filter((item) => state.gear[item.id] && (!ui.gearSlot || item.slot === ui.gearSlot));
  list.sort((a, b) => (ui.gearSort === 'name' ? a.name.localeCompare(b.name, 'ja') : b.rarity - a.rarity));
  return `${heading('装備の管理', '選んだ装備のうち、誰も装備していない分をまとめてゴールドに交換できます。', go('仲間へ', 'friends'))}
  <section class="panel"><div class="toolbar">${select('gear-slot', ui.gearSlot, [['', 'すべての装備'], ...Object.entries(slots)], '装備の種類')}${select(
    'gear-sort',
    ui.gearSort,
    [
      ['rarity', 'レア度順'],
      ['name', '名前順'],
    ],
    '並べ替え',
  )}${btn('選んだ装備を売る', 'salvage', '', 'gold', !ui.gearSelected.size)}</div>
  ${
    list
      .map((item) => {
        const held = state.gear[item.id],
          used = game.equippedCount(state, item.id);
        return `<label class="inventory-row"><input type="checkbox" data-change="gear-check" value="${item.id}" ${ui.gearSelected.has(item.id) ? 'checked' : ''} ${held <= used ? 'disabled' : ''}><span><b>${item.name}</b><small>${slots[item.slot]} · ${stars(item.rarity)} · ${item.note}</small></span><span>所持 ${held} · 装備中 ${used}</span></label>`;
      })
      .join('') || empty('この種類の装備はありません。')
  }</section>`;
}
function trainingView() {
  const session = ui.session;
  if (!session)
    return `${heading('修行の広間', '1問ずつ考えて、選んだ仲間に力を届けよう。')}
  <div class="two-columns training-layout"><section class="panel">
  <h2>修行する仲間</h2><div class="training-partner">${sprite(ui.target, state.owned[ui.target].evolved)}<div>${select(
    'target',
    ui.target,
    Object.keys(state.owned).map((id) => [id, memberName(id)]),
    '修行対象の仲間',
  )}<p>「${byId[ui.target].line}」</p></div></div>
  <h2>修行を選ぶ</h2><div class="modes">${Object.entries(modes)
    .map(([id, [title]]) =>
      btn(
        mark(id === 'review' ? 'target' : id === 'reading' ? 'book' : 'train', title),
        'start-training',
        id,
        id === 'mixed' ? 'gold' : 'secondary',
      ),
    )
    .join('')}</div></section>
  <section class="panel"><h2>修行の報酬</h2><p>報酬対象の正解1問につき、修行経験値 +${config.training.xp} と ${config.training.points} TP。ヒントを使っても受け取れます。</p>
  <div class="reward-list">${training
    .rewardGoals(state)
    .map(
      (r) =>
        `<div>${icon(iconForReward[r.item])}<span>${items[r.item]}<small>${r.repeat ? `${r.count}問ごと` : '1回だけの達成報酬'}</small></span><b>あと ${r.remaining} 問</b></div>`,
    )
    .join('')}</div></section></div>`;
  if (session.status === 'end') {
    const now = session.after,
      before = session.before;
    const labels = {
      xp: '経験値（現在のレベル）',
      level: 'レベル',
      atk: '攻撃力',
      def: '防御力',
      hp: '最大HP',
      power: '総合戦力',
      points: '修行ポイント',
    };
    const growth = session.growth;
    return `${heading('修行のまとめ', session.correct ? `${session.correct}問正解 · ${session.earned}問分の修行報酬を獲得` : '解いた問題の記録を保存しました。')}
    <section class="panel summary-panel"><div class="summary-hero">${sprite(session.target, state.owned[session.target].evolved)}<div><h2>${memberName(session.target)}</h2><p>${now.power > before.power ? `総合戦力が ${n(now.power - before.power)} アップした！` : tip('end')}</p></div></div>
    <div class="stats delta">${Object.entries(labels)
      .map(([key, name]) => `<div><span>${name}</span><b>${n(before[key])} → ${n(now[key])}</b></div>`)
      .join('')}</div>
    ${session.materials.length ? `<p>獲得素材 · ${session.materials.map((id) => items[id]).join('、')}</p>` : ''}
    <p>次の報酬まであと ${session.remaining} 問。進化の修行条件まで ${growth.evolution} 問、覚醒まで ${growth.awakening} 問。</p>
    <div class="actions">${btn('続けて修行を選ぶ', 'clear-session', '', 'gold')}${go('仲間を育てる', 'friends')}${go('冒険へ', 'adventure')}</div></section>`;
  }
  const q = session.question,
    feedback = session.feedback,
    hints = q.passage ? 2 : 1;
  const correctIndex = session.options?.indexOf(q.answer);
  return `${heading(modes[session.mode][0], `${memberName(session.target)}と修行中 · 正解 ${session.correct}問`, btn('修行を終える', 'finish-training', '', 'secondary'))}
  <section class="panel question"><div class="question-meta"><span>${subjects[q.subject]} · ${e(q.unit)}</span><span>難易度 ${q.level} / 5</span></div>
  ${q.passage ? `<div class="passage"><h2>${e(q.title)}</h2><p>${e(q.passage)}</p></div>` : ''}
  <h2>${e(q.text)}</h2>
  ${
    session.options
      ? `<div class="answer-list">${session.options.map((option, i) => `<button data-act="answer" data-value="${i}" class="answer ${feedback && i === correctIndex ? 'right' : ''} ${feedback && i === session.selected && i !== correctIndex ? 'wrong' : ''}" ${feedback ? 'disabled' : ''}><span>${'ABCD'[i]}</span>${e(option)}</button>`).join('')}</div>`
      : `<form id="number-answer" class="actions"><label>答え <input type="text" name="number" inputmode="decimal" maxlength="24" required ${feedback ? 'disabled' : ''} value="${e(session.selected)}"></label><button class="btn gold" ${feedback ? 'disabled' : ''}>答える</button></form>`
  }
  ${session.hints ? `<div class="hint-box"><b>ヒント ${session.hints}</b><p>${e(q.hint)}${session.hints > 1 ? `。この一文に注目しよう。<br><mark>${e(q.evidence)}</mark>` : ''}</p></div>` : ''}
  ${
    feedback
      ? `<div class="feedback ${feedback.correct ? 'success' : 'retry'}" role="status"><h3>${feedback.correct ? '正解！' : '答え合わせ'}</h3><p>${e(q.explanation)}</p><p>${feedback.rewarded ? tip('correct', session.count) + ' +' + config.training.points + ' TP' : feedback.correct ? '解き直しの正解を記録しました。' : tip('incorrect', session.count)}</p>
   ${feedback.materials.length ? `<p>報酬 · ${feedback.materials.map((id) => items[id]).join('、')}</p>` : ''}
   <div class="actions">${btn('次の問題', 'next-question', '', 'gold')}${!feedback.correct ? btn('この問題をもう一度', 'retry-question') : ''}</div></div>`
      : btn(session.hints ? '次のヒント' : 'ヒントを見る', 'hint', '', 'secondary', session.hints >= hints)
  }
  </section>`;
}
function battleView() {
  const b = ui.battle,
    f = b.floor;
  if (b.done) {
    const r = b.rewards;
    return `${heading(b.result.won ? '勝利！' : '敗北', floorTitle(f))}
    <section class="panel result-panel ${b.result.won ? 'victory' : 'defeat'}"><div class="result-banner"><span>${icon(b.result.won ? 'train' : 'sword')}</span><h2>${b.result.won ? '魔塔の戦いに勝利！' : '作戦を練り直そう'}</h2><p>${b.result.won ? tip('tips') : tip('defeat')}</p></div>
    <div class="result-loot"><div><span>経験値</span><b>+${r.xp}</b></div><div><span>ゴールド</span><b>+${r.gold} G</b></div><div><span>装備</span><b>${r.gear ? gearById[r.gear].name : '—'}</b></div><div><span>素材</span><b>${
      Object.entries(r.materials)
        .map(([id, count]) => reward(id, count))
        .join('、') || '—'
    }</b></div></div>
    ${r.joins.length ? `<div class="joined"><h3>新しい仲間が加入！</h3><div>${r.joins.map((id) => `<div class="recruit-art ${byId[id].rarity >= 4 ? 'rare' : ''}">${sprite(id)}<span class="stars">${stars(byId[id].rarity)}</span><b>${label(id)}</b></div>`).join('')}</div></div>` : ''}
    ${r.levels.length ? `<p class="accent-text">レベルアップ · ${r.levels.map((id) => memberName(id) + ' Lv.' + state.owned[id].level).join('、')}</p>` : ''}
    <table><thead><tr><th>マモノ</th><th>与ダメージ</th><th>回復量</th></tr></thead><tbody>${b.result.summary.map((row) => `<tr><td>${memberName(row.id)}</td><td>${n(row.damage)}</td><td>${n(row.healing)}</td></tr>`).join('')}</tbody></table>
    <p>${b.result.won ? '装備や新しい仲間を編成して、次の階へ進もう。' : `前衛に防御型を置き、属性相性と装備を見直そう。あと${toReward('evolution')}問正解で進化の結晶が手に入るぞ！`}</p>
    <div class="actions">${go(b.result.won ? '魔塔へ戻る' : '修行で強くなる', b.result.won ? 'adventure' : 'training', 'gold')}${go('編成を見直す', 'teams')}${go('仲間を育てる', 'friends')}${btn('同じ階に再挑戦', 'battle', f.number)}</div></section>`;
  }
  const current = b.index > 0 ? b.result.events[b.index - 1].state : b.result.initial;
  function arenaSide(units, side) {
    return `<div class="army ${side ? 'enemy' : 'ally'}"><h3>${side ? '魔塔の敵' : `チーム ${b.team + 1}`}</h3><div class="army-grid">${[
      0, 1, 2, 3, 4, 5,
    ]
      .map((slot) => {
        const u = units.find((unit) => unit.slot === slot);
        if (!u) return '<div class="battle-empty"></div>';
        const key = side + '-' + slot,
          s = current.find((unit) => unit.key === key);
        return `<div class="combatant ${s.hp ? '' : 'down'}" data-unit="${key}"><div class="combat-sprite">${sprite(u.id, u.evolved)}<span class="pop"></span></div><strong>${u.evolved ? u.evolutionName : u.name}</strong><div class="hp"><i style="width:${(100 * s.hp) / s.max}%"></i></div><small class="hp-label">${s.hp} / ${s.max}</small><span class="statuses">${s.effects.map((id) => effects[id]).join(' · ')}</span></div>`;
      })
      .join('')}</div></div>`;
  }
  return `${heading(floorTitle(f), `オートバトル · 出撃コンボ ${b.result.combo}`)}
   <div class="panel arena ${state.motion ? '' : 'no-motion'}"><div class="arena-side">${arenaSide(b.allies, 0)}<div class="vs" aria-hidden="true">VS</div>${arenaSide(b.enemies, 1)}</div><div id="battle-action" class="battle-action" aria-live="off">戦闘開始</div></div>
   <div class="toolbar battle-controls"><span>戦闘速度</span>${[1, 2, 4].map((speed) => btn(speed + '倍', 'speed', speed, state.speed === speed ? 'selected' : 'secondary')).join('')}${btn(b.paused ? '再開' : '一時停止', 'pause', '', 'gold')}</div>`;
}
function startBattle(number) {
  if (!game.canEnter(state, number) || !game.teamPower(state)) return;
  const floor = floors[number - 1],
    team = state.active,
    seed = crypto.getRandomValues(new Uint32Array(1))[0],
    result = battleFor(state, floor, seed, team);
  ui.floor = number;
  ui.view = 'battle';
  notice = '';
  ui.battle = {
    floor,
    team,
    result,
    index: 0,
    paused: false,
    done: false,
    timer: null,
    allies: game.lineup(state, team),
    enemies: enemiesFor(floor),
  };
  render();
  window.scrollTo(0, 0);
  scheduleBattle();
}
function scheduleBattle() {
  const b = ui.battle;
  clearTimeout(b.timer);
  if (!b.paused && !b.done) b.timer = setTimeout(battleStep, battleDelay(state.speed, b.result));
}
function battleStep() {
  const b = ui.battle;
  if (b.paused || b.done) return;
  const event = b.result.events[b.index++];
  if (!event) {
    b.rewards = game.rewardsForBattle(state, b.floor, b.result, b.team);
    b.done = true;
    persist();
    render();
    return;
  }
  const find = (key) => app.querySelector(`[data-unit="${key}"]`);
  for (const unit of event.state) {
    const el = find(unit.key);
    el.querySelector('.hp i').style.width = `${(unit.hp / unit.max) * 100}%`;
    el.querySelector('.hp-label').textContent = `${unit.hp} / ${unit.max}`;
    el.querySelector('.statuses').textContent = unit.effects.map((id) => effects[id]).join(' · ');
    el.classList.toggle('down', !unit.hp);
  }
  const actor = find(event.actor),
    target = find(event.target);
  const heal = event.kind === 'heal',
    pop = target.querySelector('.pop');
  app.querySelector('#battle-action').textContent = event.label + (event.critical ? ' · クリティカル！' : '');
  app.querySelector('#battle-action').className =
    'battle-action ' + event.element + (event.kind === 'ultimate' ? ' ultimate' : '');
  if (state.motion && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const duration = Math.min(390, battleDelay(state.speed, b.result) * 0.92);
    if (event.actor !== event.target && event.kind !== 'status')
      actor
        .querySelector('.sprite')
        .animate(
          [
            { transform: 'translateX(0)' },
            { transform: `translateX(${event.actor.startsWith('0') ? 18 : -18}px) scale(1.12)` },
            { transform: 'translateX(0)' },
          ],
          { duration },
        );
    target
      .querySelector('.combat-sprite')
      .animate(
        [
          { filter: 'brightness(1)' },
          { filter: `brightness(1.65) drop-shadow(0 0 12px var(--${event.element}))` },
          { filter: 'brightness(1)' },
        ],
        { duration },
      );
    pop.animate(
      [
        { opacity: 1, transform: 'translate(-50%,4px)' },
        { opacity: 1, offset: 0.55 },
        { opacity: 0, transform: 'translate(-50%,-30px)' },
      ],
      { duration, fill: 'both' },
    );
  }
  for (const other of app.querySelectorAll('.pop')) if (other !== pop) other.textContent = '';
  pop.className = 'pop ' + (heal ? 'heal' : event.critical ? 'critical' : event.element);
  pop.textContent = event.amount ? (heal ? '+' : '−') + event.amount : '';
  scheduleBattle();
}
function more() {
  return `${heading('その他', '装備、学習履歴、ゲームの設定を開けます。')}
  <div class="two-columns"><section class="panel"><h2>持ち物</h2><div class="item-list">${Object.entries(
    state.items,
  )
    .map(([id, count]) => `<div><span>${items[id]}</span><b>${count}</b></div>`)
    .join(
      '',
    )}</div><div class="actions">${go('装備の管理', 'inventory')}${go('召喚・交換', 'shop')}</div></section>
  <section class="panel"><h2>設定</h2><label class="toggle"><input type="checkbox" data-change="motion" ${state.motion ? 'checked' : ''}> 戦闘アニメーション</label>
  <p>セーブデータはこのブラウザに保存されます。別の端末に移すときはファイルを使ってください。</p>
  <div class="actions">${btn('セーブを書き出す', 'save-export')}${btn('セーブを読み込む', 'save-import')}<input type="file" id="save-file" accept=".json,application/json" hidden>${btn('データをリセット', 'reset', '', 'danger')}</div>
  <p>${go('保護者向け · 学習履歴', 'parent', 'gold')}</p></section></div>`;
}
function parent() {
  const report = training.learningReport(state);
  const table = (rows, caption, kind) =>
    `<section class="panel"><h2>${caption}</h2>${rows.length ? `<table><thead><tr><th>区分</th><th>回答数</th><th>初回正答率</th><th>学習時間</th></tr></thead><tbody>${rows.map((row) => `<tr><td>${e(kind === 'subject' ? subjects[row.name] : row.name)}</td><td>${row.count}</td><td>${resultText(row.rate)}</td><td>${time(row.seconds)}</td></tr>`).join('')}</tbody></table>` : empty('まだ記録がありません。')}</section>`;
  return `${heading('学習履歴', '初回の正答率と、修行報酬の対象になった正解数を確認できます。', btn('CSVを書き出す', 'csv', '', 'gold'))}
   <div class="metrics report-metrics">${metric('book', '学習問題数', report.count, '問', 'violet')}${metric('target', '初回正答率', report.first ?? 0, report.first === null ? '（記録なし）' : '%', 'peach')}${metric('train', '報酬対象正解', report.rewarded, '問', 'golden')}${metric('check', '初回ヒントなし正解', report.unassisted, '問', 'mint')}</div>
   <p>累計学習時間 ${time(report.seconds)} · 累計正解数 ${report.correct} 問（再挑戦を含む）</p>
   <div class="two-columns report-grid">${table(report.days, '日別の学習・正答率の推移', 'day')}${table(report.weeks, '週別の学習', 'week')}${table(report.subjects, '教科別の学習', 'subject')}${table(report.units, '単元別の正答率（低い順）', 'unit')}</div>
   <section class="panel"><h2>苦手問題</h2>${
     report.missed
       .map((row) => {
         const q = questionsById[row.id] || row.generated;
         return `<details><summary>${e(row.unit)} · ${e(q.text)}</summary>${q.passage ? `<p>${e(q.passage)}</p>` : ''}<p>${e(q.explanation)}</p></details>`;
       })
       .join('') || empty('苦手問題はまだありません。')
   }</section>`;
}
const time = (seconds) =>
  `${Math.floor(seconds / 3600) ? Math.floor(seconds / 3600) + '時間' : ''}${Math.floor((seconds % 3600) / 60)}分 ${seconds % 60}秒`;
function recruitDialog() {
  const result = ui.recruit,
    m = byId[result.id];
  return `<dialog id="recruit-dialog" class="recruit-dialog"><div class="recruit-art ${m.rarity >= 4 ? 'rare' : ''}">${sprite(result.id)}</div><div class="stars">${stars(m.rarity)}</div><h2>${m.name}</h2><p>${result.joined ? '探検隊に新しい仲間が加入！' : 'マモノの魂を 1 個獲得！'}</p><p>${m.description}</p>${btn('閉じる', 'close-recruit', '', 'gold')}</dialog>`;
}
const views = {
  home,
  adventure,
  teams,
  friends,
  training: trainingView,
  dex,
  more,
  shop,
  inventory,
  parent,
  battle: battleView,
};
function render(restoreFocus = false) {
  const focus = restoreFocus ? document.activeElement : null,
    action = focus?.dataset.act,
    value = focus?.dataset.value,
    change = focus?.dataset.change;
  ui.columns = window.innerWidth < 560 ? 2 : window.innerWidth < 880 ? 3 : 4;
  const section =
    { shop: 'friends', inventory: 'friends', parent: 'more', battle: 'adventure' }[ui.view] || ui.view;
  app.innerHTML = `<div class="shell"><aside class="sidebar"><button class="brand" data-act="nav" data-value="home"><img src="./assets/mark.svg" alt=""><span>マモノ探検隊<small>天空の魔塔</small></span></button><p class="menu-label">メニュー</p><nav aria-label="メインメニュー">${nav.map(([id, title, glyph]) => `<button data-act="nav" data-value="${id}" class="nav-item ${id === section ? 'current' : ''} ${id === 'training' ? 'nav-training' : ''}" ${id === section ? 'aria-current="page"' : ''}>${icon(glyph)}<span>${title}</span>${id === section ? '<i></i>' : ''}</button>`).join('')}</nav><div class="sidebar-bottom"><div>${icon('bag')} 図鑑 <strong>${Object.keys(state.owned).length} / ${monsters.length}</strong></div><progress value="${Object.keys(state.owned).length}" max="${monsters.length}"></progress></div></aside>
  <div class="workspace"><header class="topbar"><span class="mobile-brand"><img src="./assets/mark.svg" alt="">マモノ探検隊</span><div class="breadcrumb">${icon('home')} <span>探検隊</span> <i>/</i> ${nav.find(([id]) => id === section)?.[1] || ''}</div><div class="wallet"><span class="wallet-gold">${icon('coin')} ${n(state.gold)} <small>G</small></span><span class="wallet-tp">${icon('train')} ${n(state.points)} <small>TP</small></span></div></header>
  <main id="main" tabindex="-1">${notice ? `<div class="notice" role="status">${e(notice)} ${btn('閉じる', 'notice', '', 'text-btn')}</div>` : ''}${ui.view === 'home' ? tutorialDialog() : ''}${views[ui.view]()}</main>
  <footer>マモノ探検隊 <span>〜天空の魔塔〜</span></footer></div></div>${ui.recruit ? recruitDialog() : ''}`;
  if (ui.recruit) {
    const dialog = app.querySelector('dialog');
    dialog.showModal();
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      ui.recruit = null;
      render();
    });
  }
  if (action || change)
    [...app.querySelectorAll('button, select, input')]
      .find(
        (node) =>
          !node.disabled &&
          (action
            ? node.dataset.act === action && node.dataset.value === value
            : node.dataset.change === change),
      )
      ?.focus({ preventScroll: true });
}
function nextQuestion(retry = false) {
  const s = ui.session;
  s.question = retry ? s.question : training.chooseQuestion(state, s.mode, s.seen);
  s.options = s.question.options ? training.shuffled(s.question.options) : null;
  if (!retry) s.seen.push(s.question.id);
  Object.assign(s, { hints: 0, selected: '', feedback: null, started: performance.now(), immediate: retry });
  render();
  app.querySelector('.question h2')?.setAttribute('tabindex', '-1');
  app.querySelector('.question h2')?.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}
function answer(value, selected) {
  const s = ui.session;
  if (!s || s.status !== 'question' || s.feedback) return;
  s.selected = selected;
  s.feedback = training.recordAnswer(state, s.question, value, {
    target: s.target,
    hints: s.hints,
    seconds: (performance.now() - s.started) / 1000,
    immediate: s.immediate,
  });
  s.count++;
  s.correct += Number(s.feedback.correct);
  s.earned += Number(s.feedback.rewarded);
  s.materials.push(...s.feedback.materials);
  persist();
  render();
  app.querySelector('.feedback')?.scrollIntoView({ block: 'nearest' });
}
function finishTraining(show = true) {
  const session = ui.session;
  if (!session || session.status === 'end') return;
  session.after = training.trainingSnapshot(state, session.target);
  session.growth = training.growthGoals(state, session.target);
  session.remaining = nextReward().remaining;
  session.status = 'end';
  if (show) {
    render();
    window.scrollTo(0, 0);
  }
}
function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const node = Object.assign(document.createElement('a'), { href: url, download: name });
  node.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function newSession() {
  ui.floor = Math.min(state.nextFloor, floors.length);
  ui.target = Object.keys(state.owned)[0];
  ui.member = null;
  ui.session = null;
  ui.battle = null;
  ui.recruit = null;
  ui.tutorial = 0;
  ui.friendScroll = 0;
  ui.gearSelected.clear();
  ui.view = 'home';
  ui.visit = 0;
}
const handlers = {
  nav: navigate,
  floor: (value) => {
    ui.floor = Number(value);
    render(true);
  },
  notice: () => {
    notice = '';
    render();
  },
  tutorial: () => {
    if (ui.tutorial === 2) {
      state.tutorial = true;
      persist();
      navigate('adventure');
    } else {
      ui.tutorial++;
      render(true);
    }
  },
  'close-tutorial': () => {
    state.tutorial = true;
    persist();
    render();
  },
  team: (value) => {
    state.active = Number(value);
    persist();
    render(true);
  },
  'add-team': () => {
    if (game.addTeam(state)) {
      persist();
      render();
    }
  },
  'auto-team': () => {
    game.autoTeam(state);
    persist();
    notify('チームを自動編成しました。');
  },
  member: (id) => {
    ui.member = ui.member === id ? null : id;
    render(true);
  },
  favorite: (id) => {
    state.owned[id].favorite = !state.owned[id].favorite;
    persist();
    render(true);
  },
  upgrade: (value) => {
    const [id, type] = value.split('|');
    if (game.upgrade(state, id, type)) {
      persist();
      notify(memberName(id) + 'を強化しました。');
    }
  },
  'auto-gear': (id) => {
    game.autoGear(state, id);
    persist();
    notify('役割に合った装備を選びました。');
  },
  'train-member': (id) => {
    ui.target = id;
    ui.session = null;
    navigate('training');
  },
  summon: () => {
    const result = game.summon(state);
    if (result) {
      ui.recruit = result;
      persist();
      render();
    }
  },
  exchange: (id) => {
    if (game.exchange(state, id)) {
      ui.recruit = { id, joined: true };
      persist();
      render();
    }
  },
  ticket: (id) => {
    if (game.exchange(state, id, true)) {
      ui.recruit = { id, joined: true };
      persist();
      render();
    }
  },
  'gear-ticket': (id) => {
    if (state.items.gearTicket) {
      state.items.gearTicket--;
      game.addGear(state, id);
      persist();
      notify(gearById[id].name + 'を獲得しました。');
    }
  },
  'close-recruit': () => {
    ui.recruit = null;
    render();
  },
  salvage: () => {
    if (confirm('選んだ未装備の品を売りますか？')) {
      const count = game.salvage(state, ui.gearSelected);
      ui.gearSelected.clear();
      persist();
      notify(count + '個の装備を売りました。');
    }
  },
  'start-training': (mode) => {
    ui.session = {
      mode,
      target: ui.target,
      status: 'question',
      seen: [],
      correct: 0,
      count: 0,
      earned: 0,
      materials: [],
      before: training.trainingSnapshot(state, ui.target),
    };
    nextQuestion();
  },
  'clear-session': () => {
    ui.session = null;
    render();
    window.scrollTo(0, 0);
  },
  answer: (value) => answer(ui.session.options[Number(value)], Number(value)),
  hint: () => {
    ui.session.hints++;
    render(true);
  },
  'next-question': () => nextQuestion(),
  'retry-question': () => nextQuestion(true),
  'finish-training': () => finishTraining(),
  battle: (value) => startBattle(Number(value)),
  speed: (value) => {
    state.speed = Number(value);
    persist();
    render(true);
    scheduleBattle();
  },
  pause: () => {
    ui.battle.paused = !ui.battle.paused;
    render(true);
    scheduleBattle();
  },
  'save-export': () => download('mamono-save.json', exportSave(state), 'application/json'),
  'save-import': () => app.querySelector('#save-file').click(),
  reset: () => {
    if (confirm('冒険の進み具合と学習履歴を消して、最初から遊びますか？')) {
      state = game.newGame();
      newSession();
      persist();
      notify('データをリセットしました。');
      window.scrollTo(0, 0);
    }
  },
  csv: () => download('mamono-learning.csv', training.learningCsv(state), 'text/csv;charset=utf-8'),
};
app.addEventListener('click', (event) => {
  const button = event.target.closest('[data-act]');
  if (button && !button.disabled) handlers[button.dataset.act]?.(button.dataset.value);
});
app.addEventListener('change', async (event) => {
  const field = event.target,
    { change } = field.dataset,
    value = field.value;
  if (field.id === 'save-file' && field.files.length) {
    try {
      const imported = importSave(await field.files[0].text());
      if (confirm('現在のデータを読み込んだセーブで置き換えますか？')) {
        state = imported;
        newSession();
        persist();
        notify('セーブを読み込みました。');
        window.scrollTo(0, 0);
      } else field.value = '';
    } catch (error) {
      notify(error instanceof SyntaxError ? 'JSONファイルを読み込めませんでした。' : error.message);
    }
    return;
  }
  if (!change) return;
  if (change === 'team') return handlers.team(value);
  if (change === 'motion') {
    state.motion = field.checked;
    persist();
  } else if (change === 'target') ui.target = value;
  else if (change.startsWith('slot-')) {
    game.setSlot(state, Number(change.slice(5)), value);
    persist();
  } else if (change.startsWith('equip-')) {
    game.equip(state, ui.member, change.slice(6), value);
    persist();
  } else if (change.startsWith('filter-')) {
    ui.filters[change.slice(7)] = value;
    ui.member = null;
  } else if (change === 'gear-slot') ui.gearSlot = value;
  else if (change === 'gear-sort') ui.gearSort = value;
  else if (change === 'gear-check') {
    if (field.checked) ui.gearSelected.add(value);
    else ui.gearSelected.delete(value);
  }
  render(true);
});
app.addEventListener('submit', (event) => {
  if (event.target.id === 'number-answer') {
    event.preventDefault();
    const value = new FormData(event.target).get('number');
    answer(value, value);
  }
});
window.addEventListener('resize', () => {
  if (ui.view === 'friends' && ui.columns !== (window.innerWidth < 560 ? 2 : window.innerWidth < 880 ? 3 : 4))
    render();
});
render();
