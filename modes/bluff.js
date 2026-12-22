// Bluff: each song one player is the liar, in turn. The liar lifts the phone, holds a button and sees the real song and two
// false ones, picks which one to claim (the truth is a choice too) and lays the phone back. The song plays from its middle and
// the other player says "True" or "Lie". Fooled: the liar scores 2, or 3 for a lie that was believed. Seen through: the other
// scores 2, and after a caught lie may name the real song among the two that are left for 1 more. First to 10.
import { showTitle } from '../match.js?v=202612222224-d12fd4';
import { distractors } from './quick.js?v=202612222224-d12fd4';

/* ---------- rules: plain data in, plain data out, no browser ---------- */

export const songs = { first: 10, low: 4, more: 6, min: 3 };
export const GOAL = 10;     // points to win
export const CLIP = 15;     // at least this much of the song follows where it starts

const face = t => ({ title: showTitle(t.title), artist: t.anime?.[0] ?? t.artists.slice(0, 2).join(', ') });      // an anime song comes with its show
const shuffle = (list, rand) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};
// Where the clip starts: in the middle of the song, where the name is not sung in the first second.
export function spot(track, rand = Math.random) {
  const length = track.clip?.kind === 'demo' ? 60 : track.clip?.length > 0 ? track.clip.length : 180;
  return Math.max(0, Math.round(Math.min(length - CLIP - 10, length * (.3 + .25 * rand()))));
}

// Puts the next song in the liar's hand: the real one and two false ones, mixed. Only what is shown is stored.
function deal(S, rand) {
  const t = S.tracks[S.round], real = face(t), all = shuffle([real, ...distractors(S, S.round, rand).slice(0, 2)], rand);
  Object.assign(S, { phase: 'peek', opts: all, real: all.indexOf(real), claim: -1, from: spot(t, rand), result: null });
}

export function newGame({ names, tracks }, rand = Math.random) {
  const S = { names, tracks, round: 0, phase: 'peek', goal: GOAL, scores: [0, 0], liar: 0, opts: [], real: 0, claim: -1, from: 0, result: null, log: [] };
  deal(S, rand);
  return S;
}

export const winner = S => S.scores[0] === S.scores[1] ? -1 : S.scores[0] > S.scores[1] ? 0 : 1;
const NOTES = { caught: 'lie caught', fooled: 'lie believed', trusted: 'truth', doubted: 'truth, not believed', skipped: 'skipped' };

// The song is over. `kind` says how, `got` the points of the two players.
function settle(S, kind, got = [0, 0], bonus = null) {
  const t = S.tracks[S.round];
  S.result = { kind, liar: S.liar, got, bonus, claim: S.claim };
  S.phase = 'reveal';
  S.log.push({ title: showTitle(t.title), artist: t.artists.join(', '), year: t.year, note: NOTES[kind], marks: got });
  return true;
}

export function apply(S, p, a, rand = Math.random) {
  if (a.round !== undefined && a.round !== S.round) return false;        // a tap or a callback that was meant for the song before
  if (p !== 0 && p !== 1) return false;
  const other = 1 - S.liar, lied = S.claim !== S.real, give = (who, n) => { S.scores[who] += n; return [0, 1].map(q => q === who ? n : 0); };
  switch (a.type) {
    case 'claim':                                                        // the liar says which song it is
      if (S.phase !== 'peek' || p !== S.liar || !Number.isInteger(a.i) || !S.opts[a.i]) return false;
      S.claim = a.i; S.phase = 'ready';
      return true;
    case 'heard': if (S.phase !== 'ready') return false; S.phase = 'guess'; return true;     // the music sounds: True and Lie go live
    case 'say':                                                          // the other player: true or lie?
      if (S.phase !== 'guess' || p !== other || typeof a.lie !== 'boolean') return false;
      if (a.lie !== lied) return settle(S, lied ? 'fooled' : 'doubted', give(S.liar, lied ? 3 : 2));
      if (!lied) return settle(S, 'trusted', give(other, 2));
      S.scores[other] += 2;
      if (S.opts.length < 3) return settle(S, 'caught', [0, 1].map(q => q === other ? 2 : 0));
      S.phase = 'bonus';                                                 // a caught lie: which of the other two is it?
      return true;
    case 'bonus': {
      if (S.phase !== 'bonus' || p !== other || !Number.isInteger(a.i) || !S.opts[a.i] || a.i === S.claim) return false;
      const right = a.i === S.real;
      if (right) S.scores[other] += 1;
      return settle(S, 'caught', [0, 1].map(q => q === other ? right ? 3 : 2 : 0), right);
    }
    case 'skip': return S.phase === 'ready' && settle(S, 'skipped');     // the song will not play
    case 'next':
      if (S.phase !== 'reveal') return false;
      if (Math.max(...S.scores) >= S.goal || S.round + 1 >= S.tracks.length) { S.phase = 'over'; return true; }       // also ends when the songs run out
      if (S.result.kind !== 'skipped') S.liar = 1 - S.liar;              // after a skip the same player lies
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

let peeking = false;              // the liar's finger is on the button. Never saved: after a reload the secret is hidden.
let live = null;                  // the ctx of the running game, for the listeners below

// The game's picture: a face. Its eyes are shut, open or shifty, and its nose grows when it lied.
const mug = (html, look = '') => html`<svg class="bluff-mug ${look}" viewBox="0 0 150 100" aria-hidden="true">
  <rect class="bluff-nose" x="52" y="50" width="92" height="15" rx="7.5" fill="#ffb21f" stroke="#14110f" stroke-width="4"/>
  <circle cx="50" cy="50" r="44" fill="#ffd23f" stroke="#14110f" stroke-width="5"/>
  <g class="bluff-eyes"><circle cx="33" cy="40" r="10" fill="#fff" stroke="#14110f" stroke-width="3.5"/><circle cx="64" cy="40" r="10" fill="#fff" stroke="#14110f" stroke-width="3.5"/>
    <g class="bluff-pupils"><circle cx="34" cy="41" r="4.5" fill="#14110f"/><circle cx="65" cy="41" r="4.5" fill="#14110f"/></g></g>
  <g class="bluff-lids" fill="none" stroke="#14110f" stroke-width="5" stroke-linecap="round"><path d="M23 41q10 8 20 0"/><path d="M54 41q10 8 20 0"/></g>
  <path class="bluff-mouth" d="M32 71h34" fill="none" stroke="#14110f" stroke-width="5" stroke-linecap="round"/>
  <rect class="bluff-stub" x="72" y="50" width="22" height="15" rx="7.5" fill="#ffb21f" stroke="#14110f" stroke-width="4"/></svg>`;

const card = (html, o, cls = '') => html`<span class="bluff-card ${cls}"><b class="${o.title.length > 24 ? 'long' : ''}">${o.title}</b><small>${o.artist}</small></span>`;

// The liar's own screen, turned to the liar. The three songs are only in the page while the button is held.
function peek(ctx) {
  const { html, parts, state: S, names } = ctx, p = S.liar;
  return html`<main class="table bluff bluff-peek p${p}">${parts.upright}
    <div class="bluff-seat ${p ? 'far' : ''}" data-key="seat${S.round}">
      <header class="bluff-top"><div><h1>${names[p]}, take the phone</h1><p>Nobody else looks.</p></div>${parts.menu}</header>
      ${peeking ? html`<div class="bluff-hand" data-key="hand">
        <p class="bluff-ask">Tap what you will say</p>
        ${S.opts.map((o, i) => html`<button class="bluff-pick ${i === S.real ? 'bluff-real' : ''}" data-key="pick${i}" data-m="claim" data-i="${i}" data-now>
          <i>${i === S.real ? 'The real song' : 'A lie'}</i><b class="${o.title.length > 24 ? 'long' : ''}">${o.title}</b><small>${o.artist}</small></button>`)}</div>`
      : html`<div class="bluff-shut" data-key="shut">${mug(html, 'bluff-asleep')}
        <p>You see the song and two false ones.</p><p>Say the truth, or lie. ${names[1 - p]} has to guess.</p></div>`}
      <button class="bluff-hold ${peeking ? 'bluff-down' : ''}" data-key="hold" data-m="hold" data-now aria-pressed="${peeking ? 'true' : 'false'}">${peeking ? 'Let go to hide' : 'Hold to look'}</button>
    </div></main>`;
}

function reveal(ctx) {
  const { html, parts, state: S, names } = ctx, t = S.tracks[S.round], r = S.result, liar = names[r.liar], other = names[1 - r.liar];
  const lied = r.kind === 'caught' || r.kind === 'fooled', said = S.opts[r.claim];
  const big = { caught: `${liar} lied`, fooled: `${liar} lied`, trusted: 'It was true', doubted: 'It was true', skipped: 'Skipped' }[r.kind];
  const small = { caught: `${other} saw it${r.bonus === true ? ' and knew the song' : r.bonus === false ? ', but picked the wrong song' : ''}.`, fooled: `${other} believed it.`,
    trusted: `${other} believed ${liar}.`, doubted: `${other} said Lie.`, skipped: 'Nobody scores.' }[r.kind];
  const won = r.got[0] ? 0 : r.got[1] ? 1 : -1;
  return html`<main class="reveal bluff-reveal" data-key="reveal${S.round}">
    <div class="sleeve-wrap">${parts.menu}${parts.sleeve(t)}</div>
    <div class="sheet">${parts.answer(t)}
      <div class="bluff-line ${won >= 0 ? `p${won}` : ''}">${mug(html, lied ? 'bluff-long' : r.kind === 'skipped' ? 'bluff-asleep' : '')}
        <div><b>${big}</b><span>${small}</span>${lied && said && html`<span>The lie: <q>${said.title}</q></span>`}</div>
        ${won >= 0 && html`<em>+${r.got[won]}</em>`}</div>
      <div class="bluff-score">${[0, 1].map(p => html`<div class="p${p}"><span class="nick">${names[p]}</span><b>${S.scores[p]}</b><small>of ${S.goal}</small></div>`)}</div>
      <div class="row tools">${parts.fixYear(S.round)}</div></div>
    <footer class="bar"><button class="btn big" data-m="next">${Math.max(...S.scores) >= S.goal || ctx.left < 1 ? 'See who won' : 'Next song'}</button></footer></main>`;
}

export function screen(ctx) {
  const { html, parts, state: S, names } = ctx;
  if (S.phase === 'over') {
    const win = winner(S), lies = S.log.filter(s => s.note === NOTES.fooled).length;
    return parts.over({ win, scores: S.scores, songs: S.log, extra: html`<div class="bluff-final">${mug(html, lies ? 'bluff-long' : '')}
      <p>${Math.max(...S.scores) >= S.goal ? `${names[win]} is first to ${S.goal}.` : 'The songs ran out.'} ${lies === 1 ? 'One lie was believed.' : `${lies || 'No'} lies were believed.`}</p></div>` });
  }
  if (S.phase === 'peek') return peek(ctx);
  if (S.phase === 'reveal') return reveal(ctx);
  const liar = S.liar, other = 1 - liar, s = ctx.sound(), claim = S.opts[S.claim];
  const quiet = !s.playing && !s.starting && !s.warming;
  const half = p => html`<section class="half p${p} bluff-half" data-key="half${p}" aria-label="${names[p]}">
    <p class="bluff-says" data-key="says${p}">${p === liar ? 'You say: this is' : `${names[liar]} says: this is`}</p>
    ${S.phase === 'bonus' && p === other ? html`<div class="bluff-two" data-key="two${S.round}"><p class="bluff-ask">Caught. Which one is it really?</p>
        ${S.opts.map((o, i) => i !== S.claim && html`<button class="bluff-opt" data-key="b${i}" data-m="bonus" data-p="${p}" data-i="${i}" data-now><b class="${o.title.length > 24 ? 'long' : ''}">${o.title}</b><small>${o.artist}</small></button>`)}</div>`
      : html`${card(html, claim, S.phase === 'bonus' ? 'bluff-struck' : '')}
        ${p === liar ? html`<p class="bluff-ask" data-key="ask${p}">${S.phase === 'bonus' ? `Caught. ${names[other]} can still name it` : S.phase === 'guess' ? 'Keep a straight face' : 'Lay the phone down'}</p>`
        : S.phase === 'guess' ? html`<div class="bluff-verdict" data-key="verdict${S.round}"><button class="bluff-say bluff-true" data-m="say" data-p="${p}" data-lie="0" data-now>True</button>
            <button class="bluff-say bluff-lie" data-m="say" data-p="${p}" data-lie="1" data-now>Lie</button></div>`
          : html`<p class="bluff-ask" data-key="ask${p}">${s.starting ? 'Dropping the needle' : s.warming ? 'Getting Spotify ready' : s.playing ? 'Listen' : 'Tap the record, listen, then judge'}</p>`}`}
    ${parts.who(p, S.scores[p], p === liar && html`<i class="bluff-tag">says it</i>`)}</section>`;
  return html`<main class="table bluff bluff-${S.phase}">${parts.upright}${half(1)}${half(0)}
    <div class="deck bluff-deck">${parts.menu}
      <div class="bluff-rec">${parts.record({ small: S.phase === 'ready' ? 'Play' : 'Again', inviting: S.phase === 'ready' && quiet })}</div>
      <span class="bluff-face ${liar ? 'far' : ''}">${mug(html, S.phase === 'bonus' ? 'bluff-long' : 'bluff-shifty')}</span></div>
    ${parts.trouble({ again: 'play', skip: S.phase === 'ready' ? 'skip' : '' })}</main>`;
}

/* ---------- taps ---------- */

function hide() {
  if (!peeking) return;
  peeking = false;
  if (live?.alive) live.update();
}
// The button shows the songs only while a finger is on it. A touch belongs to the button it landed on, wherever it is lifted.
function listen() {
  if (listen.on) return;
  listen.on = true;
  const up = e => { if (peeking && (e.pointerType !== 'touch' || e.target?.closest?.('.bluff-hold'))) hide(); };
  addEventListener('pointerup', up, true); addEventListener('pointercancel', up, true);
  addEventListener('blur', hide); addEventListener('pagehide', hide);
  document.addEventListener('visibilitychange', () => { if (document.hidden) hide(); });
  document.addEventListener('contextmenu', e => { if (e.target?.closest?.('.bluff-peek')) e.preventDefault(); });      // a long press must not open a menu
}

export function enter(ctx) { peeking = false; live = ctx; listen(); }

export const actions = {
  // Counts when the finger lands (data-now) and ends when it is lifted. A keyboard gets a switch instead.
  hold(ctx) {
    if (ctx.state.phase !== 'peek') return;
    live = ctx; listen();
    peeking = !peeking;
    if (peeking) { ctx.sfx('tick'); ctx.haptic(15); }
    ctx.update();
  },
  // The liar taps a song with another finger while holding. From here on the secret is out of the page.
  claim(ctx, el) {
    const S = ctx.state;
    if (!peeking || !ctx.act(S.liar, { type: 'claim', i: Number(el.dataset.i) })) return;
    peeking = false;
    ctx.stop();                                             // the chorus of the song before
    ctx.sfx('lock'); ctx.haptic(30);
    ctx.say(`${ctx.names[S.liar]} says: this is ${S.opts[S.claim].title}. Lay the phone down and tap the record.`);
  },
  // The record. True and Lie appear at the moment the music really sounds.
  play(ctx) {
    const S = ctx.state, round = S.round;
    if (S.phase !== 'ready' && S.phase !== 'guess' && S.phase !== 'bonus') return;
    if (ctx.sound().playing && ctx.sound().index === round) return;
    ctx.playOn(round, { from: S.from, again: S.from, onstart: () => ctx.act(0, { type: 'heard', round }) });
  },
  say(ctx, el) {
    const p = Number(el.dataset.p);
    if (!ctx.act(p, { type: 'say', lie: el.dataset.lie === '1' })) return;
    const S = ctx.state, names = ctx.names, far = q => ({ far: q === 1 });
    if (S.phase === 'bonus') {                              // a caught lie: the song goes on for the bonus
      ctx.sfx('hit'); ctx.haptic(60); ctx.flash(p, 'hit', 'Caught', '+2', { ...far(p), ms: 1000 });
      ctx.say(`${names[p]} caught the lie. Which of the other two is it?`);
      return;
    }
    const r = S.result;
    if (r.kind === 'trusted') { ctx.sfx('hit'); ctx.haptic(60); ctx.flash(p, 'hit', 'True', '+2', far(p)); }
    else { ctx.sfx('miss'); ctx.haptic(90); ctx.flash(S.liar, 'hit', r.kind === 'fooled' ? 'Fooled' : 'It was true', r.kind === 'fooled' ? '+3' : '+2', far(S.liar)); }
    ctx.say(`${r.kind === 'fooled' ? `${names[S.liar]} lied and got away with it` : `${names[S.liar]} told the truth`}. It was ${S.log.at(-1).title}.`);
  },
  bonus(ctx, el) {
    const p = Number(el.dataset.p);
    if (!ctx.act(p, { type: 'bonus', i: Number(el.dataset.i) })) return;
    const right = ctx.state.result.bonus;
    ctx.sfx(right ? 'hit' : 'miss'); ctx.haptic(right ? 60 : 25);
    ctx.flash(p, right ? 'hit' : 'miss', right ? 'Yes' : 'No', right ? '+1' : 'Not that one', { far: p === 1, ms: 1000 });
    ctx.say(`It was ${ctx.state.log.at(-1).title}.`);
  },
  skip(ctx) { ctx.stop(); if (ctx.act(0, { type: 'skip' })) ctx.toast('Song skipped'); },
  // The chorus goes on while the next liar looks at the phone.
  next(ctx) {
    if (!ctx.act(0, { type: 'next' })) return;
    peeking = false;
    if (ctx.state.phase === 'over') ctx.stop();
  },
};
