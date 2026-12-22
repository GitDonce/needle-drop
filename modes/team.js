// Together: the two players are one team against the game. Every song both halves get their own question at the same
// time, four options each: one names the song, the other picks the year, and they swap after every song. Both right
// scores times the combo, one right scores once, none costs one of three shared hearts. Every fifth song is a boss:
// half the time, double points. The game ends when the hearts are gone; the best score is kept on the phone.
import { showTitle } from '../match.js?v=202612222256-2c4352';
import { distractors } from './quick.js?v=202612222256-2c4352';

/* ---------- rules: plain data in, plain data out, no browser ---------- */

export const songs = { first: 14, low: 6, more: 8, min: 2, spread: true };
export const SECS = 12;       // seconds to answer, from the moment the sound starts
export const BOSS = 5;        // every fifth song: half the time, double points
export const HEARTS = 3;
export const COMBO = 5;       // the combo stops growing here
export const BACK = 3;        // so many songs in a row with both right give a heart back
export const POINTS = 100;    // a right answer
export const FAST = 50;       // and up to this much more for a fast one
export const KEY = 'team';    // the record on this phone

const face = t => ({ title: showTitle(t.title), artist: t.anime?.[0] ?? t.artists.slice(0, 2).join(', ') });        // an anime song comes with its show
const shuffle = (list, rand) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

// Four years in rising order with the right one among them. They lie clearly apart, further for older songs
// (3 to 5 years for a new song, 10 to 12 for one from the sixties), and none is in the future.
export function yearsFor(year, now, rand = Math.random) {
  const gap = Math.max(3, Math.min(10, Math.round(3 + (now - year) / 8))), steps = [0, 1, 2].map(() => gap + Math.floor(rand() * 3));
  for (let k = Math.floor(rand() * 4); ; k++) {
    const ys = [year];
    for (let i = k; i > 0; i--) ys.unshift(ys[0] - steps[i - 1]);
    for (let i = k; i < 3; i++) ys.push(ys.at(-1) + steps[i]);
    if (ys[3] <= now || k >= 3) return ys;
  }
}
// The option that stands for a year: the nearest one (the one that was right so far when two are equally near).
const nearest = (ys, year, was) => ys.reduce((best, y, i) => Math.abs(y - year) < Math.abs(ys[best] - year) ? i : best, was >= 0 ? was : 0);

function dealYears(S, rand) {
  S.yopts = yearsFor(S.tracks[S.round].year, S.now, rand);
  S.yright = nearest(S.yopts, S.tracks[S.round].year, -1);
}
// Puts the next song on the table: four titles for one player, four years for the other.
function deal(S, rand) {
  const right = face(S.tracks[S.round]), all = shuffle([right, ...distractors(S, S.round, rand)], rand), boss = (S.round + 1) % BOSS === 0;
  Object.assign(S, { phase: 'ready', boss, secs: boss ? SECS / 2 : SECS, titleBy: (S.round + S.swap) % 2, topts: all, tright: all.indexOf(right),
    picks: [null, null], lefts: [0, 0], result: null, before: null });
  dealYears(S, rand);
}

export function newGame({ names, tracks, now }, rand = Math.random) {
  const S = { names, tracks, round: 0, phase: 'ready', now: now ?? new Date().getFullYear(), swap: rand() < .5 ? 0 : 1,
    score: 0, hearts: HEARTS, combo: 1, streak: 0, top: 0, got: [0, 0], done: false, end: '',
    boss: false, secs: SECS, titleBy: 0, topts: [], tright: 0, yopts: [], yright: 0, picks: [null, null], lefts: [0, 0], result: null, before: null, log: [] };
  deal(S, rand);
  return S;
}

export const isRight = (S, p) => S.picks[p] !== null && S.picks[p] === (p === S.titleBy ? S.tright : S.yright);
const entry = (S, note, points, marks) => { const t = S.tracks[S.round]; return { title: showTitle(t.title), artist: t.artists.join(', '), year: t.year, note, points, marks }; };

// Both answers are in, or the time is up. Also runs again when the year is corrected at the reveal: it starts from
// what the team had before this song (`S.before`), so nothing counts twice.
function judge(S) {
  S.before ??= { score: S.score, hearts: S.hearts, combo: S.combo, streak: S.streak, top: S.top, got: [...S.got] };
  const b = S.before, right = [0, 1].map(p => isRight(S, p)), n = right[0] + right[1];
  const worth = p => right[p] ? POINTS + Math.round(Math.max(0, Math.min(1, S.lefts[p] / S.secs)) * FAST / 10) * 10 : 0;
  const mult = (n === 2 ? b.combo : 1) * (S.boss ? 2 : 1), points = (worth(0) + worth(1)) * mult;
  let heart = 0;
  Object.assign(S, { score: b.score + points, hearts: b.hearts, combo: 1, streak: 0, top: b.top, got: [0, 1].map(p => b.got[p] + right[p]) });
  if (n === 2) {
    S.combo = Math.min(COMBO, b.combo + 1); S.streak = b.streak + 1; S.top = Math.max(b.top, S.streak);
    if (S.streak % BACK === 0 && S.hearts < HEARTS) { S.hearts++; heart = 1; }
  } else if (n === 0) { S.hearts--; heart = -1; }
  S.done = S.hearts <= 0;
  S.result = { why: ['none', 'one', 'both'][n], right, points, mult, heart };
  S.phase = 'reveal';
  const note = n === 2 ? `both right${mult > 1 ? `, x${mult}` : ''}` : n === 1 ? `only ${S.names[right[0] ? 0 : 1]}` : 'a heart lost';
  S.log[S.round] = entry(S, (S.boss ? 'boss, ' : '') + note, points, right.map(Number));
  return true;
}

export function apply(S, p, a, rand = Math.random) {
  if (a.round !== undefined && a.round !== S.round) return false;        // a tap or a timer that was meant for the song before
  if (p !== 0 && p !== 1) return false;
  switch (a.type) {
    case 'heard': if (S.phase !== 'ready') return false; S.phase = 'ask'; return true;      // the music sounds: the questions go live
    case 'pick':
      if (S.phase !== 'ask' || S.picks[p] !== null || !Number.isInteger(a.i) || a.i < 0 || a.i > 3) return false;
      S.picks[p] = a.i; S.lefts[p] = Number.isFinite(a.left) ? Math.max(0, Math.min(S.secs, a.left)) : 0;
      return S.picks[1 - p] !== null ? judge(S) : true;
    case 'time': return S.phase === 'ask' && judge(S);                                      // no answer is a wrong answer
    case 'skip':                                                                            // the song will not play
      if (S.phase !== 'ready') return false;
      S.result = { why: 'skipped', right: [false, false], points: 0, mult: 1, heart: 0 }; S.phase = 'reveal';
      S.log[S.round] = entry(S, 'skipped', 0, [0, 0]);
      return true;
    case 'next':
      if (S.phase !== 'reveal') return false;
      if (S.done || S.round + 1 >= S.tracks.length) { S.phase = 'over'; S.end = S.done ? 'hearts' : 'songs'; return true; }
      S.round++; deal(S, rand);
      return true;
  }
  return false;
}

// A better year arrived. Before the questions are shown the four years are dealt again. While they are on the table
// the right one becomes the option nearest to the true year, and at the reveal the song is judged again.
// A song that is over keeps its points: only its year in the list changes.
export function setYear(S, index, year, byHand, rand = Math.random) {
  const t = S.tracks[index];
  if (!t || !Number.isInteger(year) || t.year === year) return false;
  t.year = year;
  if (S.log[index]) S.log[index].year = year;
  if (index !== S.round || S.phase === 'over') return true;
  if (S.phase === 'ready') dealYears(S, rand);
  else {
    S.yright = nearest(S.yopts, year, S.yright);
    if (S.phase === 'reveal' && S.result.why !== 'skipped') judge(S);
  }
  return true;
}

/* ---------- screens ---------- */

const HEART = 'M12 21C5 15.5 2 12 2 8.2 2 5.3 4.2 3 7 3c2 0 3.8 1 5 2.9C13.2 4 15 3 17 3c2.8 0 5 2.3 5 5.2 0 3.8-3 7.3-10 12.8z';
const leftOf = ctx => ctx.local.round === ctx.state.round && ctx.local.end ? Math.max(0, (ctx.local.end - Date.now()) / 1000) : ctx.state.secs;

function seam(ctx) {
  const { html, parts, state: S } = ctx, reveal = S.phase === 'reveal', s = ctx.sound(), r = S.result;
  const fuse = html`<i class="team-fuse" style="--t:${S.phase === 'ask' ? (leftOf(ctx) / S.secs).toFixed(3) : S.phase === 'ready' ? 1 : 0}"></i>`;
  return html`<div class="team-seam ${S.boss ? 'team-boss' : ''} ${reveal && r.heart < 0 ? 'team-hit' : ''}" data-key="seam">
    ${fuse}
    <div class="team-rec">${parts.record({ m: reveal ? 'next' : 'play', small: '', inviting: S.phase === 'ready', label: reveal ? 'Next song' : 'Play the song', ring: false })}
      ${!s.playing && !s.starting && !s.warming && S.phase !== 'ask' && html`<i class="team-go"></i>`}</div>
    <div class="team-hearts" role="img" aria-label="${S.hearts} of ${HEARTS} hearts">${Array.from({ length: HEARTS }, (_, i) => html`<svg viewBox="0 0 24 24"
      class="team-heart ${i < S.hearts ? 'team-full' : ''} ${reveal && r.heart < 0 && i === S.hearts ? 'team-gone' : ''} ${reveal && r.heart > 0 && i === S.hearts - 1 ? 'team-new' : ''}" data-key="heart${i}"><path d="${HEART}"/></svg>`)}</div>
    ${parts.menu}
    ${fuse}</div>`;
}

function overScreen(ctx) {
  const { html, parts, state: S, names } = ctx, before = ctx.local.best ?? 0, record = S.score > before;
  return html`<main class="over tie team-over" data-key="over" data-say="${S.score} points together.${record ? ' A new record.' : ''}">
    <header><div class="record show playing">${parts.disc({})}</div><h1><span>${S.score}</span><span>${record ? 'New record!' : 'points'}</span></h1></header>
    <div class="final">${[0, 1].map(p => html`<div class="p${p}"><span class="nick">${names[p]}</span><b>${S.got[p]}</b><small>right</small></div>`)}</div>
    <div class="sheet">
      <p class="team-end">${S.end === 'hearts' ? 'The hearts are gone.' : 'The songs ran out.'} ${names[0]} and ${names[1]} made ${S.score} points together${record && before > 0 ? html`, ${S.score - before} more than the old record` : ''}.</p>
      <div class="team-stats"><div><b>${S.top}</b><span>best streak</span></div><div><b>${S.log.length}</b><span>${S.log.length === 1 ? 'song' : 'songs'}</span></div><div><b>${Math.max(before, S.score)}</b><span>record</span></div></div>
      <h2>The songs</h2>
      <ol class="log">${S.log.map(s => html`<li><div><b>${s.title}</b><small>${[s.artist, s.year, s.note].filter(Boolean).join(', ')}</small></div><i class="team-plus">${s.points ? `+${s.points}` : '0'}</i></li>`)}</ol>
    </div>
    <footer class="bar"><button class="btn big" data-act="start">Play again</button>
      <div class="row"><button class="btn plain" data-act="games">Switch game</button><button class="btn plain" data-act="tosetup">Songs</button><button class="btn plain" data-act="leave">Home</button></div></footer></main>`;
}

export function screen(ctx) {
  const { html, parts, state: S, names } = ctx;
  if (S.phase === 'over') return overScreen(ctx);
  const t = S.tracks[S.round], r = S.result, s = ctx.sound(), best = ctx.local.best ?? 0;
  const tally = html`<span class="team-tally">${S.boss && S.phase !== 'reveal' ? html`<i class="team-x team-b">Boss x2</i>` : S.combo > 1 && html`<i class="team-x" data-key="x${S.combo}">x${S.combo}</i>`}<b>${S.score}</b></span>`;
  const ask = p => {
    const title = p === S.titleBy, mine = S.picks[p];
    return html`<div class="team-opts ${title ? '' : 'team-years'}" data-key="opts${p}-${S.round}">${(title ? S.topts : S.yopts).map((o, i) => html`
      <button class="team-opt ${mine === i ? 'team-on' : ''}" data-key="o${p}-${i}" data-m="pick" data-p="${p}" data-i="${i}" data-now ${mine !== null && html`disabled`}>${title
        ? html`<b class="${o.title.length > 24 ? 'long' : ''}">${o.title}</b><small>${o.artist}</small>` : html`<b>${o}</b>`}</button>`)}</div>`;
  };
  const waiting = p => html`<div class="team-wait" data-key="wait${p}">${S.boss ? html`<b class="ready team-bossy">Boss song</b><p>Only ${S.secs} seconds. Double points.</p>`
    : S.round ? [0, 1, 2, 3].map(() => html`<i></i>`) : html`<b class="ready">Together</b>
      <p>One of you gets the song, the other the year. Talk!</p><p>${best > 0 ? `Your record: ${best}` : 'Both right builds the combo.'}</p>`}</div>`;
  const cover = S.phase === 'reveal' && parts.cover(t);
  const said = p => {
    const i = S.picks[p], title = p === S.titleBy;
    if (r.why === 'skipped') return '';
    return html`<em class="team-said ${r.right[p] ? 'team-ok' : 'team-no'}">${i === null ? 'No answer' : r.right[p] ? `Right: ${title ? 'the song' : 'the year'}` : html`Not ${title ? S.topts[i].title : S.yopts[i]}`}</em>`;
  };
  const stamp = r && { both: 'Both right!', one: 'One right', none: S.done ? 'Game over' : 'Missed', skipped: 'Skipped' }[r.why];
  const gain = r && (r.why === 'skipped' ? '' : r.why === 'none' ? S.done ? 'No hearts left' : 'A heart is gone' : `+${r.points}${r.heart > 0 ? ' and a heart' : ''}`);
  const answer = p => html`<div class="team-answer" data-key="answer${p}-${S.round}">
    <div class="team-card">${cover ? html`<img src="${cover}" alt="">` : html`<span class="team-disc">${parts.disc({})}</span>`}
      <div><b class="${showTitle(t.title).length > 30 ? 'long' : ''}">${showTitle(t.title)}</b><span><i>${t.year}</i>${t.anime ? `${t.anime[0]}, ` : ''}${t.artists.join(', ')}</span>${said(p)}</div></div>
    <button class="btn big team-next" data-m="next">${S.done || ctx.left < 1 ? 'See your score' : 'Next song'}</button>
    ${p === 0 && r.why !== 'skipped' && html`<div class="row tools team-fix">${parts.fixYear(S.round)}</div>`}</div>`;
  const say = p => {
    if (S.phase === 'ready') return s.starting ? 'Dropping the needle' : s.warming ? 'Getting Spotify ready' : s.playing ? 'Listen' : 'Tap the record to play';
    if (S.picks[p] !== null) return `Locked. Help ${names[1 - p]}!`;
    return p === S.titleBy ? 'Which song?' : 'Which year?';
  };
  const half = p => html`<section class="half p${p} team-half" data-key="half${p}" aria-label="${names[p]}">
    <div class="team-head">${S.phase === 'reveal'
      ? html`<b class="team-stamp team-${r.why}" data-key="stamp${p}-${S.round}">${stamp}</b><span class="team-gain">${gain}</span>`
      : html`<p class="team-say" data-key="say${p}">${say(p)}</p>`}${tally}</div>
    ${S.phase === 'ready' ? waiting(p) : S.phase === 'reveal' ? answer(p) : ask(p)}</section>`;
  return html`<main class="table team team-${S.phase}">${parts.upright}${half(1)}${half(0)}${seam(ctx)}
    ${parts.trouble({ again: S.phase === 'reveal' ? 'next' : 'play', skip: S.phase === 'ready' ? 'skip' : '' })}</main>`;
}

/* ---------- taps and timers ---------- */

// Both halves have a "Next song" button where the options of the next song will be. The second player's tap on their
// own button must not land on an option, so after that tap the options stay away for a moment, for both alike.
const HOLD = 1200;
let liveAt = 0;                                   // when the options of the song that Next started may appear
let ticked = 0;                                   // the last whole second that ticked

// What both feel and hear when a song has been judged. Runs once, never after a reload.
function judged(ctx) {
  const S = ctx.state, r = S.result, title = S.log[S.round].title;
  if (r.why === 'both') { ctx.sfx('hit'); ctx.haptic(60); if (r.heart > 0 && !ctx.calm()) ctx.after(350, () => ctx.confetti('.team-hearts', ctx.tints[0])); }
  else if (r.why === 'one') { ctx.sfx('reveal'); ctx.haptic(30); }
  else { ctx.sfx('miss'); ctx.haptic(S.done ? 300 : 150); }
  ctx.say(`${r.why === 'both' ? 'Both right' : r.why === 'one' ? 'One right' : S.done ? 'No hearts left' : 'A heart is gone'}. It was ${title}, ${S.log[S.round].year}.`);
}

// Ten times a second while the questions are up: the fuse on the seam, the ticks of the last three seconds, and the end of the time.
function tick(ctx) {
  const S = ctx.state;
  if (S.phase !== 'ask') return;
  if (ctx.local.round !== S.round || !ctx.local.end) { ctx.local.round = S.round; ctx.local.end = Date.now() + S.secs * 1000; }      // never without a deadline
  const left = leftOf(ctx), whole = Math.ceil(left);
  for (const el of document.querySelectorAll('.team-fuse')) el.style.setProperty('--t', (left / S.secs).toFixed(3));
  if (left > 0 && left <= 3 && whole !== ticked) { ticked = whole; ctx.sfx('tick'); ctx.haptic(10); }
  if (left <= 0 && ctx.act(0, { type: 'time', round: S.round })) judged(ctx);
}

export function enter(ctx) {
  if (ctx.local.best === undefined) { ctx.local.best = ctx.best(KEY); ctx.update(); }      // the record to beat, as it was when this game began
  ctx.every(100, () => tick(ctx));
}

export const actions = {
  // The record. The questions appear on both halves at the moment the music really sounds, and the time runs from then.
  play(ctx) {
    const S = ctx.state, round = S.round, s = ctx.sound();
    if (s.playing || s.starting) return;
    if (S.phase === 'ready') {
      ctx.play(round, S.secs + HOLD / 1000 + 3, { onstart: () => {
        const wait = liveAt - Date.now(), live = () => {
          if (!ctx.alive || ctx.state.round !== round || ctx.state.phase !== 'ready') return;
          ctx.local.round = round; ctx.local.end = Date.now() + S.secs * 1000; ticked = 0;
          ctx.act(0, { type: 'heard', round });
        };
        if (wait > 0 && wait <= HOLD) ctx.after(wait, live); else live();
      } });
    } else if (S.phase === 'ask') {                 // after a reload the time went on in silence: the music comes back where it would be
      const left = leftOf(ctx);
      if (left > 1) ctx.play(round, left + 2, { from: S.secs - left });
    }
  },
  // Counts when the finger lands (data-now). A pick is final; the second one, or the end of the time, judges the song.
  pick(ctx, el) {
    const p = Number(el.dataset.p);
    if (!ctx.act(p, { type: 'pick', i: Number(el.dataset.i), left: Math.round(leftOf(ctx) * 10) / 10 })) return;
    if (ctx.state.phase === 'reveal') judged(ctx); else { ctx.sfx('lock'); ctx.haptic(15); }
  },
  skip(ctx) { ctx.stop(); if (ctx.act(0, { type: 'skip' })) ctx.toast('Song skipped'); },
  // The tap that ends the reveal also starts the next song: sound may only start from a tap.
  next(ctx) {
    if (ctx.state.phase !== 'reveal') return;
    ctx.stop();
    if (!ctx.act(0, { type: 'next' })) return;
    const S = ctx.state;
    if (S.phase !== 'over') { liveAt = Date.now() + HOLD; actions.play(ctx); return; }
    ctx.best(KEY, S.score);
  },
};
