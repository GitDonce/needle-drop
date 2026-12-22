// Quick pick: a tug of war. A song plays and both halves show the same four titles. The first right tap pulls the
// record one step along the rope towards that player, a wrong tap locks that player out for the song.
// From the third song in a row a player pulls double. The number beside a name counts that player's pulls. Whoever pulls the record all the way to their own end wins.
import { norm, showTitle, secondNames } from '../match.js?v=202612222256-2c4352';
import { SONGS, songKey, ANIME } from '../songs.js?v=202612222256-2c4352';

/* ---------- rules: plain data in, plain data out, no browser ---------- */

export const options = [
  { key: 'goal', title: 'How long is the rope?', default: 5, hint: 'Pulls from the middle to your end. From three songs in a row you pull double.',
    choices: [{ value: 4, label: 'Short', small: '4 pulls' }, { value: 5, label: 'Medium', small: '5 pulls' }, { value: 7, label: 'Long', small: '7 pulls' }] },
];
export const songs = { first: 14, low: 6, more: 8, min: 2 };
export const ROLL = 3;      // from this many songs in a row a pull counts double
const NEAR = 12;            // distractors come from this many songs closest in year

const face = t => ({ title: showTitle(t.title), artist: t.anime?.[0] ?? t.artists.slice(0, 2).join(', ') });        // an anime song comes with its show
const shuffle = (list, rand) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

// Three wrong titles for the song at `index`: close in year, never by one of its artists, never the same title.
// They come from the game's own songs (the players' taste) and from the built-in list.
export function distractors(S, index, rand = Math.random) {
  const t = S.tracks[index], mine = new Set(secondNames(t).map(norm)), title = norm(showTitle(t.title));
  const seen = new Set([songKey(t)]), pool = [];
  const add = (c, handicap) => {
    const key = songKey(c);
    if (seen.has(key) || !Number.isFinite(c.year) || secondNames(c).some(a => mine.has(norm(a))) || norm(showTitle(c.title)) === title) return;
    seen.add(key); pool.push({ c, far: Math.abs(c.year - t.year) + handicap });
  };
  // A song that was already played is easy to rule out, so it counts as further away.
  S.tracks.forEach((c, i) => { if (i !== index) add(c, i < S.round ? 5 : -2); });
  // The demo tunes are a world of their own: pop songs beside them would give the answer away, so those only fill gaps.
  const own = t.clip?.kind === 'demo' && new Set(pool.map(x => norm(x.c.artists[0]))).size >= 3;
  if (!own) for (const c of t.anime ? ANIME : SONGS) add(c, 0);
  pool.sort((a, b) => a.far - b.far);
  const picked = [], artists = new Set(), titles = new Set([title]);
  // The same era: up to NEAR songs that are at most a few years further away than the third closest.
  const era = (pool[2]?.far ?? 0) + 6, near = Math.max(3, Math.min(NEAR, pool.findIndex(x => x.far > era) < 0 ? pool.length : pool.findIndex(x => x.far > era)));
  for (const { c } of [...shuffle(pool.slice(0, near), rand), ...pool.slice(near)]) {
    const artist = norm(secondNames(c)[0]), name = norm(showTitle(c.title));
    if (artists.has(artist) || titles.has(name)) continue;
    artists.add(artist); titles.add(name); picked.push(face(c));
    if (picked.length === 3) break;
  }
  return picked;
}

// Puts the four titles of the song on the table. Only what is shown is stored, plus where the right one is.
function deal(S, rand) {
  const right = face(S.tracks[S.round]), all = shuffle([right, ...distractors(S, S.round, rand)], rand);
  Object.assign(S, { phase: 'ready', opts: all, right: all.indexOf(right), wrong: [-1, -1], passed: [false, false], result: null });
}

export function newGame({ names, tracks, options }, rand = Math.random) {
  const S = { names, tracks, round: 0, phase: 'ready', goal: options.goal, rope: 0, won: [0, 0], streak: { p: -1, n: 0 },
    opts: [], right: 0, wrong: [-1, -1], passed: [false, false], result: null, done: false, log: [] };
  deal(S, rand);
  return S;
}

const out = (S, p) => S.wrong[p] >= 0 || S.passed[p];
export const winner = S => S.rope < 0 ? 0 : S.rope > 0 ? 1 : -1;     // the rope is negative on player 0's side

// The song is over: `by` won it, or nobody did.
function settle(S, by, why) {
  const t = S.tracks[S.round];
  let pull = 0;
  if (by !== null) {
    S.streak = { p: by, n: S.streak.p === by ? S.streak.n + 1 : 1 };
    const to = Math.max(-S.goal, Math.min(S.goal, S.rope + (by ? 1 : -1) * (S.streak.n >= ROLL ? 2 : 1)));
    pull = Math.abs(to - S.rope);
    S.rope = to;
    S.won[by] += pull;
  } else if (why !== 'skipped') S.streak = { p: -1, n: 0 };
  S.done = Math.abs(S.rope) >= S.goal;
  S.result = { by, pull, why };
  S.phase = 'reveal';
  S.log.push({ title: showTitle(t.title), artist: t.artists.join(', '), year: t.year,
    note: by === null ? why === 'skipped' ? 'skipped' : 'nobody' : pull > 1 ? 'double pull' : '', marks: [0, 1].map(q => q === by ? pull : 0) });
  return true;
}

// Who is still to answer after the other one passed: that player gets a few seconds (the shell counts them).
export const waiting = S => { const p = S.passed.indexOf(false); return S.phase === 'pick' && p >= 0 && S.passed[1 - p] && S.wrong[p] < 0 ? p : -1; };

export function apply(S, p, a, rand = Math.random) {
  if (a.round !== undefined && a.round !== S.round) return false;        // a tap or a callback that was meant for the song before
  if (p !== 0 && p !== 1) return false;
  switch (a.type) {
    case 'heard': if (S.phase !== 'ready') return false; S.phase = 'pick'; return true;     // the music sounds: the titles go live
    case 'pick':
      if (S.phase !== 'pick' || out(S, p) || !Number.isInteger(a.i) || !S.opts[a.i] || S.wrong[1 - p] === a.i) return false;
      if (a.i === S.right) return settle(S, p, 'won');
      S.wrong[p] = a.i;
      return out(S, 1 - p) ? settle(S, null, 'nobody') : true;
    case 'pass':
      if (S.phase !== 'pick' || S.wrong[p] >= 0) return false;
      S.passed[p] = !S.passed[p];
      return out(S, 0) && out(S, 1) ? settle(S, null, S.passed[1 - p] ? 'skipped' : 'nobody') : true;
    case 'skip': return (S.phase === 'ready' || S.phase === 'pick') && settle(S, null, 'skipped');     // the song will not play
    case 'next':
      if (S.phase !== 'reveal') return false;
      if (S.done || S.round + 1 >= S.tracks.length) { S.phase = 'over'; return true; }       // also ends when the songs run out
      S.round++; deal(S, rand);
      return true;
  }
  return false;
}

// A better year arrived. Nothing here is judged by the year, so it is only stored.
// While nobody may know the song, a Skip button is on the table.
export const stuck = S => S.phase === 'ready' || S.phase === 'pick';

export function setYear(S, index, year) {
  const t = S.tracks[index];
  if (!t || t.year === year) return false;
  t.year = year;
  if (S.log[index]) S.log[index].year = year;
  return true;
}

/* ---------- screens ---------- */

function rail(ctx) {
  const { html, parts, state: S } = ctx, reveal = S.phase === 'reveal', s = ctx.sound();
  const steps = Array.from({ length: 2 * S.goal - 1 }, (_, i) => i - S.goal + 1);
  return html`<div class="quick-rail" style="--pos:${S.rope / S.goal}">
    <i class="quick-rope"></i>
    ${steps.map(k => html`<i class="quick-knot ${k ? '' : 'quick-mid'}" style="--k:${k / S.goal}"></i>`)}
    ${[1, 0].map(p => html`<i class="quick-home quick-home${p} ${S.done && winner(S) === p ? 'quick-in' : ''}"></i>`)}
    <div class="quick-puck" data-key="puck">${parts.record({ m: reveal ? 'next' : 'play', small: '', inviting: !reveal, label: reveal ? 'Next song' : 'Play the song', ring: !reveal })}
      ${!reveal && !s.playing && !s.starting && !s.warming && html`<i class="quick-go"></i>`}</div></div>`;
}

export function screen(ctx) {
  const { html, parts, state: S, names } = ctx;
  if (S.phase === 'over') {
    const win = winner(S);
    return parts.over({ win, scores: S.won, songs: S.log, extra: html`<div class="quick-final">
      <p>${S.done ? `${names[win]} pulled the record all the way.` : win < 0 ? 'The songs ran out with the record in the middle.' : `The songs ran out with the record on ${names[win]}'s side.`}</p>
      <div class="quick-line" style="--pos:${S.rope / S.goal}" aria-hidden="true"><i class="p0"></i><i class="p1"></i><b>${parts.disc({})}</b></div></div>` });
  }
  const t = S.tracks[S.round], r = S.result, s = ctx.sound(), gone = p => S.wrong[p] >= 0 || S.passed[p];
  const say = p => {
    const other = names[1 - p];
    if (S.phase === 'ready') return s.starting ? 'Dropping the needle' : s.warming ? 'Getting Spotify ready' : s.playing ? 'Listen' : 'Tap the record to play';
    if (S.phase === 'reveal') return r.by === p ? S.done ? 'You pulled it all the way' : r.pull > 1 ? 'Yours, and a double pull' : 'Yours. One pull' : r.by !== null ? `${other} was first` : r.why === 'skipped' ? 'Skipped' : 'Nobody got it';
    if (S.wrong[p] >= 0) return 'Wrong. You sit this one out';
    if (S.passed[p]) return html`Skips in ${ctx.hurry}`;
    return S.wrong[1 - p] >= 0 ? `${other} is out. Take your time` : S.passed[1 - p] ? html`${other} passed. ${ctx.hurry} seconds left` : 'Which song is it?';
  };
  const titles = p => html`<div class="quick-opts ${S.wrong[p] >= 0 ? 'quick-shake' : ''}" data-key="opts${p}-${S.round}">${S.opts.map((o, i) => {
    const no = S.wrong[0] === i || S.wrong[1] === i;
    return html`<button class="quick-opt ${no ? 'quick-no' : ''}" data-key="o${p}-${i}" data-m="pick" data-p="${p}" data-i="${i}" data-now ${(no || gone(p)) && html`disabled`}><b class="${o.title.length > 24 ? 'long' : ''}">${o.title}</b><small>${o.artist}</small></button>`;
  })}</div>`;
  const waiting = p => html`<div class="quick-wait" data-key="wait${p}">${S.round ? [0, 1, 2, 3].map(() => html`<i></i>`) : html`<b class="ready">Get ready</b>
    <p>Four titles, one song. The first right tap pulls the record your way.</p><p>A wrong tap locks you out.</p>`}</div>`;
  const cover = parts.cover(t);
  const answer = p => html`<div class="quick-answer ${r.by === p ? 'quick-mine' : ''}" data-key="answer${p}-${S.round}">
    <div class="quick-card">${cover ? html`<img src="${cover}" alt="">` : html`<span class="quick-disc">${parts.disc({})}</span>`}
      <div><b class="${showTitle(t.title).length > 30 ? 'long' : ''}">${showTitle(t.title)}</b><span><i>${t.year}</i>${t.artists.join(', ')}</span></div></div>
    <button class="btn big quick-next" data-m="next">${S.done || ctx.left < 1 ? 'See who won' : 'Next song'}</button></div>`;
  const half = p => html`<section class="half p${p} quick-half ${S.phase === 'pick' && gone(p) ? 'quick-out' : ''}" data-key="half${p}" aria-label="${names[p]}">
    <p class="quick-say" data-key="say${p}">${say(p)}</p>
    ${S.phase === 'ready' ? waiting(p) : S.phase === 'reveal' ? answer(p) : titles(p)}
    ${parts.who(p, S.won[p], html`${S.streak.p === p && S.streak.n >= ROLL - 1 && S.phase !== 'reveal' && html`<i class="quick-roll" data-key="roll${p}">double next</i>`}
      ${S.phase === 'pick' && S.wrong[p] < 0 && html`<button class="btn small quick-pass" data-key="pass${p}" data-m="pass" data-p="${p}" data-now>${S.passed[p] ? 'Undo' : 'Pass'}</button>`}`)}</section>`;
  return html`<main class="table quick quick-${S.phase}">${parts.upright}${half(1)}${half(0)}${rail(ctx)}
    <div class="quick-seam">${parts.menu}</div>
    ${parts.trouble({ again: S.phase === 'reveal' ? 'next' : 'play', skip: S.phase === 'reveal' ? '' : 'skip' })}</main>`;
}

/* ---------- taps ---------- */

// Both halves have a "Next song" button where the titles of the next song will be. The second player's tap on their own
// button must not land on a title, so after that tap the titles stay away for a moment, for both players alike.
const HOLD = 1200;
let liveAt = 0;                                   // when the titles of the song that Next started may appear
const passedAt = [0, 0];                          // when each player last passed

export const actions = {
  // The record. The titles appear on both halves at the moment the music really sounds.
  play(ctx) {
    const S = ctx.state, round = S.round;
    if (S.phase !== 'ready' && S.phase !== 'pick') return;
    if (ctx.sound().playing) return;
    ctx.playOn(round, { onstart: () => {
      const wait = liveAt - Date.now(), live = () => ctx.act(0, { type: 'heard', round });
      if (wait > 0 && wait <= HOLD) ctx.after(wait, live); else live();
    } });
  },
  // Counts when the finger lands (data-now). The rules take the taps one after the other, so the first right one wins.
  pick(ctx, el) {
    const p = Number(el.dataset.p);
    if (!ctx.act(p, { type: 'pick', i: Number(el.dataset.i) })) return;
    const S = ctx.state, r = S.result, names = ctx.names;
    if (S.phase !== 'reveal') { ctx.sfx('miss'); ctx.haptic(25); ctx.say(`${names[p]} is out.`); return; }      // no stamp: the other player goes on
    if (r.by === null) { ctx.sfx('miss'); ctx.haptic(25); ctx.say(`Nobody got it. It was ${S.log.at(-1).title}.`); return; }
    ctx.sfx('hit'); ctx.haptic(60);
    ctx.flash(p, 'hit', S.done ? 'Won' : 'Yes', r.pull > 1 ? 'Double pull' : 'Pull', { far: p === 1 });
    ctx.say(`${names[p]} got it: ${S.log.at(-1).title}.`);
    ctx.after(1050, () => {                                             // the record slides when the stamp lifts
      ctx.sfx('pull'); ctx.haptic(30);
      if (S.done) ctx.confetti('.quick-puck', ctx.tints[p]);
    });
  },
  pass(ctx, el) {
    // Pass turns into Undo under the same finger: the second tap of a double tap must not take the pass back.
    const p = Number(el.dataset.p), undo = ctx.state.passed[p];
    if (undo && Date.now() - passedAt[p] < 450) return;
    if (!ctx.act(p, { type: 'pass' })) return;
    if (!undo) passedAt[p] = Date.now();
    ctx.sfx('tick');
    if (ctx.state.phase === 'reveal') ctx.say(`${ctx.state.result.why === 'skipped' ? 'Skipped' : 'Nobody got it'}. It was ${ctx.state.log.at(-1).title}.`);
  },
  timeup(ctx, p) { if (ctx.act(p, { type: 'pass' })) { ctx.sfx('tick'); ctx.say(`Skipped. It was ${ctx.state.log.at(-1).title}.`); } },
  skip(ctx) { ctx.stop(); ctx.act(0, { type: 'skip' }); },
  // The tap that ends the reveal also starts the next song: sound may only start from a tap.
  next(ctx) {
    if (ctx.state.phase !== 'reveal') return;
    ctx.stop();
    if (!ctx.act(0, { type: 'next' })) return;
    if (ctx.state.phase !== 'over') { liveAt = Date.now() + HOLD; actions.play(ctx); }      // the shell cheers at the end
  },
};
