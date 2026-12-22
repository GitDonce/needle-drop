// Timeline: each player owns a row of year cards. On your turn a song plays and you put it where it belongs in your row.
// Right: the card is yours. Wrong: the other player may put it in their own row to steal it. The first to `goal` cards wins,
// after the same number of turns. CONTRACT.md says what the shell expects of this file.
import { showTitle } from '../match.js?v=202612222256-2c4352';
import { html } from '../html.js?v=202612222256-2c4352';

/* ---------- rules: plain data in, plain data out, no browser ---------- */

export const options = [
  { key: 'goal', title: 'How many cards win?', default: 7, choices: [{ value: 5, label: '5', small: 'quick' }, { value: 7, label: '7', small: 'the full row' }] },
];
export const songs = { first: 16, low: 6, more: 8, min: 4, spread: true };

// Songs 0 and 1 are the first card of player 0 and 1, so the first song on the table is number 2.
// rows: the song numbers each player owns, oldest first. guess and steal are null, 'pass' or the years a song was put between.
export function newGame({ names, tracks, options }) {
  return { names, tracks, round: 2, phase: 'listen', goal: options?.goal ?? 7, rows: [[0], [1]], turn: 0, turns: [0, 0],
    heard: false, guess: null, steal: null, owner: null, skipped: false, done: [] };
}

const yearOf = (S, i) => S.tracks[i].year;
const sortRow = (S, row) => row.sort((a, b) => yearOf(S, a) - yearOf(S, b));
// The years on both sides of a gap; null where the row ends.
export const around = (S, p, gap) => ({ lo: gap > 0 ? yearOf(S, S.rows[p][gap - 1]) : null, hi: gap < S.rows[p].length ? yearOf(S, S.rows[p][gap]) : null });
const fits = (g, year) => !!g && g !== 'pass' && (g.lo === null || g.lo <= year) && (g.hi === null || year <= g.hi);   // the same year is right on either side
const maySteal = S => S.rows[1 - S.turn].length < S.goal;        // whoever has a full row needs no more

// Decides who gets the song on the table, from what both said and the year as it is known now.
// Also used again when the year is corrected: the card then moves.
function settle(S) {
  const i = S.round, year = yearOf(S, i), other = 1 - S.turn;
  for (const row of S.rows) { const at = row.indexOf(i); if (at >= 0) row.splice(at, 1); }
  S.owner = null;
  if (fits(S.guess, year)) S.owner = S.turn;
  else if (S.steal === null && S.phase !== 'reveal' && maySteal(S)) { S.phase = 'steal'; return true; }
  else if (fits(S.steal, year)) S.owner = other;
  if (S.owner !== null) { S.rows[S.owner].push(i); sortRow(S, S.rows[S.owner]); }
  S.phase = 'reveal';
  return true;
}

// What leaving the reveal leads to: { over, win } with win 0, 1 or -1 for a tie.
export function outlook(S) {
  const turns = S.turns.map((n, p) => n + (p === S.turn && !S.skipped ? 1 : 0)), cards = S.rows.map(r => r.length);
  const owed = turns[0] === turns[1] ? -1 : turns[0] < turns[1] ? 0 : 1;      // who has had one turn less
  const full = Math.max(...cards) >= S.goal && (owed < 0 || cards[owed] >= S.goal);
  return { over: full || S.round + 1 >= S.tracks.length, win: cards[0] === cards[1] ? -1 : cards[0] > cards[1] ? 0 : 1 };
}

export function apply(S, p, a) {
  if (a.round !== undefined && a.round !== S.round) return false;        // meant for the song before
  const gapOk = q => Number.isInteger(a.gap) && a.gap >= 0 && a.gap <= S.rows[q].length;
  switch (a.type) {
    case 'heard': if (S.phase !== 'listen' || S.heard) return false; S.heard = true; return true;
    case 'place':
      if (S.phase !== 'listen' || !S.heard || p !== S.turn || !gapOk(p)) return false;
      S.guess = around(S, p, a.gap); S.phase = 'check';                 // judged once the year is certain
      return true;
    case 'judge': return S.phase === 'check' && settle(S);
    case 'pass':
      if (S.phase !== 'listen' || !S.heard || p !== S.turn) return false;
      S.guess = 'pass';
      return settle(S);
    case 'steal':
      if (S.phase !== 'steal' || p !== 1 - S.turn || !gapOk(p)) return false;
      S.steal = around(S, p, a.gap);
      return settle(S);
    case 'nosteal':
      if (S.phase !== 'steal' || p !== 1 - S.turn) return false;
      S.steal = 'pass';
      return settle(S);
    case 'skip':                                                         // the song will not play: nobody loses a turn
      if (S.phase !== 'listen') return false;
      S.skipped = true; S.owner = null; S.phase = 'reveal';
      return true;
    case 'next': {
      if (S.phase !== 'reveal') return false;
      const { over } = outlook(S), other = 1 - S.turn;
      S.done.push({ index: S.round, turn: S.turn, owner: S.owner,
        how: S.skipped ? 'skipped' : S.owner === S.turn ? 'placed' : S.owner === other ? 'stolen' : S.guess === 'pass' && S.steal !== null ? 'passed' : 'missed' });
      if (!S.skipped) S.turns[S.turn]++;
      if (over) { S.phase = 'over'; return true; }
      Object.assign(S, { round: S.round + 1, phase: 'listen', turn: S.skipped ? S.turn : other, heard: false, guess: null, steal: null, owner: null, skipped: false });
      return true;
    }
  }
  return false;
}

// A better year arrived, or the players corrected it. The song on the table is judged again and its card moves;
// an older card keeps its owner and only finds its new place in the row.
// While nobody may know the song, a Skip button is on the table.
export const stuck = S => S.phase === 'listen';

export function setYear(S, index, year, byHand) {
  const t = S.tracks[index];
  if (!t || !Number.isInteger(year) || t.year === year) return false;
  t.year = year;
  if (index === S.round && !S.skipped && (S.phase === 'steal' || S.phase === 'reveal')) settle(S);
  else for (const row of S.rows) sortRow(S, row);
  return true;
}

/* ---------- screens ---------- */

const actor = S => S.phase === 'steal' ? 1 - S.turn : S.turn;            // who the phone is turned to
const sceneKey = S => `${S.round}|${S.phase === 'check' ? 'listen' : S.phase}`;
const picked = ctx => { const S = ctx.state, l = ctx.local; return l.at === sceneKey(S) && Number.isInteger(l.gap) && l.gap <= S.rows[actor(S)].length ? l.gap : null; };
const where = ({ lo, hi }) => lo === null && hi === null ? 'Anywhere' : lo === null ? `Before ${hi}` : hi === null ? `After ${lo}` : lo === hi ? `Next to ${lo}` : `Between ${lo} and ${hi}`;

// A year card: the century small, the two digits that matter big.
const card = (year, cls = '', key = '') => html`<span class="timeline-card ${cls}" ${key && html`data-key="${key}"`}><small>${Math.floor(year / 100)}</small><b>${String(year % 100).padStart(2, '0')}</b></span>`;
const chips = (S, p, fresh = -1) => html`<span class="timeline-chips">${S.rows[p].map(i => html`<i class="${i === fresh ? 'timeline-fresh' : ''}">${yearOf(S, i)}</i>`)}</span>`;

// The row of cards. With `pick` it has a gap to tap before, between and after the cards, and the song's card hovers over the chosen one.
function board(S, p, { pick = false, gap = null, live = false, fresh = -1 } = {}) {
  const row = S.rows[p], n = row.length;
  const side = k => gap === null ? '' : k < gap ? 'timeline-left' : 'timeline-right';
  return html`<div class="timeline-board ${pick ? 'timeline-pick' : ''} ${gap !== null ? 'timeline-chosen' : ''}" style="--n:${n}${gap !== null ? html`;--g:${gap}` : ''}" data-key="board">
    ${pick && html`<span class="timeline-new ${live ? 'timeline-live' : ''}" data-key="new" aria-hidden="true"><b>?</b></span><i class="timeline-needle" data-key="needle" aria-hidden="true"></i>`}
    <div class="timeline-row" data-key="row">
      ${row.map((i, k) => html`<span class="timeline-slot ${side(k)}" style="--i:${k}" data-key="c${i}">${card(yearOf(S, i), i === fresh ? 'timeline-fresh' : '')}</span>`)}
      ${pick && Array.from({ length: n + 1 }, (_, g) => html`<button class="timeline-gap ${g === gap ? 'timeline-on' : ''}" style="--i:${g}" data-key="g${g}" data-m="gap" data-gap="${g}" data-now
        aria-pressed="${g === gap ? 'true' : 'false'}" aria-label="${where(around(S, p, g))}" ${!live && html`disabled`}><i></i></button>`)}
    </div>
    <div class="timeline-axis" aria-hidden="true"><i></i><span>older</span><span>newer</span></div>
  </div>`;
}

function turnScreen(ctx) {
  const { parts, state: S, names } = ctx, p = actor(S), o = 1 - p, steal = S.phase === 'steal', checking = S.phase === 'check';
  const live = steal || (S.phase === 'listen' && S.heard), gap = picked(ctx), s = ctx.sound();
  const say = checking ? ['Checking the year', 'One moment']
    : gap !== null ? [where(around(S, p, gap)), steal ? 'Steal it there?' : 'Sure? Tap another gap to change']
    : steal ? [`Steal it, ${names[p]}?`, `${names[o]} ${S.guess === 'pass' ? 'passed' : 'missed'}. Tap where it goes in your row`]
    : S.heard ? ['Where does it go?', S.rows[p].length === S.goal - 1 ? 'One more card fills your row' : 'Tap a gap in your row']
    : [`${names[p]}, your song`, s.starting ? 'Dropping the needle' : s.warming ? 'Getting Spotify ready' : 'Tap the record to play'];
  return html`<main class="table timeline timeline-table p${p}" data-key="turn">${parts.upright}
    <div class="timeline-seat ${p === 1 ? 'far' : ''} ${live || checking ? 'timeline-open' : ''}" data-key="seat${S.round}${S.phase === 'steal' ? 's' : ''}">
      <div class="timeline-rival p${o}" aria-label="${names[o]}'s row"><div class="timeline-turned"><span class="nick">${names[o]}</span>${chips(S, o)}<b>${S.rows[o].length}<small>of ${S.goal}</small></b></div></div>
      <div class="timeline-deck">${parts.menu}
        ${parts.record({ small: S.heard || steal ? 'Again' : 'Play', inviting: !S.heard && !steal, label: s.playing ? 'Stop the song' : 'Play the song' })}
        <span class="count" aria-label="${names[p]} has ${S.rows[p].length} of ${S.goal} cards">${S.rows[p].length}<small>of ${S.goal}</small></span></div>
      <div class="timeline-say" data-key="say" aria-live="polite"><h1 class="${say[0].length > 20 ? 'long' : ''}">${say[0]}</h1><p>${say[1]}</p></div>
      ${board(S, p, { pick: true, gap, live: live && !checking })}
      <footer class="timeline-foot">
        <button class="btn timeline-no" data-m="${steal ? 'nosteal' : 'pass'}" ${(!live || checking) && html`disabled`}>${steal ? 'No thanks' : 'Pass'}</button>
        <button class="btn big timeline-lock" data-m="lock" ${(gap === null || checking) && html`disabled`}>${steal ? 'Steal it' : 'Lock it in'}</button>
      </footer>
      ${parts.trouble({ again: 'retry', skip: steal || S.heard ? '' : 'skip' })}
    </div></main>`;
}

function revealScreen(ctx) {
  const { parts, state: S, names } = ctx, t = S.tracks[S.round], other = 1 - S.turn, face = S.steal !== null ? other : S.turn;
  const { over } = outlook(S), nextUp = S.skipped ? S.turn : other;
  const verdict = S.skipped ? 'Skipped. Nobody gets it' : S.owner === S.turn ? `${names[S.turn]} keeps it` : S.owner === other ? `${names[other]} steals it`
    : S.guess === 'pass' ? 'Nobody wanted it' : 'Nobody gets it';
  return html`<main class="table timeline timeline-reveal" data-key="reveal${S.round}">${parts.upright}
    <div class="timeline-seat ${face === 1 ? 'far' : ''}">
      <div class="sleeve-wrap">${parts.menu}${parts.sleeve(t)}</div>
      <div class="sheet">${parts.answer(t)}
        <div class="timeline-got ${S.owner === null ? 'timeline-none' : `p${S.owner}`}" data-key="got${S.owner}">
          <p class="timeline-verdict">${verdict}</p>
          ${S.owner !== null ? board(S, S.owner, { fresh: S.round }) : [[S.turn, S.guess], [other, S.steal]].map(([p, g]) => g && g !== 'pass' && html`<p class="timeline-lost"><b>${names[p]}</b> said ${where(g).toLowerCase()}</p>`)}
        </div>
        <div class="row tools">${parts.fixYear(S.round)}<span class="timeline-score" aria-label="Cards">${[0, 1].map(p => html`<i class="p${p}">${S.rows[p].length}</i>`)}<small>of ${S.goal}</small></span></div></div>
      <footer class="bar"><button class="btn big" data-m="next">${over ? 'See who won' : `Next: ${names[nextUp]}'s song`}</button></footer>
    </div></main>`;
}

function overScreen(ctx) {
  const { parts, state: S, names } = ctx, { win } = outlook({ ...S, skipped: true });
  const note = d => d.how === 'placed' ? `${names[d.turn]} placed it` : d.how === 'stolen' ? `${names[d.owner]} stole it` : d.how === 'skipped' ? 'skipped' : d.how === 'passed' ? 'nobody wanted it' : 'nobody got it';
  const line = (i, note, owner) => ({ title: showTitle(S.tracks[i].title), artist: S.tracks[i].artists.join(', '), year: S.tracks[i].year, note, marks: [0, 1].map(p => p === owner ? 1 : 0) });
  return parts.over({ win, scores: S.rows.map(r => r.length), heading: 'The songs',
    songs: [line(0, 'first card', 0), line(1, 'first card', 1), ...S.done.map(d => line(d.index, note(d), d.owner))],
    extra: html`<div class="timeline-final">${[0, 1].map(p => html`<div class="timeline-strip p${p}"><span class="nick">${names[p]}</span>${chips(S, p)}</div>`)}</div>` });
}

export function screen(ctx) {
  const S = ctx.state;
  return S.phase === 'over' ? overScreen(ctx) : S.phase === 'reveal' ? revealScreen(ctx) : turnScreen(ctx);
}

/* ---------- taps ---------- */

// The big moment after a card was judged. Runs once, from the tap that caused it.
function cheer(ctx, p, stolen) {
  const S = ctx.state, far = p === 1, year = String(S.tracks[S.round].year);
  if (S.phase === 'reveal' && S.owner === p) {
    ctx.sfx('hit'); ctx.haptic(60);
    ctx.flash(p, 'hit', stolen ? 'Stolen' : 'Yes', year, { far });
    ctx.say(`Right, ${year}. ${ctx.names[p]} gets the card.`);
  } else {
    const o = 1 - p, small = S.phase === 'steal' ? `${ctx.names[o]} can steal it` : stolen ? 'Nobody gets it' : 'Not there';
    ctx.sfx('miss'); ctx.haptic(25);
    ctx.flash(p, 'miss', 'No', small, { far, ms: 1100 });
    ctx.say(`Wrong. ${small}.`);
  }
}
async function judge(ctx, p) {
  const round = ctx.state.round;
  await ctx.yearReady(round);
  if (ctx.alive && ctx.act(p, { type: 'judge', round })) cheer(ctx, p, false);
}

let startedAt = 0;      // when the song last began to sound

export const actions = {
  // The record: plays the song from its start, or stops it.
  play(ctx) {
    const S = ctx.state, round = S.round, s = ctx.sound();
    if (S.phase !== 'listen' && S.phase !== 'steal') return;
    // The second tap of a double tap must not stop the song that the first one started.
    if (s.playing && s.index === round) { if (Date.now() - startedAt < 700) return; ctx.stop(); ctx.update(); return; }
    ctx.playOn(round, { onstart: () => { startedAt = Date.now(); ctx.act(S.turn, { type: 'heard', round }); } });
  },
  retry(ctx) { if (!ctx.sound().playing) actions.play(ctx); },
  gap(ctx, el) {
    const S = ctx.state, g = Number(el.dataset.gap);
    if (!(S.phase === 'steal' || (S.phase === 'listen' && S.heard)) || picked(ctx) === g) return;
    Object.assign(ctx.local, { at: sceneKey(S), gap: g });
    ctx.sfx('tick'); ctx.haptic(8); ctx.update();
  },
  lock(ctx) {
    const S = ctx.state, p = actor(S), gap = picked(ctx), stolen = S.phase === 'steal';
    if (gap === null) return;                                             // the song goes on: the other player may have to steal
    if (!ctx.act(p, { type: stolen ? 'steal' : 'place', gap })) return ctx.update();
    ctx.sfx('lock');
    if (stolen) cheer(ctx, p, true); else judge(ctx, p);
  },
  pass(ctx) {
    const S = ctx.state, p = S.turn;
    if (S.phase !== 'listen' || !S.heard) return;
    if (!ctx.act(p, { type: 'pass' })) return ctx.update();
    if (S.phase === 'steal') ctx.flash(p, 'pass', 'Pass', `${ctx.names[1 - p]} can take it`, { far: p === 1, ms: 950 });
  },
  nosteal(ctx) {
    const S = ctx.state, p = 1 - S.turn, both = S.guess === 'pass';
    if (S.phase !== 'steal') return;
    if (!ctx.act(p, { type: 'nosteal' })) return ctx.update();
    if (both) ctx.flash(p, 'pass', 'Skipped', 'Nobody gets it', { far: p === 1, ms: 950 });
  },
  skip(ctx) { ctx.stop(); if (ctx.act(0, { type: 'skip' })) ctx.toast('Song skipped'); },
  // The tap that ends the reveal also starts the next song: sound may only start from a tap.
  next(ctx) {
    ctx.stop();
    if (!ctx.act(0, { type: 'next' })) return;
    if (ctx.state.phase !== 'over') { ctx.sfx('place'); actions.play(ctx); }      // the shell cheers at the end
  },
};

export function enter(ctx) {
  const S = ctx.state;
  if (S.phase === 'check') judge(ctx, S.turn);                            // a reload between the tap and the verdict
  // The first cards are on the table from the start, so their years come first.
  else if (S.round === 2 && S.phase === 'listen' && !ctx.yearKnown(0)) ctx.yearReady(0, 4000).then(() => { if (ctx.alive && !ctx.yearKnown(1) && ctx.state.phase === 'listen') ctx.yearReady(1, 4000); });
}
