// Bid: name that tune. Both see a clue, then dare each other down a ladder of seconds: "I can name it in 5".
// Whoever is told "Prove it" hears exactly that long and types the title or the artist.
// Right: the points of that rung. Wrong: the other player takes them. CONTRACT.md has the rules for this file.
import { norm, titleOk, artistOk, showTitle } from '../match.js';

/* ---------- rules: plain data in, plain data out, no browser ---------- */

export const LADDER = [10, 7, 5, 3, 2, 1];                    // seconds, top rung first
export const POINTS = { 10: 1, 7: 2, 5: 3, 3: 4, 2: 5, 1: 6 };   // the shorter the dare, the more it is worth
export const TYPING = 25;                                     // seconds to type the answer
export const TURNING = 5;                                     // more for the far player, who has to pick the phone up and turn it first

export const options = [
  { key: 'goal', title: 'First to?', default: 15, hint: 'Naming it after 10 seconds gives 1 point, after 1 second 6.',
    choices: [{ value: 10, label: '10', small: 'quick' }, { value: 15, label: '15', small: 'points' }, { value: 25, label: '25', small: 'long' }] },
];
export const songs = { first: 10, low: 4, more: 6, min: 2 };

export function newGame({ names, tracks, options, rand = Math.random }) {
  const starter = rand() < .5 ? 0 : 1;
  return { names, tracks, round: 0, phase: 'bid', goal: options.goal, scores: [0, 0], starter,
    turn: starter, bid: null, bidder: null, passed: [false, false], decade: null, late: null, heard: false, last: null, log: [] };
}

// Title or artist, typos accepted. A guess that is nearer to another song of this game does not count.
export function judge(S, text) {
  const t = S.tracks[S.round], rest = S.tracks.filter((_, i) => i !== S.round);
  const title = norm(showTitle(t.title)), who = [...t.artists, ...(t.anime ?? [])], mine = new Set(who.map(norm));      // for an anime song the show counts too
  if ([t.title, ...(t.alts ?? [])].some(name => titleOk(text, name, rest.map(x => norm(showTitle(x.title))).filter(x => x !== title)))) return 'title';
  if (artistOk(text, who, rest.flatMap(x => [...x.artists, ...(x.anime ?? [])].map(norm)).filter(x => !mine.has(x)))) return 'artist';
  return null;
}

export function apply(S, p, a) {
  if (a.round !== undefined && a.round !== S.round) return false;        // a timer or a callback of the song before
  const t = S.tracks[S.round], other = 1 - p;
  const reveal = last => {
    const gain = [0, 0];
    if (Number.isInteger(S.late)) t.year = S.late;                       // a first release year that came after the clue was shown
    S.late = null;
    if (last.kind !== 'skip') { gain[last.to] = last.points; S.scores[last.to] += last.points; }
    S.last = last; S.phase = 'reveal';
    const who = S.names[last.bidder];
    S.log.push({ title: showTitle(t.title), artist: t.artists.join(', '), year: t.year, marks: gain,
      note: last.kind === 'skip' ? 'skipped' : last.kind === 'hit' ? `${who} in ${last.secs}s` : `${who} missed at ${last.secs}s` });
    return true;
  };
  switch (a.type) {
    case 'clue':                                                         // the year is settled: the decade may be shown
      if (S.phase !== 'bid' || S.decade !== null) return false;
      S.decade = Math.floor(t.year / 10) * 10;
      return true;
    case 'bid':
      if (S.phase !== 'bid' || S.decade === null || p !== S.turn || !LADDER.includes(a.secs) || a.secs >= (S.bid ?? Infinity)) return false;
      Object.assign(S, { bid: a.secs, bidder: p, turn: other });
      return true;
    case 'pass':                                                         // only before the first bid: after it, "Prove it" is the way out
      if (S.phase !== 'bid' || S.decade === null || p !== S.turn || S.bid !== null) return false;
      S.passed[p] = true;
      if (S.passed[other]) return reveal({ kind: 'skip', bidder: null, secs: 0, points: 0, to: null });
      S.turn = other;
      return true;
    case 'prove':
      if (S.phase !== 'bid' || S.bid === null || p !== S.turn) return false;
      S.phase = 'listen'; S.heard = false;
      return true;
    case 'heard': if (S.phase !== 'listen' || S.heard) return false; S.heard = true; return true;
    case 'open': if (S.phase !== 'listen' || !S.heard) return false; S.phase = 'answer'; return true;
    case 'answer': {
      if (S.phase !== 'answer' || p !== S.bidder) return false;
      const text = String(a.text ?? '').trim().slice(0, 100), by = judge(S, text), points = POINTS[S.bid];
      return reveal({ kind: by ? 'hit' : 'miss', by, text, late: !!a.late, bidder: p, secs: S.bid, points, to: by ? p : other });
    }
    case 'skip':                                                         // the song will not play
      return S.phase === 'listen' && reveal({ kind: 'skip', bidder: null, secs: 0, points: 0, to: null });
    case 'next':
      if (S.phase !== 'reveal') return false;
      if (Math.max(...S.scores) >= S.goal || S.round + 1 >= S.tracks.length) { S.phase = 'over'; return true; }
      S.round++;
      Object.assign(S, { phase: 'bid', turn: (S.starter + S.round) % 2, bid: null, bidder: null, passed: [false, false], decade: null, late: null, heard: false, last: null });
      return true;
  }
  return false;
}

// A better year arrived, or the players corrected it. Points do not depend on the year, but the decade clue does:
// once that is on the table the year stays as it is until the song is revealed. It is kept and shown with the answer.
export function setYear(S, index, year) {
  const t = S.tracks[index];
  if (!t) return false;
  if (index === S.round && S.decade !== null && !['reveal', 'over'].includes(S.phase)) { if (Number.isInteger(year)) S.late = year; return false; }
  t.year = year;
  if (S.log[index]) S.log[index].year = year;
  return true;
}

// Every bid is a new scene: taps are blocked for a moment, so that a double tap cannot bid for the other player too.
export const scene = S => [S.round, S.phase, S.turn, S.bid, S.passed].join('|');

/* ---------- screens ---------- */

const winner = S => S.scores[0] === S.scores[1] ? -1 : S.scores[0] > S.scores[1] ? 0 : 1;
const done = (S, ctx) => Math.max(...S.scores) >= S.goal || (ctx.left < 1 && ctx.dry) || S.round + 1 >= S.tracks.length;
const secondsLeft = ctx => Math.max(0, Math.ceil(((ctx.local.deadline ?? 0) - Date.now()) / 1000));

function clueOf(ctx, t) {
  const { names, pool } = ctx;
  if (t.from === 'both') return 'You both play it';
  if (t.from === 0 || t.from === 1) return `${names[t.from]} plays it a lot`;
  return pool.id === 'years' ? 'Through the years' : pool.name;
}

function bidScreen(ctx) {
  const { html, parts, state: S, names } = ctx, t = S.tracks[S.round], ready = S.decade !== null;
  const rung = (secs, i) => {
    const held = S.bid === secs, gone = S.bid !== null && secs > S.bid, open = ready && !held && !gone;
    // Every rung has two ends, one turned to each player, and an end only takes the bid of the player it faces:
    // nobody can bid for the other by tapping their own end.
    const end = p => html`<button class="bid-end ${p === 1 && 'far'}" data-key="end${p}" data-m="bid" data-secs="${secs}" data-p="${p}" data-now ${!(open && S.turn === p) && html`disabled`}
      aria-label="${held ? `${names[S.bidder]} bids ${secs} seconds` : `${names[p]}: bid ${secs} seconds for ${POINTS[secs]} points`}"><b>${secs}s</b><small>+${POINTS[secs]}</small></button>`;
    return html`<div class="bid-rung ${held ? `is-bid p${S.bidder}` : gone ? 'is-gone' : open ? 'is-open' : 'is-wait'}" style="--w: ${100 - i * 8}%; --beat: ${(.5 + secs * .09).toFixed(2)}s"
      data-key="rung${secs}" data-secs="${secs}">${end(0)}${end(1)}</div>`;
  };
  const say = p => {
    const them = names[1 - p];
    if (!ready) return html`<b class="ready">Next song</b><small>Checking the year</small>`;
    if (S.turn !== p) return S.bidder === p
      ? html`<b class="bid-mine" data-key="mine${S.bid}">${S.bid}s</b><small>Your bid. ${them} decides</small>`
      : html`<b class="ready">${S.passed[p] ? 'Passed' : `${them} opens`}</b><small>${S.passed[p] ? `Skips if ${them} passes too` : 'Hold on'}</small>`;
    if (S.bid === null) return html`<b class="ready">${S.passed[1 - p] ? `${them} passed` : 'You open'}</b><small>${S.passed[1 - p] ? 'Bid, or pass too and skip the song' : 'Tap your end of a rung: how fast can you name it?'}</small>
      <button class="btn small ghost bid-pass" data-m="pass" data-p="${p}" data-now>Pass</button>`;
    return html`<button class="bid-prove" data-key="prove" data-m="prove" data-p="${p}"><span><b>Prove it</b><small>${them} gets ${S.bid}s</small></span></button>
      <small>${S.bid > 1 ? `or tap your end of a rung under ${S.bid}s` : 'It cannot go lower'}</small>`;
  };
  const half = p => html`<section class="half p${p} bid-half ${ready && S.turn === p ? 'is-turn' : 'is-idle'}" data-key="half${p}" aria-label="${names[p]}">
    <p class="bid-clue" data-key="clue${S.round}${ready}">${ready ? html`<b>${S.decade}s</b><span>${clueOf(ctx, t)}</span>` : html`<span>Song ${S.round + 1}</span>`}</p>
    <div class="mid" data-key="say${S.turn}${S.bid}${S.passed[p]}${ready}">${say(p)}</div>
    ${parts.who(p, S.scores[p])}<i class="bid-race" style="--at: ${Math.min(1, S.scores[p] / S.goal).toFixed(3)}"></i></section>`;
  return html`<main class="table bid" data-key="bid-table">${parts.upright}${half(1)}
    <div class="bid-ladder ${ready ? `to${S.turn}` : ''}" role="group" aria-label="The bids">${LADDER.map(rung)}
      ${parts.menu}<span class="count bid-count">${S.round + 1}<small>to ${S.goal}</small></span></div>
    ${half(0)}</main>`;
}

function listenScreen(ctx) {
  const { html, parts, state: S, names } = ctx, b = S.bidder, s = ctx.sound(), points = POINTS[S.bid];
  const half = p => html`<section class="half p${p} bid-half-listen" data-key="half${p}" aria-label="${names[p]}">
    <div class="mid">${p === b
      ? html`<b class="ready">${s.playing ? 'Listen' : S.heard ? 'Got it?' : 'Ears open'}</b><small>${S.bid}s, then name it for +${points}</small>
        ${S.heard && html`<button class="btn small bid-have" data-key="have" data-m="have">I have it</button>`}`
      : html`<b class="ready">${names[b]}'s dare</b><small>A miss gives you +${points}</small>`}</div>
    ${parts.who(p, S.scores[p])}<i class="bid-race" style="--at: ${Math.min(1, S.scores[p] / S.goal).toFixed(3)}"></i></section>`;
  return html`<main class="table bid bid-listen" data-key="bid-listen">${parts.upright}${half(1)}${half(0)}
    <div class="deck">${parts.menu}${parts.record({ small: S.heard ? 'Go on' : 'Play', big: `${S.bid}s`, inviting: !s.playing, label: 'Play the clip' })}
      <span class="count bid-rungchip p${b}">${S.bid}s<small>+${points}</small></span></div>
    ${parts.trouble({ again: 'play', skip: 'skip' })}</main>`;
}

function answerScreen(ctx) {
  const { html, parts, state: S, names } = ctx, b = S.bidder, left = secondsLeft(ctx);
  return html`<main class="answer p${b} bid-answer" data-key="bid-answer${S.round}">
    <header><div><p>${b ? 'Pass the phone to' : 'Type it,'}</p><h1>${names[b]}</h1></div>
      <span id="bid-clock" class="clock ${left <= 5 ? 'late' : ''}" role="timer" aria-label="Seconds left">${left}</span></header>
    <form class="paper" data-m="answer" data-key="form" autocomplete="off">
      ${parts.field('bid-guess', `You heard ${S.bid}s. What was it?`, html`${parts.guessAttrs('go')} placeholder="${S.tracks[S.round].anime ? 'Song or anime' : 'Title or artist'}"`)}
      <button class="btn big">Lock it in for +${POINTS[S.bid]}</button>
      <p class="hint center">Typos are fine. A miss gives ${names[1 - b]} the ${POINTS[S.bid]}.</p></form>
    <button class="btn plain ghost" data-m="giveup">No idea</button><div class="record under" aria-hidden="true">${parts.disc({})}</div></main>`;
}

function revealScreen(ctx) {
  const { html, parts, state: S, names } = ctx, t = S.tracks[S.round], L = S.last, s = ctx.sound();
  const line = L.kind === 'skip' ? html`<b>Skipped</b><span>No points</span>`
    : L.kind === 'hit' ? html`<b>${names[L.bidder]} named it in ${L.secs}s</b><span>${L.by === 'artist' ? t.anime ? 'By the anime' : 'By the artist' : 'By the title'}</span>`
    : html`<b>${names[L.bidder]} missed at ${L.secs}s</b><span>${L.text ? html`Typed <q>${L.text}</q>` : L.late ? 'Out of time' : 'No answer'}</span>`;
  const cell = p => html`<div class="p${p} ${L.to === p ? 'is-up' : ''}"><span class="nick">${names[p]}</span>
    ${L.to === p && html`<i>+${L.points}</i>`}<b data-score="${p}">${S.scores[p]}</b><small>of ${S.goal}</small></div>`;
  return html`<main class="reveal bid-reveal" data-key="bid-reveal${S.round}">
    <div class="sleeve-wrap">${parts.sleeve(t)}</div>
    <div class="sheet">${parts.answer(t)}
      <p class="bid-line ${L.kind}">${line}</p>
      <div class="bid-score">${cell(0)}${cell(1)}</div>
      <div class="row tools">${parts.fixYear(S.round)}${!s.playing && !s.starting && html`<button class="btn small plain" data-key="hear" data-m="hear">Hear it</button>`}</div>
      ${parts.trouble({ again: 'hear', skip: '' })}</div>
    <footer class="bar">${L.bidder === 1 && !done(S, ctx) && html`<p class="hint center">Lay the phone back between you first</p>`}
      <button class="btn big" data-m="next">${done(S, ctx) ? 'See who won' : 'Next song'}</button></footer></main>`;
}

function overScreen(ctx) {
  const { html, parts, state: S } = ctx;
  const hits = S.log.map(row => /^(.*) in (\d+)s$/.exec(row.note)).filter(Boolean).sort((a, b) => a[2] - b[2]);
  return parts.over({ win: winner(S), scores: S.scores, songs: S.log,
    extra: hits.length > 0 && html`<p class="bid-best"><b>${hits[0][2]}s</b><span>The boldest bid that held: ${hits[0][1]}</span></p>` });
}

export function screen(ctx) {
  const phase = ctx.state.phase;
  return phase === 'over' ? overScreen(ctx) : phase === 'reveal' ? revealScreen(ctx) : phase === 'answer' ? answerScreen(ctx) : phase === 'listen' ? listenScreen(ctx) : bidScreen(ctx);
}

/* ---------- taps, sound and the clock ---------- */

const clocks = new WeakMap();      // ctx -> the running countdown of the typing

// The decade may only be shown once the first release year is settled.
async function deal(ctx) {
  const S = ctx.state, round = S.round;
  if (S.phase !== 'bid' || S.decade !== null) return;
  if (!ctx.yearKnown(round)) await ctx.yearReady(round);
  ctx.act(0, { type: 'clue', round });
}

// The clip is over (or cut short by "I have it"): the bidder types against the clock.
function open(ctx, round, focus) {
  const S = ctx.state;
  if (!ctx.act(S.bidder, { type: 'open', round })) return;
  ctx.local.deadline = Date.now() + (TYPING + (S.bidder === 1 ? TURNING : 0)) * 1000;
  ctx.update(); ctx.sfx('reveal'); ctx.say(`${ctx.names[S.bidder]}, type the title or the artist`);
  runClock(ctx);
  if (focus) document.getElementById('bid-guess')?.focus();
}

function runClock(ctx) {
  const round = ctx.state.round;
  ctx.cancel(clocks.get(ctx));
  let shown = secondsLeft(ctx);
  clocks.set(ctx, ctx.every(200, () => {
    const S = ctx.state, left = secondsLeft(ctx), el = document.getElementById('bid-clock');
    if (S.phase !== 'answer' || S.round !== round) return ctx.cancel(clocks.get(ctx));
    if (left !== shown) {
      shown = left;
      if (el) { el.textContent = left; el.classList.toggle('late', left <= 5); }
      if (left <= 5 && left > 0) ctx.sfx('tick');
    }
    if (left <= 0) answer(ctx, true);
  }));
}

function answer(ctx, late, text = document.getElementById('bid-guess')?.value ?? '') {
  const S = ctx.state, round = S.round, b = S.bidder;
  if (!ctx.act(b, { type: 'answer', text, late, round })) return;
  ctx.cancel(clocks.get(ctx)); delete ctx.local.deadline;
  document.activeElement?.blur?.();
  const L = S.last, them = ctx.names[1 - b];
  if (L.kind === 'hit') { ctx.sfx('hit'); ctx.haptic(80); ctx.flash(b, 'hit', 'Yes', `+${L.points}`); }
  else { ctx.sfx('miss'); ctx.haptic(30); ctx.flash(1 - b, 'miss', late && !L.text ? 'Too slow' : 'No', `${them} takes +${L.points}`); }
  ctx.say(L.kind === 'hit' ? `Right. ${ctx.names[b]} gets ${L.points}` : `Wrong. ${them} gets ${L.points}`);
}

export const actions = {
  bid(ctx, el) {
    const S = ctx.state, p = Number(el.dataset.p), secs = Number(el.dataset.secs);
    if (!ctx.act(p, { type: 'bid', secs })) return;                      // the rules only take a bid from the player whose turn it is
    ctx.sfx('place', p); ctx.haptic(secs <= 2 ? 40 : 15);
    ctx.say(`${ctx.names[p]} bids ${secs} seconds`);
  },
  pass(ctx, el) {
    const p = Number(el.dataset.p);
    if (!ctx.act(p, { type: 'pass' })) return;
    if (ctx.state.phase === 'reveal') { ctx.sfx('reveal'); ctx.flash(p, 'pass', 'Skipped', 'Nobody dared', { ms: 1000 }); } else ctx.sfx('tick');
  },
  // The other player's tap starts the clip: sound may only start from a tap.
  prove(ctx, el) {
    const p = Number(el.dataset.p), S = ctx.state;
    if (!ctx.act(p, { type: 'prove' })) return;
    ctx.sfx('lock'); ctx.haptic(50);
    ctx.flash(S.bidder, 'pass', 'Prove it', `${ctx.names[S.bidder]}, name it in ${S.bid}s`, { ms: 850, far: S.bidder === 1 });
    ctx.say(`${ctx.names[S.bidder]} has ${S.bid} seconds`);
    actions.play(ctx);
  },
  play(ctx) {
    const S = ctx.state, round = S.round, s = ctx.sound();
    if (S.phase !== 'listen' || s.playing || s.starting) return;
    const got = S.heard ? ctx.heard(round) : 0, rest = S.bid - got;
    if (S.heard && (got <= 0 || rest < .4)) return open(ctx, round, true);    // nothing is owed: no second helping
    ctx.play(round, rest, { from: got, onstart: () => ctx.act(S.bidder, { type: 'heard', round }), onend: () => open(ctx, round, true) });
  },
  have(ctx) { const round = ctx.state.round; ctx.stop(); open(ctx, round, true); },
  answer(ctx, form) { answer(ctx, false, form.querySelector('input')?.value ?? ''); },
  giveup(ctx) { answer(ctx, false, ''); },
  hear(ctx) {
    const S = ctx.state, s = ctx.sound();
    if (S.phase !== 'reveal' || s.playing || s.starting) return;
    ctx.chorus();
  },
  skip(ctx) { ctx.stop(); if (ctx.act(0, { type: 'skip' })) ctx.toast('Song skipped'); },
  next(ctx) {
    ctx.stop();
    if (!ctx.act(0, { type: 'next' })) return;
    if (ctx.state.phase !== 'over') { ctx.sfx('tick'); deal(ctx); }               // the shell cheers at the end
  },
};

// Runs when the game opens, also after a reload: whatever was pending starts again.
export function enter(ctx, { resumed }) {
  const S = ctx.state;
  if (S.phase === 'bid') deal(ctx);
  if (S.phase === 'listen' && S.heard && resumed) open(ctx, S.round, false);      // the clip was heard before the reload
  if (S.phase === 'answer') {
    if (secondsLeft(ctx) < 8) { ctx.local.deadline = Date.now() + 8000; ctx.update(); }   // nobody loses a song to a reload
    runClock(ctx);
  }
}
