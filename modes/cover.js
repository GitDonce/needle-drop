// Blurry cover: the album cover lies in the middle as a few huge pixels and gets sharper in five steps while the song plays.
// Whoever knows it slams their half: picture and song freeze and that player picks from four titles. The earlier, the more points.
// A wrong pick, or none in time, locks that player out and it goes on for the other alone.
import { showTitle } from '../match.js?v=202612222256-2c4352';
import { distractors } from './quick.js?v=202612222256-2c4352';

/* ---------- rules: plain data in, plain data out, no browser ---------- */

export const options = [
  { key: 'goal', title: 'First to?', default: 15, hint: 'A blurry cover is worth 5 points, a clear one 1.',
    choices: [{ value: 10, label: '10', small: 'quick' }, { value: 15, label: '15', small: 'points' }, { value: 25, label: '25', small: 'long' }] },
];
export const songs = { first: 14, low: 6, more: 8, min: 2 };
export const STEPS = [4, 6, 8, 12, 24];       // the cover is this many pixels wide, step by step
export const STEP_SECS = 5;                   // a step lasts this long, so the cover is clear after 20 seconds. Then the song plays until somebody knows it or both pass
export const THINK = 6;                       // seconds to pick a title after a slam
export const points = step => STEPS.length - step;

const face = t => ({ title: showTitle(t.title), artist: t.anime?.[0] ?? t.artists.slice(0, 2).join(', ') });      // an anime song comes with its show
const shuffle = (list, rand) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};
// A song without a cover is left out, unless the covers are drawn by the game (demo tunes, or covers that do not load).
const usable = (S, t) => !!t && (!!t.cover || S.drawn);
export const nextUp = (S, from = S.round + 1) => { for (let i = from; i < S.tracks.length; i++) if (usable(S, S.tracks[i])) return i; return -1; };
export const winner = S => S.scores[0] === S.scores[1] ? -1 : S.scores[0] > S.scores[1] ? 0 : 1;
const out = (S, p) => S.out[p] || S.passed[p];

// Puts the song at `index` on the table: four titles, the cover at its blurriest. Only what is shown is stored, plus where the right one is.
function deal(S, index, rand) {
  S.round = index;
  const t = S.tracks[index], right = face(t), all = shuffle([right, ...distractors(S, index, rand)], rand);
  Object.assign(S, { phase: 'ready', opts: all, right: all.indexOf(right), wrong: [], step: 0, at: 0, by: null,
    out: [false, false], passed: [false, false], result: null, art: !t.cover });
}

export function newGame({ names, tracks, options }, rand = Math.random) {
  const S = { names, tracks, round: 0, phase: 'ready', goal: options.goal, scores: [0, 0], drawn: tracks.filter(t => t.cover).length < 3,
    opts: [], right: 0, wrong: [], step: 0, at: 0, by: null, buzz: 0, out: [false, false], passed: [false, false], result: null, art: false,
    fails: 0, done: false, log: [] };
  const first = nextUp(S, 0);
  deal(S, first < 0 ? 0 : first, rand);
  return S;
}

// The song is over: `by` got it, or nobody did.
function settle(S, by, why) {
  const t = S.tracks[S.round], pts = by === null ? 0 : points(S.step);
  if (by !== null) S.scores[by] += pts;
  S.done = Math.max(...S.scores) >= S.goal;
  Object.assign(S, { result: { by, pts, why }, by: null, phase: 'reveal' });
  S.log.push({ i: S.round, title: showTitle(t.title), artist: t.artists.join(', '), year: t.year,
    note: by === null ? why === 'skipped' ? 'skipped' : 'nobody' : '', marks: [0, 1].map(q => q === by ? pts : 0) });
  return true;
}
// A wrong title, or none in time: that player is out and it goes on for the other alone.
function lockOut(S, p) {
  S.out[p] = true; S.by = null;
  if (out(S, 1 - p)) return settle(S, null, 'nobody');
  S.phase = 'look';
  return true;
}

// Who is still to answer after the other one passed: that player gets a few seconds (the shell counts them).
export const waiting = S => { const p = S.passed.indexOf(false); return S.phase === 'look' && p >= 0 && S.passed[1 - p] && !S.out[p] ? p : -1; };

export function apply(S, p, a, rand = Math.random) {
  if (a.round !== undefined && a.round !== S.round) return false;        // a tap or a callback that was meant for the song before
  if (p !== 0 && p !== 1) return false;
  switch (a.type) {
    case 'heard': if (S.phase !== 'ready') return false; S.phase = 'look'; S.fails = 0; return true;      // the music sounds: the cover shows
    case 'step':                                                         // the cover got one step sharper
      if (S.phase !== 'look' || a.step !== S.step + 1 || a.step >= STEPS.length) return false;
      S.step = a.step; S.at = Math.max(S.at, a.step * STEP_SECS);
      return true;
    case 'buzz':
      if (S.phase !== 'look' || out(S, p)) return false;
      if (Number.isFinite(a.at)) S.at = Math.max(S.at, a.at);      // where the song froze
      Object.assign(S, { by: p, phase: 'pick', buzz: S.buzz + 1 });
      return true;
    case 'pick':
      if (S.phase !== 'pick' || p !== S.by || !Number.isInteger(a.i) || !S.opts[a.i] || S.wrong.includes(a.i)) return false;
      if (a.i === S.right) return settle(S, p, 'won');
      S.wrong.push(a.i);
      return lockOut(S, p);
    case 'late': return S.phase === 'pick' && a.buzz === S.buzz && lockOut(S, S.by);       // the six seconds are over
    case 'pass':
      if (S.phase !== 'look' || S.out[p]) return false;
      S.passed[p] = !S.passed[p];
      return out(S, 0) && out(S, 1) ? settle(S, null, S.passed[1 - p] ? 'skipped' : 'nobody') : true;
    case 'skip': return (S.phase === 'ready' || S.phase === 'look') && settle(S, null, 'skipped');      // the song will not play
    case 'nocover': {                                                    // the picture did not load: on to the next song, without a word
      if (S.phase !== 'ready' || S.art) return false;
      S.fails++;
      if (S.fails >= 2) S.drawn = true;                                  // no pictures at all today: the game draws its own
      if (S.drawn) { S.art = true; return true; }
      const i = nextUp(S);
      if (i < 0) { S.phase = 'over'; return true; }
      deal(S, i, rand);
      return true;
    }
    case 'next': {
      if (S.phase !== 'reveal') return false;
      const i = nextUp(S);
      if (S.done || i < 0) { S.phase = 'over'; return true; }             // also ends when the songs run out
      deal(S, i, rand);
      return true;
    }
  }
  return false;
}

// A better year arrived. Nothing here is judged by the year, so it is only stored.
// While nobody may know the song, a Skip button is on the table.
export const stuck = S => S.phase === 'ready' || S.phase === 'look';

export function setYear(S, index, year) {
  const t = S.tracks[index];
  if (!t || t.year === year) return false;
  t.year = year;
  const row = S.log.find(l => l.i === index);
  if (row) row.year = year;
  return true;
}

/* ---------- screens ---------- */

export function screen(ctx) {
  const { html, parts, state: S, names } = ctx;
  if (S.phase === 'over') {
    const win = winner(S);
    return parts.over({ win, scores: S.scores, songs: S.log, extra: !S.done && html`<p class="cover-ran">The songs ran out${win < 0 ? '.' : `, ${names[win]} is ahead.`}</p>` });
  }
  const t = S.tracks[S.round], r = S.result, s = ctx.sound();
  if (S.phase === 'reveal') return html`<main class="reveal cover-reveal" data-key="reveal${S.round}">
    <div class="sleeve-wrap">${parts.menu}${parts.sleeve(t)}</div>
    <div class="sheet"><p class="cover-line ${r.by === null ? '' : `cover-by${r.by}`}">${r.by !== null ? html`<b>+${r.pts}</b> ${names[r.by]} got it` : r.why === 'skipped' ? 'Skipped' : 'Nobody got it'}</p>
      ${parts.answer(t)}
      <div class="cover-scores">${[0, 1].map(p => html`<span class="p${p}"><i>${names[p]}</i><b>${S.scores[p]}</b></span>`)}<small>to ${S.goal}</small></div>
      <div class="row tools">${parts.fixYear(S.round)}</div></div>
    <footer class="bar"><button class="btn big" data-m="next">${S.done || nextUp(S) < 0 ? 'See who won' : 'Next song'}</button></footer></main>`;

  const quiet = !s.playing, pts = points(S.step);
  const say = p => {
    const other = names[1 - p];
    if (S.phase === 'ready') return s.starting ? 'Dropping the needle' : s.warming ? 'Getting Spotify ready' : ctx.local.loading ? 'Getting the cover' : 'Tap the record to play';
    if (S.phase === 'pick') return S.by === p ? 'Which song is it?' : `${other} is picking`;
    if (S.out[p]) return 'Wrong. You sit this one out';
    if (S.passed[p]) return html`Skips in ${ctx.hurry}`;
    if (quiet && !s.starting) return 'Tap the record to go on';
    return S.out[1 - p] ? `${other} is out. Take your time` : S.passed[1 - p] ? html`${other} passed. ${ctx.hurry} seconds left` : 'Slam when you know it';
  };
  const intro = p => html`<div class="cover-wait" data-key="wait${p}">${S.log.length ? html`<i></i>` : html`<b class="ready">Get ready</b>
    <p>The cover clears up while the song plays. Slam your side when you know it.</p><p>Early is worth more: 5 points down to 1.</p>`}</div>`;
  const buzzer = p => html`<button class="cover-buzz" data-key="buzz${p}" data-m="buzz" data-p="${p}" data-now ${(S.phase !== 'look' || S.out[p] || S.passed[p]) && html`disabled`}>
    <b>I know it</b><span class="cover-pts" data-key="pts${S.step}"><i>${pts}</i>${pts === 1 ? 'point' : 'points'}</span></button>`;
  const titles = p => html`<div class="cover-opts" data-key="opts${p}-${S.buzz}">${S.opts.map((o, i) => html`<button class="cover-opt ${S.wrong.includes(i) ? 'cover-no' : ''}" data-key="o${i}"
      data-m="pick" data-p="${p}" data-i="${i}" data-now ${S.wrong.includes(i) && html`disabled`}><b class="${o.title.length > 22 ? 'long' : ''}">${o.title}</b><small>${o.artist}</small></button>`)}</div>
    <i class="cover-clock" data-key="clock${S.buzz}" style="--span:${ctx.local.span ?? THINK * 1000}ms"></i>`;
  const half = p => html`<section class="half p${p} cover-half ${S.phase === 'look' && (S.out[p] || S.passed[p]) ? 'cover-out' : ''} ${S.phase === 'pick' && S.by !== p ? 'cover-hold' : ''}" data-key="half${p}" aria-label="${names[p]}">
    <p class="cover-say" data-key="say${p}">${say(p)}</p>
    ${S.phase === 'ready' ? intro(p) : S.phase === 'pick' && S.by === p ? titles(p) : buzzer(p)}
    ${parts.who(p, S.scores[p], S.phase === 'look' && !S.out[p] && html`<button class="btn small cover-pass" data-key="pass${p}" data-m="pass" data-p="${p}" data-now>${S.passed[p] ? 'Undo' : 'Pass'}</button>`)}</section>`;
  return html`<main class="table cover cover-${S.phase} ${quiet ? 'cover-quiet' : ''}">${parts.upright}${half(1)}
    <div class="cover-stage" data-key="stage">${parts.menu}
      <div class="cover-turn" data-key="turn${S.round}"><canvas class="cover-art" data-key="art" width="${STEPS.at(-1)}" height="${STEPS.at(-1)}" aria-hidden="true"></canvas></div>
      ${S.phase !== 'pick' && quiet && html`<div class="cover-rec" data-key="rec">${parts.record({ small: S.phase === 'ready' ? 'Play' : 'Go on', inviting: true })}</div>`}
      <div class="cover-pips" aria-hidden="true">${STEPS.map((_, i) => html`<i class="${i < S.step ? 'cover-spent' : i === S.step ? 'cover-now' : ''}"></i>`)}</div></div>
    ${half(0)}${parts.trouble({ again: 'play', skip: 'skip' })}</main>`;
}

/* ---------- the picture: never an image in the page, only a canvas of 24 by 24 points ---------- */

const FINE = STEPS.at(-1), BIG = FINE * 4;
const art = new Map();                            // address or title -> { ok: null while loading, px: FINE x FINE colours, wait }
const sheet = () => Object.assign(document.createElement('canvas'), { width: BIG, height: BIG });
// All that is kept of a picture: FINE x FINE colours. Nothing sharper than the last step is ever in memory.
function shrink(canvas) {
  const data = canvas.getContext('2d').getImageData(0, 0, BIG, BIG).data, k = BIG / FINE, px = new Uint8ClampedArray(FINE * FINE * 3);
  for (let y = 0; y < FINE; y++) for (let x = 0; x < FINE; x++) {
    const sum = [0, 0, 0];
    for (let v = 0; v < k; v++) for (let u = 0; u < k; u++) { const at = ((y * k + v) * BIG + x * k + u) * 4; sum[0] += data[at]; sum[1] += data[at + 1]; sum[2] += data[at + 2]; }
    px.set(sum.map(n => n / (k * k)), (y * FINE + x) * 3);
  }
  return px;
}
// A cover of the game's own for a song that has none: colours and shapes from the title, and its first letter.
function drawn(title) {
  let h = 2166136261;
  for (const c of title) h = Math.imul(h ^ c.codePointAt(0), 16777619) >>> 0;
  const rnd = () => { h = Math.imul(h ^ h >>> 15, 2246822519) + 0x9e3779b9 >>> 0; return h / 2 ** 32; };
  const c = sheet(), g = c.getContext('2d'), hue = Math.floor(rnd() * 360), tint = (turn, light, sat = 78) => `hsl(${(hue + turn) % 360} ${sat}% ${light}%)`;
  g.fillStyle = tint(0, 46); g.fillRect(0, 0, BIG, BIG);
  const bands = 2 + title.length % 4, lean = rnd() < .5;
  g.fillStyle = tint(40, 62);
  for (let i = 0; i < bands; i += 2) lean ? g.fillRect(i * BIG / bands, 0, BIG / bands, BIG) : g.fillRect(0, i * BIG / bands, BIG, BIG / bands);
  g.fillStyle = tint(180, 58, 90);
  g.beginPath(); g.arc(BIG * (.25 + rnd() * .5), BIG * (.25 + rnd() * .5), BIG * (.2 + rnd() * .14), 0, 7); g.fill();
  g.fillStyle = tint(250, 24);
  g.beginPath(); const x = rnd() * BIG, y = rnd() * BIG; g.moveTo(x, y); g.lineTo(x + BIG * .5, y + BIG * .12); g.lineTo(x + BIG * .1, y + BIG * .5); g.fill();
  g.font = `900 ${BIG * .7}px "Arial Black", Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = BIG * .08; g.strokeStyle = tint(250, 12); g.fillStyle = '#fff';
  const letter = [...showTitle(title)].find(ch => /[\p{L}\p{N}]/u.test(ch))?.toUpperCase() ?? '?';
  g.strokeText(letter, BIG / 2, BIG * .54); g.fillText(letter, BIG / 2, BIG * .54);
  return c;
}
// The picture of the song at `index`, loading it when it is new. Loaded ahead, so that a song starts at once.
function sleeve(ctx, index) {
  const S = ctx.state, t = S.tracks[index];
  if (!t) return null;
  const own = !t.cover || (index === S.round && S.art), key = own ? `title ${t.title}` : t.cover;
  let e = art.get(key);
  if (e) return e;
  e = { ok: null, px: null, wait: null };
  art.set(key, e);
  if (own) { e.px = shrink(drawn(t.title)); e.ok = true; e.wait = Promise.resolve(); return e; }
  e.wait = new Promise(done => {
    const url = ctx.parts.cover(t), img = new Image(), end = ok => { if (e.ok === null) { e.ok = ok; done(); } };
    e.fail = () => end(false);
    if (!url) return end(false);
    img.crossOrigin = 'anonymous';                // without this the canvas could not be read, and so not be made blurry
    img.onload = () => {
      try { const c = sheet(), g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(img, 0, 0, BIG, BIG); e.px = shrink(c); end(true); } catch { end(false); }
    };
    img.onerror = () => end(false);
    img.src = url;
  });
  return e;
}
const ahead = ctx => { let i = ctx.state.round; for (let n = 0; n < 2 && (i = nextUp(ctx.state, i + 1)) >= 0; n++) sleeve(ctx, i); };

// Draws the cover as big pixels. Once per step: the canvas remembers what it shows.
function paint(ctx) {
  const S = ctx.state, el = document.querySelector('.cover-art');
  if (!el || S.phase === 'reveal' || S.phase === 'over') return;
  const key = `${S.round} ${S.step} ${S.art}`, e = sleeve(ctx, S.round);
  if (el.shown === key || !e?.px) return;
  const n = STEPS[S.step], k = FINE / n, g = el.getContext('2d');
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const sum = [0, 0, 0];
    for (let v = 0; v < k; v++) for (let u = 0; u < k; u++) { const at = ((y * k + v) * FINE + x * k + u) * 3; sum[0] += e.px[at]; sum[1] += e.px[at + 1]; sum[2] += e.px[at + 2]; }
    g.fillStyle = `rgb(${sum.map(c => Math.round(c / (k * k))).join()})`;
    g.fillRect(x * k, y * k, k, k);
  }
  el.shown = key;
}

/* ---------- taps ---------- */

let touched = false;                              // a finger was on the glass since the page opened: sound may start by itself
const passedAt = [0, 0];                          // when each player last passed
const IMAGE_WAIT = 5000;

// Starts or carries on the song on the table, once its picture is there.
function begin(ctx) {
  const S = ctx.state, round = S.round;
  if (S.phase !== 'ready' && S.phase !== 'look') return;
  const e = sleeve(ctx, round), s = ctx.sound();
  if (s.playing || s.starting) return;
  if (e.ok === false) {                           // no picture: the next song, without a word
    if (ctx.act(0, { type: 'nocover', round })) { ahead(ctx); begin(ctx); }
    return;
  }
  if (e.ok === null) {
    if (ctx.local.loading === round) return;
    ctx.local.loading = round; ctx.update();
    const go = () => { if (ctx.alive && ctx.local.loading === round) { delete ctx.local.loading; ctx.update(); begin(ctx); } };
    ctx.after(IMAGE_WAIT, () => { e.fail?.(); go(); });
    e.wait.then(go);
    return;
  }
  const from = S.phase === 'look' ? S.at : 0;
  ctx.playOn(round, { from, onstart: () => { ctx.act(0, { type: 'heard', round }); paint(ctx); } });
}
// A player is out. The song goes on for the other one, or it is over.
function missed(ctx, p) {
  const S = ctx.state;
  ctx.sfx('miss'); ctx.haptic(25);
  delete ctx.local.until; delete ctx.local.span;
  if (S.phase === 'look') { ctx.say(`${ctx.names[p]} is out.`); if (touched) begin(ctx); else ctx.update(); }
  else ctx.say(`Nobody got it. It was ${S.log.at(-1).title}.`);
}
// The time to pick a title runs from now.
function think(ctx, ms) {
  const S = ctx.state, { round, buzz, by } = S;
  ctx.local.until = Date.now() + ms; ctx.local.span = ms; ctx.update();
  ctx.after(ms, () => { if (ctx.act(by, { type: 'late', round, buzz })) missed(ctx, by); });
}
// Every tenth of a second: is the cover due for its next step? Counted in seconds of the song that were heard, never in time on the clock.
function tick(ctx) {
  const S = ctx.state, s = ctx.sound();
  if (S.phase === 'look' && s.playing && s.index === S.round) {
    const step = Math.min(STEPS.length - 1, Math.floor(s.at / STEP_SECS));
    if (step > S.step && ctx.act(0, { type: 'step', round: S.round, step: S.step + 1 })) ctx.sfx('tick');
  }
  paint(ctx);
}

export function enter(ctx) {
  const S = ctx.state;
  delete ctx.local.loading;
  ctx.every(100, () => tick(ctx));
  if (S.phase === 'over') return;
  sleeve(ctx, S.round); ahead(ctx);
  if (S.phase === 'pick') think(ctx, Math.max(0, Math.min(THINK * 1000, (ctx.local.until ?? 0) - Date.now())));      // a reload while picking
}

export const actions = {
  // The record: the first song, and going on after a reload or when the music failed.
  play(ctx) { touched = true; begin(ctx); },
  // Counts when the finger lands (data-now). The rules take the taps one after the other, so the first slam wins.
  buzz(ctx, el) {
    const p = Number(el.dataset.p), s = ctx.sound(), S = ctx.state;
    touched = true;
    if (!ctx.act(p, { type: 'buzz', at: s.playing && s.index === S.round ? s.at : S.at })) return;
    ctx.stop(); ctx.sfx('buzz', p); ctx.haptic(40);
    ctx.say(`${ctx.names[p]} knows it.`);
    think(ctx, THINK * 1000 + 450);               // the titles react 450 ms after they appear
  },
  pick(ctx, el) {
    const p = Number(el.dataset.p);
    touched = true;
    if (!ctx.act(p, { type: 'pick', i: Number(el.dataset.i) })) return;
    const S = ctx.state, r = S.result;
    if (S.phase !== 'reveal' || r.by !== p) return missed(ctx, p);
    delete ctx.local.until; delete ctx.local.span;
    ctx.sfx('hit'); ctx.haptic(60);
    ctx.flash(p, 'hit', S.done ? 'Won' : 'Yes', `+${r.pts}`, { far: p === 1 });
    ctx.say(`${ctx.names[p]} got it: ${S.log.at(-1).title}.`);
  },
  pass(ctx, el) {
    // Pass turns into Undo under the same finger: the second tap of a double tap must not take the pass back.
    const p = Number(el.dataset.p), undo = ctx.state.passed[p];
    touched = true;
    if (undo && Date.now() - passedAt[p] < 450) return;
    if (!ctx.act(p, { type: 'pass' })) return;
    if (!undo) passedAt[p] = Date.now();
    ctx.sfx('tick');
    if (ctx.state.phase !== 'reveal') return;
    ctx.stop();
    if (ctx.state.result.why === 'skipped') ctx.toast('Song skipped');
    ctx.say(`${ctx.state.result.why === 'skipped' ? 'Skipped' : 'Nobody got it'}. It was ${ctx.state.log.at(-1).title}.`);
  },
  timeup(ctx, p) { if (ctx.act(p, { type: 'pass' })) { ctx.stop(); ctx.sfx('tick'); ctx.say(`Skipped. It was ${ctx.state.log.at(-1).title}.`); } },
  skip(ctx) { ctx.stop(); if (ctx.act(0, { type: 'skip' })) ctx.toast('Song skipped'); },
  // The tap that ends the reveal also starts the next song.
  next(ctx) {
    touched = true;
    if (ctx.state.phase !== 'reveal') return;
    ctx.stop();
    if (!ctx.act(0, { type: 'next' }) || ctx.state.phase === 'over') return;      // the shell cheers at the end
    ahead(ctx); begin(ctx);
  },
};
