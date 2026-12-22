// Bomb: a hot potato. A bomb with a hidden fuse lies with one player, a song plays, and that player's half shows four titles.
// The right title passes the bomb to the other player with a new song; a wrong one goes away and costs 3 seconds of fuse.
// The fuse only burns while a song sounds. When it is gone the holder loses a life and holds the next bomb first.
import { showTitle } from '../match.js?v=202612222150-49e9f8';
import { distractors } from './quick.js?v=202612222150-49e9f8';

/* ---------- rules: plain data in, plain data out, no browser ---------- */

export const options = [
  { key: 'lives', title: 'How many lives?', default: 3, hint: 'A bomb that blows up in your hands costs one.',
    choices: [{ value: 2, label: '2', small: 'quick' }, { value: 3, label: '3' }, { value: 5, label: '5', small: 'long' }] },
];
export const songs = { first: 16, low: 8, more: 10, min: 8 };
export const FUSE = [20_000, 45_000];   // a new fuse is somewhere between these, in milliseconds
export const WRONG = 3000;              // a wrong title burns this much
export const FLOOR = 3000;              // a passed bomb has at least this much fuse left: time to hear a note
export const NEAR = [15_000, 8000, 4000];   // from these on the ticking and the shaking get faster
const BURN_MAX = 2000;                  // the most one report of burnt time may take

const face = t => ({ title: showTitle(t.title), artist: t.anime?.[0] ?? t.artists.slice(0, 2).join(', ') });
const shuffle = (list, rand) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};
const fuse = rand => FUSE[0] + Math.floor(rand() * (FUSE[1] - FUSE[0] + 1));
export const level = left => NEAR.filter(ms => left <= ms).length;      // 0 calm … 3 any moment now

// Puts the song's four titles on the table. Only what is shown is stored, plus where the right one is.
function deal(S, rand) {
  const right = face(S.tracks[S.round]), all = shuffle([right, ...distractors(S, S.round, rand)], rand);
  Object.assign(S, { phase: 'cue', opts: all, right: all.indexOf(right), gone: [], result: null });
}

export function newGame({ names, tracks, options }, rand = Math.random) {
  const S = { names, tracks, round: 0, phase: 'cue', lives: [options.lives, options.lives], full: options.lives, passes: [0, 0],
    holder: rand() < .5 ? 0 : 1, left: fuse(rand), bombs: 1, opts: [], right: 0, gone: [], result: null, log: [] };
  deal(S, rand);
  return S;
}

// More lives wins, then more passes.
export const winner = S => S.lives[0] !== S.lives[1] ? (S.lives[0] > S.lives[1] ? 0 : 1) : S.passes[0] !== S.passes[1] ? (S.passes[0] > S.passes[1] ? 0 : 1) : -1;
const note = (S, text, by = -1) => {
  const t = S.tracks[S.round];
  S.log.push({ title: showTitle(t.title), artist: t.artists.join(', '), year: t.year, note: text, marks: [0, 1].map(q => q === by ? 1 : 0) });
};
function boom(S) {
  const p = S.holder;
  S.lives[p]--; S.left = 0;
  S.result = { why: 'boom', by: p };
  S.phase = 'reveal';
  note(S, `blew up on ${S.names[p]}`);
  return true;
}

export function apply(S, p, a, rand = Math.random) {
  if (a.round !== undefined && a.round !== S.round) return false;        // a tap or a timer that was meant for the song before
  if (p !== 0 && p !== 1) return false;
  const burnt = Math.max(0, Math.min(BURN_MAX, Number(a.ms) || 0));      // fuse burnt since the last report
  switch (a.type) {
    case 'heard': if (S.phase !== 'cue') return false; S.phase = 'hot'; return true;        // the music sounds: the titles go live
    case 'burn':
      if (S.phase !== 'hot' || !burnt) return false;
      S.left -= burnt;
      return S.left <= 0 ? boom(S) : true;
    case 'pick':
      if (S.phase !== 'hot' || p !== S.holder || !Number.isInteger(a.i) || !S.opts[a.i] || S.gone.includes(a.i)) return false;
      if (a.i !== S.right) {
        S.gone.push(a.i); S.left -= burnt + WRONG;
        return S.left <= 0 ? boom(S) : true;
      }
      // The finger landed before the bomb went off: it passes, with a little fuse left for the other player.
      S.left = Math.max(FLOOR, S.left - burnt);
      S.passes[p]++; note(S, '', p);
      S.holder = 1 - p;
      if (S.round + 1 >= S.tracks.length) { S.result = { why: 'dry' }; S.phase = 'over'; return true; }     // the songs ran out
      S.round++; deal(S, rand);
      return true;
    case 'skip':                                                         // the song will not play: nothing burns, nobody moves
      if (S.phase !== 'cue' && S.phase !== 'hot') return false;
      S.result = { why: 'skipped' }; S.phase = 'reveal'; note(S, 'skipped');
      return true;
    case 'next':
      if (S.phase !== 'reveal') return false;
      if (Math.min(...S.lives) <= 0 || S.round + 1 >= S.tracks.length) { S.phase = 'over'; return true; }
      if (S.result.why === 'boom') { S.left = fuse(rand); S.bombs++; }    // a new bomb, and the loser holds it first
      S.round++; deal(S, rand);
      return true;
  }
  return false;
}

// A better year arrived. Nothing here is judged by the year, so it is only stored.
export function setYear(S, index, year) {
  const t = S.tracks[index];
  if (!t || t.year === year) return false;
  t.year = year;
  if (S.log[index]) S.log[index].year = year;
  return true;
}

/* ---------- screens ---------- */

const star = (cx, cy, out, inn, n) => Array.from({ length: 2 * n }, (_, i) => {
  const r = i % 2 ? inn : out, a = Math.PI * i / n - Math.PI / 2;
  return `${(cx + r * Math.cos(a)).toFixed(1)},${(cy + r * Math.sin(a)).toFixed(1)}`;
}).join(' ');
const SPARK = star(87, 9, 17, 7, 7), BURST = star(50, 50, 49, 30, 11), CORE = star(50, 50, 31, 18, 9);

// The bomb is the button that plays. `state` is 'lit' (the song sounds), 'starting' or 'idle'.
function bomb(ctx, state) {
  const { html } = ctx;
  return html`<svg viewBox="0 0 100 100" aria-hidden="true">
    <path d="M60 22c0-11 9-17 25-13" fill="none" stroke="#fff" stroke-width="10" stroke-linecap="round"/>
    <path d="M60 22c0-11 9-17 25-13" fill="none" stroke="#c9995a" stroke-width="5.5" stroke-linecap="round" stroke-dasharray="5 3"/>
    <rect class="bomb-skin" x="44" y="12" width="30" height="18" rx="4" transform="rotate(12 59 21)"/>
    <circle class="bomb-skin" cx="48" cy="59" r="39"/><circle class="bomb-heat" cx="48" cy="59" r="37.5"/>
    <path d="M19 52a30 30 0 0 1 16-21" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" opacity=".5"/>
    ${state === 'lit' ? html`<g class="bomb-eyes"><ellipse cx="36" cy="60" rx="8" ry="10.5" fill="#fff"/><ellipse cx="62" cy="60" rx="8" ry="10.5" fill="#fff"/>
        <circle cx="38" cy="63" r="4" fill="#14110f"/><circle cx="60" cy="63" r="4" fill="#14110f"/><path class="bomb-brow" d="M25 46l18 7M73 46l-18 7" stroke="#fff" stroke-width="5" stroke-linecap="round"/></g>
      <g class="bomb-spark"><polygon points="${SPARK}" fill="#ffd23f" stroke="#14110f" stroke-width="2" stroke-linejoin="round"/><circle cx="87" cy="9" r="4.5" fill="#ff5a3c"/></g>`
    : state === 'starting' ? [33, 48, 63].map((x, i) => html`<circle class="bomb-dot" style="--i:${i}" cx="${x}" cy="61" r="5.5" fill="#fff"/>`)
    : state === 'idle' && html`<path d="M37 41v38l32-19z" fill="#fff"/>`}</svg>`;
}

function rail(ctx, sounding) {
  const { html, state: S } = ctx, s = ctx.sound(), r = S.result;
  const state = sounding ? 'lit' : s.starting || s.warming ? 'starting' : 'idle';
  return html`<div class="bomb-rail" style="--to:${S.holder ? -1 : 1}"><i class="bomb-track"></i>
    <div class="bomb-puck" data-key="puck">
      ${S.phase === 'reveal' ? r.why === 'boom' ? html`<div class="bomb-burst" data-key="burst${S.round}"><svg viewBox="0 0 100 100" aria-hidden="true">
          <polygon points="${BURST}" fill="#ffd23f" stroke="#14110f" stroke-width="3" stroke-linejoin="round"/><polygon points="${CORE}" fill="#ff5a3c"/><circle cx="50" cy="50" r="9" fill="#fff"/></svg></div>`
        : html`<div class="bomb-ball bomb-idle bomb-off" data-key="off">${bomb(ctx, 'off')}</div>`
      : html`<button class="bomb-ball bomb-${state}" data-key="ball" data-m="play" aria-label="${sounding ? 'Playing' : 'Play the song'}">${bomb(ctx, state)}</button>`}
      ${S.phase === 'hot' && S.gone.length > 0 && html`<b class="bomb-cut" data-key="cut${S.round}-${S.gone.length}">-3s</b>`}</div></div>`;
}

export function screen(ctx) {
  const { html, parts, state: S, names } = ctx;
  if (S.phase === 'over') {
    const win = winner(S), dead = S.lives.findIndex(n => n <= 0);
    return parts.over({ win, scores: S.lives, songs: S.log, extra: html`<div class="bomb-final">
      <p>${dead >= 0 ? `The last bomb blew up on ${names[dead]}.` : win < 0 ? 'The songs ran out. Same lives, same passes.' : S.lives[0] !== S.lives[1] ? `The songs ran out. ${names[win]} has more lives left.` : `The songs ran out. ${names[win]} passed the bomb more often.`}</p>
      <p class="bomb-sum">${[0, 1].map(p => html`<span class="p${p}">${names[p]}: ${S.passes[p]} ${S.passes[p] === 1 ? 'pass' : 'passes'}</span>`)}</p></div>` });
  }
  const t = S.tracks[S.round], r = S.result, s = ctx.sound(), h = S.holder, reveal = S.phase === 'reveal';
  const sounding = s.playing && s.index === S.round && !reveal, live = S.phase === 'hot' && sounding;       // the titles are only up while the fuse burns
  const lv = live ? level(S.left) : 0, last = Math.min(...S.lives) <= 0 || ctx.left < 1;
  const say = p => {
    if (reveal) return r.why === 'skipped' ? 'Skipped' : p === r.by ? S.lives[p] > 0 ? 'Boom. You lose a life' : 'Boom. That was your last life' : `Boom. It got ${names[r.by]}`;
    if (p !== h) return `${names[h]} has the bomb`;
    if (live) return S.gone.length ? 'Wrong. Try again' : 'Which song is it?';
    return s.starting ? 'Dropping the needle' : s.warming ? 'Getting Spotify ready' : S.phase === 'hot' ? 'Tap the bomb to go on' : 'Tap the bomb to light it';
  };
  const titles = p => html`<div class="bomb-opts" data-key="opts${S.round}">${S.opts.map((o, i) => {
    const no = S.gone.includes(i);
    return html`<button class="bomb-opt ${no ? 'bomb-no' : ''}" data-key="o${i}" data-m="pick" data-p="${p}" data-i="${i}" data-now ${no && html`disabled`}><b class="${o.title.length > 24 ? 'long' : ''}">${o.title}</b><small>${o.artist}</small></button>`;
  })}</div>`;
  const first = S.round === 0 && S.bombs === 1;
  const waiting = () => html`<div class="bomb-wait" data-key="wait">${first ? html`<b class="ready">You start</b>
    <p>Four titles, one song. The right one passes the bomb.</p><p>A wrong one burns 3 seconds.</p>` : [0, 1, 2, 3].map(() => html`<i></i>`)}</div>`;
  const safe = () => html`<div class="bomb-safe ${lv >= 2 ? 'bomb-fear' : ''}" data-key="safe${S.passes[0] + S.passes[1]}"><b>${first && !live ? 'Get ready' : 'Safe'}</b>
    <small>${first && !live ? 'Name the song and the bomb comes to you.' : 'Until the bomb comes back.'}</small></div>`;
  const cover = reveal && parts.cover(t);
  const answer = p => html`<div class="bomb-answer ${r.by === p ? 'bomb-mine' : ''}" data-key="answer${S.round}">
    <div class="bomb-card">${cover ? html`<img src="${cover}" alt="">` : html`<span class="bomb-disc">${parts.disc({})}</span>`}
      <div><b class="${showTitle(t.title).length > 30 ? 'long' : ''}">${showTitle(t.title)}</b><span><i>${t.year}</i>${t.artists.join(', ')}${t.anime && html` (${t.anime[0]})`}</span></div></div>
    <button class="btn big bomb-next" data-m="next">${last ? 'See who won' : r.why === 'boom' ? 'Next bomb' : 'Next song'}</button></div>`;
  const lives = p => html`<span class="bomb-lives" aria-label="${S.lives[p]} lives">${Array.from({ length: S.full }, (_, i) => html`<i class="${i < S.lives[p] ? 'has' : reveal && r.by === p && i === S.lives[p] ? 'going' : ''}"></i>`)}</span>`;
  const half = p => html`<section class="half p${p} bomb-half ${p === h && !reveal ? 'bomb-mine' : ''}" data-key="half${p}" aria-label="${names[p]}">
    <p class="bomb-say" data-key="say${p}">${say(p)}</p>
    ${reveal ? answer(p) : p !== h ? safe() : live ? titles(p) : waiting()}
    ${parts.who(p, S.passes[p], lives(p))}</section>`;
  return html`<main class="table bomb bomb-${S.phase} bomb-l${lv} ${live ? 'bomb-live' : ''}">${parts.upright}${half(1)}${half(0)}${rail(ctx, sounding)}
    <div class="bomb-seam">${parts.menu}</div>
    ${parts.trouble({ again: reveal ? 'next' : 'play', skip: reveal ? '' : 'skip' })}</main>`;
}

/* ---------- taps and the fuse ---------- */

const GAP = [1000, 500, 250, 125];      // milliseconds between two ticks, by how near the end is
let seen = 0, unsent = 0, beat = 0;     // the fuse burnt since the last report to the rules, and since the last tick

// Where the song is put on: about where a chorus is, so that it is in full swing at once.
const spot = t => t.clip.kind === 'demo' ? 0 : t.clip.chorus ?? (t.clip.length ? Math.min(Math.max(Math.round(t.clip.length * .26), 20), 75) : 45);
const span = (t, from) => t.clip.kind === 'demo' || !t.clip.length ? 60 : Math.max(15, Math.min(60, t.clip.length - (t.clip.at ?? 0) - from - 2));

function blast(ctx) {
  const S = ctx.state, p = S.result.by;
  ctx.stop(); ctx.sfx('miss'); ctx.haptic(400);
  ctx.flash(p, 'miss', 'Boom', `${ctx.names[p]} loses a life`, { ms: 1400, far: p === 1 });
  ctx.say(`Boom. ${ctx.names[p]} loses a life. It was ${S.log.at(-1).title}.`);
}
// Runs ten times a second. The fuse burns only while this song sounds and its titles are up.
function burn(ctx) {
  const S = ctx.state, s = ctx.sound(), now = Date.now(), dt = Math.min(now - seen, 1000);
  seen = now;
  if (S.phase !== 'hot' || !s.playing || s.index !== S.round) return;
  unsent += dt; beat += dt;
  const left = S.left - unsent, lv = level(left);
  if (beat >= GAP[lv]) { beat = 0; ctx.sfx('tick'); if (lv >= 2) ctx.haptic(lv > 2 ? 18 : 10); }
  if (unsent < 500 && left > 0 && lv === level(S.left)) return;
  const ms = unsent; unsent = 0;
  if (ctx.act(S.holder, { type: 'burn', ms, round: S.round }) && S.phase === 'reveal') blast(ctx);
}
export function enter(ctx) { seen = Date.now(); unsent = beat = 0; ctx.every(100, () => burn(ctx)); }

export const actions = {
  // The bomb. Its titles appear at the moment the music really sounds; a clip that ends starts again.
  play(ctx) {
    const S = ctx.state, round = S.round, s = ctx.sound();
    if ((S.phase !== 'cue' && S.phase !== 'hot') || s.starting || (s.playing && s.index === round)) return;
    const t = S.tracks[round], from = spot(t);
    ctx.play(round, span(t, from), { from,
      onstart: () => { if (ctx.act(0, { type: 'heard', round })) { unsent = 0; beat = GAP[0] - 250; } seen = Date.now(); },
      onend: () => { if (ctx.state.round === round) actions.play(ctx); } });
  },
  // Counts when the finger lands (data-now). Only the holder has titles.
  pick(ctx, el) {
    const p = Number(el.dataset.p), ms = unsent;
    if (!ctx.act(p, { type: 'pick', i: Number(el.dataset.i), ms })) return;
    unsent = 0;
    const S = ctx.state;
    if (S.phase === 'reveal') return blast(ctx);                         // the wrong title took the last of the fuse
    if (S.holder === p) { ctx.sfx('miss'); ctx.haptic(30); ctx.say('Wrong. The fuse got shorter.'); return; }
    ctx.stop(); ctx.sfx('pull', p); ctx.haptic(50);
    ctx.say(`Right. ${ctx.names[S.holder]} has the bomb.`);
    if (S.phase !== 'over') actions.play(ctx);                           // the next song starts at once, for the other player
  },
  skip(ctx) { ctx.stop(); if (ctx.act(0, { type: 'skip' })) ctx.toast('Song skipped'); },
  // The tap that ends the reveal also lights the next bomb.
  next(ctx) {
    if (ctx.state.phase !== 'reveal') return;
    ctx.stop();
    if (ctx.act(0, { type: 'next' }) && ctx.state.phase !== 'over') actions.play(ctx);
  },
};
