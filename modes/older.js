// Older or newer. A year card lies on the table and a song plays. Both players secretly say whether the song is
// older or newer than the card, each on their own half, and both answers are turned over at the same moment.
// Wrong costs one of three lives, right scores 1 point, then 2, 3... while the run lasts. The song's year is the next card.
// Whoever loses the last life loses the game. If both go out on the same song, or the songs run out, the most points win.
// A pass only asks to skip the song: it is skipped when both pass, and an answer of the other player turns the pass down.
import { showTitle } from '../match.js?v=202612222256-2c4352';

/* ---------- rules: plain data in, plain data out, no browser ---------- */

export const LIVES = 3, TOP = 5;                  // lives each; a right answer is never worth more than TOP
export const songs = { first: 12, low: 6, more: 8, min: 3, spread: true };

const median = years => { const s = [...years].sort((a, b) => a - b); return s[Math.floor((s.length - 1) / 2)]; };

// The first card is no song, only a year: the middle of the years to come, so the first question is an open one.
export function newGame({ names, tracks, options, now }) {
  const years = tracks.map(t => t.year).filter(Number.isInteger);
  let card = years.length ? median(years) : (now ?? 2000) - 30;
  if (card === tracks[0]?.year) card -= 1;        // no free point with the very first song
  const lives = Number.isInteger(options?.lives) && options.lives > 0 ? options.lives : LIVES;
  return { names, tracks, round: 0, phase: 'listen', card, full: lives, lives: [lives, lives], streak: [0, 0], scores: [0, 0],
    heard: false, picks: [null, null], passed: [false, false], result: null, log: [], win: null, why: '' };
}

export const relation = (year, card) => year < card ? 'older' : year > card ? 'newer' : 'same';
export const worth = streak => Math.min(streak + 1, TOP);     // what the next right answer scores

// Judges the song on the table from the picks and from how things stood before it. Used again when its year is corrected.
function judge(S) {
  const t = S.tracks[S.round], r = S.result, rel = relation(t.year, S.card);
  r.rel = rel; r.year = t.year;
  for (const p of [0, 1]) {
    const right = rel === 'same' || r.picks[p] === rel;
    r.right[p] = right;
    r.gain[p] = right ? worth(r.before.streak[p]) : 0;
    S.streak[p] = right ? r.before.streak[p] + 1 : 0;
    S.scores[p] = r.before.scores[p] + r.gain[p];
    S.lives[p] = r.before.lives[p] - (right ? 0 : 1);
  }
  S.log[S.round] = { title: showTitle(t.title), artist: t.artists.join(', '), year: t.year,
    note: rel === 'same' ? `same year as the card` : `${rel} than ${S.card}`, marks: r.gain.map(g => g ? `+${g}` : '0') };
}

function skip(S) {
  const t = S.tracks[S.round];
  S.result = { skipped: true };
  S.log[S.round] = { title: showTitle(t.title), artist: t.artists.join(', '), year: t.year, note: 'skipped', marks: ['', ''] };
  S.phase = 'reveal';
  return true;
}

export const ends = S => S.phase === 'reveal' && (S.lives.some(l => l <= 0) || S.round + 1 >= S.tracks.length);

// Who is still to answer after the other one passed: that player gets a few seconds (the shell counts them).
export const waiting = S => S.phase === 'listen' && S.passed[0] !== S.passed[1] ? S.passed.indexOf(false) : -1;

export function apply(S, p, a) {
  if (a.round !== undefined && a.round !== S.round) return false;        // a late callback that was meant for the song before
  if (p !== 0 && p !== 1) return false;
  const listening = S.phase === 'listen';
  switch (a.type) {
    case 'heard': if (!listening || S.heard) return false; S.heard = true; return true;
    case 'pick':
      if (!listening || !S.heard || S.picks[p] || !['older', 'newer'].includes(a.choice)) return false;
      S.picks[p] = a.choice; S.passed[p] = false;
      S.passed[1 - p] = false;                                         // an answer turns the other's wish to skip down: the song is played
      if (S.picks[0] && S.picks[1]) S.phase = 'checking';              // both are in: the year is made sure of, then judged
      return true;
    case 'change': if (!listening || !S.picks[p]) return false; S.picks[p] = null; return true;
    case 'pass':
      if (!listening || !S.heard) return false;
      if (S.picks[1 - p] && !S.passed[1 - p]) return false;             // the other has answered: no skipping any more, answer too
      S.passed[p] = !S.passed[p];
      if (S.passed[p]) S.picks[p] = null;
      return S.passed[0] && S.passed[1] ? skip(S) : true;
    case 'skip': return listening && skip(S);                           // the song will not play
    case 'judge':
      if (S.phase !== 'checking') return false;
      S.result = { picks: [...S.picks], right: [false, false], gain: [0, 0], fixed: false,
        before: { lives: [...S.lives], streak: [...S.streak], scores: [...S.scores] } };
      judge(S);
      S.phase = 'reveal';
      return true;
    case 'next': {
      if (S.phase !== 'reveal') return false;
      if (ends(S)) {
        const [a0, a1] = S.scores, [l0, l1] = S.lives, out = [0, 1].filter(q => S.lives[q] <= 0);
        S.why = out.length ? 'lives' : 'songs';
        // Out of lives alone: the other wins, whatever the points. Otherwise the points decide, and after them the lives.
        S.win = out.length === 1 ? 1 - out[0] : a0 !== a1 ? (a0 > a1 ? 0 : 1) : l0 !== l1 ? (l0 > l1 ? 0 : 1) : -1;
        S.phase = 'over';
        return true;
      }
      if (!S.result.skipped) S.card = S.tracks[S.round].year;           // a skipped song leaves the card where it is
      Object.assign(S, { round: S.round + 1, phase: 'listen', heard: false, picks: [null, null], passed: [false, false], result: null });
      return true;
    }
  }
  return false;
}

// A better year arrived, or the players corrected it at the reveal. The song on the table is judged again:
// lives, runs and points move. A card that already lies on the table stays as it is, it is only a number to beat.
// While nobody may know the song, a Skip button is on the table.
export const stuck = S => S.phase === 'listen';

export function setYear(S, index, year) {
  const t = S.tracks[index];
  if (!t || !Number.isInteger(year) || t.year === year) return false;
  t.year = year;
  if (S.log[index]) S.log[index].year = year;
  if (index === S.round && S.phase === 'reveal' && !S.result.skipped) { judge(S); S.result.fixed = true; }
  return true;
}

/* ---------- screens ---------- */

const arrow = dir => `<svg class="older-arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="${dir === 'older' ? 'M16 3 6 12l10 9z' : 'm8 3 10 9-10 9z'}" fill="currentColor"/></svg>`;
const word = { older: 'Older', newer: 'Newer' };

export function screen(ctx) {
  const { html, parts, state: S, names } = ctx;
  const raw = s => html([s]);                                             // fixed markup of our own, never song data
  if (S.phase === 'over') {
    const out = [0, 1].filter(p => S.lives[p] <= 0), even = S.scores[0] === S.scores[1];
    const why = S.why === 'songs' ? 'No songs left.' : out.length === 2 ? 'Both out of lives on the same song.' : `${names[out[0]]} ran out of lives.`;
    const how = out.length === 1 && S.why !== 'songs' ? `${names[S.win]} is still standing.`
      : S.win < 0 ? (out.length === 2 ? 'Same points too.' : 'Same points, same lives.') : even ? `Same points, but ${names[S.win]} has more lives left.` : `${names[S.win]} has the most points.`;
    return parts.over({ win: S.win, scores: S.scores, songs: S.log.filter(Boolean),
      extra: html`<p class="older-why">${why} ${how}</p>
        <div class="older-ends">${[0, 1].map(p => html`<span class="p${p}">${names[p]}${lives(html, S.lives[p], S.full, -1)}</span>`)}</div>` });
  }

  const t = S.tracks[S.round], r = S.phase === 'reveal' ? S.result : null, judged = r && !r.skipped;
  const quick = r && (r.skipped || r.fixed) ? 'older-quick' : '';
  // The year card, printed both ways up like a playing card so that both players can read it.
  const card = (year, kind = '', tag = '') => html`<div class="older-card ${kind}" data-key="card${kind}"><b class="far">${year}</b><i>${tag && html`<em class="far">${tag}</em><em>${tag}</em>`}</i><b>${year}</b></div>`;

  const who = p => {
    // At the reveal the numbers change only when the stamp lands: nothing gives the result away early.
    const was = judged ? r.before : S, lost = judged && !r.right[p];
    const score = judged && r.gain[p] ? html`<span class="older-roll ${quick}" data-key="roll${p}${S.scores[p]}"><span>${was.scores[p]}</span><span>${S.scores[p]}</span></span>` : S.scores[p];
    const run = !r && S.streak[p] >= 2 && html`<i class="older-run">${S.streak[p]} in a row</i>`;
    return parts.who(p, score, html`${run}${lives(html, was.lives[p], S.full, lost ? was.lives[p] - 1 : -1, quick)}`);
  };

  const half = p => {
    const o = 1 - p;
    let mid;
    if (S.phase === 'checking') mid = html`<div class="locked" data-key="locked${p}"><b>Locked</b><small>Checking the year</small></div>`;
    else if (r) {
      const song = html`<div class="older-song ${quick}"><span class="older-cover">${parts.cover(t) ? html`<img src="${parts.cover(t)}" alt="">` : parts.disc({})}</span>
        <span class="older-name"><b>${showTitle(t.title)}</b><small>${t.artists.join(', ')}${r.skipped ? `, ${t.year}` : ''}</small></span></div>`;
      const go = html`<div class="older-go ${quick}">${p === 0 && parts.fixYear(S.round)}
        <button class="btn big" data-m="next">${ends(S) ? 'See who won' : 'Next song'}</button></div>`;
      mid = r.skipped ? html`<div class="older-stamp skip older-quick" data-key="stamp${p}"><b>Skipped</b><span>Nothing lost</span></div>${song}${go}`
        : html`<div class="older-said" data-key="said${p}">${raw(arrow(r.picks[p]))}<span>${names[p]} said <b>${r.picks[p]}</b></span></div>
          <div class="older-stamp ${r.right[p] ? 'right' : 'wrong'} ${quick}" data-key="stamp${p}${r.right[p]}">
            <b>${r.right[p] ? 'Right' : 'Wrong'}</b>
            <span>${r.right[p] ? `+${r.gain[p]}${S.streak[p] >= 2 ? `, ${S.streak[p]} in a row` : ''}` : S.lives[p] <= 0 ? 'Out of lives' : S.lives[p] === 1 ? 'Last life' : `${S.lives[p]} lives left`}</span></div>
          ${song}${go}`;
    }
    else if (!S.heard) mid = html`<b class="ready">Get ready</b><small>${ctx.sound().playing || ctx.sound().starting ? 'Here it comes' : 'Tap the record to play'}</small>`;
    else if (S.picks[p]) mid = html`<div class="locked" data-key="locked${p}"><b>Locked</b><small>Waiting for ${names[o]}</small></div>
      <div class="row older-small"><button class="btn small ghost" data-m="change" data-p="${p}" data-now>Change</button></div>`;
    else if (S.passed[p]) mid = html`<b class="ready">Passed</b><small>Skips in ${ctx.hurry}</small>
      <div class="row older-small"><button class="btn small ghost" data-m="pass" data-p="${p}" data-now>Undo</button></div>`;
    else mid = html`<p class="older-ask">${S.picks[o] ? `${names[o]} is locked. Your turn` : S.passed[o] ? html`${names[o]} passed. ${ctx.hurry} seconds left` : S.round === 0 ? 'Pick in secret, hide your thumb' : `Worth ${worth(S.streak[p])} ${worth(S.streak[p]) === 1 ? 'point' : 'points'}`}</p>
      <div class="older-picks">${['older', 'newer'].map(c => html`<button class="older-pick ${c}" data-m="pick" data-choice="${c}" data-p="${p}" data-now>
        ${raw(arrow(c))}<b>${word[c]}</b><small>than ${S.card}</small></button>`)}</div>
      ${!S.picks[o] && html`<div class="row older-small"><button class="btn small ghost" data-m="pass" data-p="${p}" data-now>${S.passed[o] ? 'Pass too' : 'Pass'}</button></div>`}`;
    return html`<section class="half p${p} older-half ${r ? 'shown' : ''} ${judged ? `${r.right[p] ? 'right' : 'wrong'} ${quick}` : ''}" data-key="half${p}" aria-label="${names[p]}"><div class="mid">${mid}</div>${who(p)}</section>`;
  };

  return html`<main class="table older ${S.phase}">${parts.upright}${half(1)}${half(0)}
    <div class="deck older-deck">${parts.menu}
      <div class="older-pair">${card(S.card)}
        ${judged ? html`<div class="older-flip ${quick}" data-key="flip${S.round}">${card(t.year, 'new', r.rel)}</div>`
          : r ? html`<div class="older-disc">${parts.disc({})}</div>` : parts.record({ small: S.heard ? 'Again' : 'Play', inviting: !S.heard })}</div>
      <span class="count">${S.round + 1}</span></div>
    ${!r && parts.trouble({ again: 'play', skip: 'skip' })}</main>`;
}

// The lives as little records. `going` is the one that is lost at this reveal: it breaks when the stamp lands.
function lives(html, have, full, going = -1, quick = '') {
  return html`<span class="older-lives" role="img" aria-label="${going >= 0 ? have - 1 : have} of ${full} lives">${Array.from({ length: full }, (_, i) =>
    html`<i class="${i === going ? `going ${quick}` : i < have ? 'has' : ''}"></i>`)}</span>`;
}

/* ---------- taps ---------- */

// Both answers are in and the year is settled: turn them over. The sounds follow the pictures (see older.css for the timing).
function reveal(ctx) {
  const S = ctx.state, r = S.result;
  if (S.phase !== 'reveal' || !r || r.skipped) return;
  const slow = !ctx.calm(), at = (ms, fn) => slow ? ctx.after(ms, fn) : fn();
  ctx.sfx('tick'); ctx.haptic(15);
  at(850, () => ctx.sfx('reveal'));
  at(1500, () => {
    const any = r.right[0] || r.right[1];
    ctx.sfx(any ? 'hit' : 'miss'); ctx.haptic(any ? 60 : [30, 40, 30]);
    for (const p of [0, 1]) if (r.right[p] && S.streak[p] >= 2) ctx.confetti(`.older-half.p${p} .older-stamp`, ctx.tints[p]);
    ctx.say(r.rel === 'same' ? `${r.year}, the same year. Both right.` : `${r.year}, ${r.rel}. ${[0, 1].map(p => `${ctx.names[p]} ${r.right[p] ? 'right' : 'wrong'}`).join(', ')}.`);
  });
}
async function settleYear(ctx) {
  const round = ctx.state.round;
  if (ctx.state.phase !== 'checking') return;
  await ctx.yearReady(round);
  if (ctx.alive && ctx.act(0, { type: 'judge', round })) reveal(ctx);
}

const lockedAt = [0, 0], passedAt = [0, 0];      // when each player last locked a pick, and last passed

export const actions = {
  play(ctx) {
    const S = ctx.state, round = S.round;
    if (S.phase === 'listen') ctx.playOn(round, { onstart: () => ctx.act(0, { type: 'heard', round }) });
  },
  pick(ctx, el) {
    const p = Number(el.dataset.p);
    if (!ctx.act(p, { type: 'pick', choice: el.dataset.choice })) return;
    lockedAt[p] = Date.now();
    ctx.sfx('lock', p); ctx.haptic(25);
    settleYear(ctx);
  },
  // The second tap of a double tap on a pick must not take it back. Taps are not blocked here: the other player may be picking.
  change(ctx, el) { const p = Number(el.dataset.p); if (Date.now() - lockedAt[p] > 400) ctx.act(p, { type: 'change' }); },
  // Pass turns into Undo under the same finger: the second tap of a double tap must not take the pass back.
  pass(ctx, el) {
    const p = Number(el.dataset.p), undo = ctx.state.passed[p];
    if (undo && Date.now() - passedAt[p] < 450) return;
    if (!ctx.act(p, { type: 'pass' })) return;
    if (!undo) passedAt[p] = Date.now();
    if (ctx.state.phase === 'reveal') { ctx.stop(); ctx.sfx('tick'); }
  },
  timeup(ctx, p) { if (ctx.act(p, { type: 'pass' })) { ctx.stop(); ctx.sfx('tick'); } },
  skip(ctx) { ctx.stop(); ctx.act(0, { type: 'skip' }); },
  // The tap that ends the reveal also starts the next song: sound may only start from a tap.
  next(ctx) {
    ctx.stop();
    if (!ctx.act(0, { type: 'next' })) return;
    if (ctx.state.phase !== 'over') actions.play(ctx);                              // the shell cheers at the end
  },
};

// After a reload in the short moment between the second pick and the judgement.
export function enter(ctx) { settleYear(ctx); }
