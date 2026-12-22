// One phone, your own Spotify app. The DJ sees a secret song and plays it; the other player guesses.
import { SONGS, pickHits, pickYears, songKey } from './songs.js';
import { titleOk, artistOk, titleForms, norm } from './match.js';
import { sfx, burst, haptic } from './sound.js';

const $ = s => document.querySelector(s), app = $('#app');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const store = {
  get(k) { try { return JSON.parse(localStorage.getItem(`dj.${k}`)); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(`dj.${k}`, JSON.stringify(v)); } catch { /* the game still works, it just forgets */ } },
};
const LADDERS = { easy: [5, 10, 20], normal: [2, 5, 15], hard: [1, 3, 8] }, POINTS = [100, 60, 30];
const NOW = new Date().getFullYear(), DECADES = [1950, 1960, 1970, 1980, 1990, 2000, 2010, 2020];
const yearPoints = off => off === 0 ? 60 : off === 1 ? 40 : off <= 3 ? 20 : off <= 5 ? 10 : 0;
const TITLES = SONGS.flatMap(s => titleForms(s.title)), ARTISTS = [...new Set(SONGS.flatMap(s => s.artists.map(norm)))];

const D = { names: ['', ''], pool: 'hits', from: 1950, to: 2020, each: 5, ladder: 'normal', ...store.get('setup') };
let G = store.get('game');          // Spotify opens on top of this page, so every step is saved
let used = store.get('used') ?? [];

const save = () => store.set('game', G);
const name = p => esc(G.names[p]), dj = () => 1 - G.g, secs = () => G.ladder[G.stage];
const sec = n => `${n} second${n === 1 ? '' : 's'}`;
const total = p => G.log.reduce((n, l) => n + (l.g === p ? l.title + l.artist + l.yearPts : 0), 0);
const say = t => { $('#live').textContent = t; };

function draw(n) {
  if (D.pool === 'own') return [];
  const avoid = new Set(used);
  return D.pool === 'years' ? pickYears(n, D.from, D.to, avoid) : pickHits(n, avoid);
}
const remember = song => { used = [...used.filter(k => k !== songKey(song)), songKey(song)].slice(-45); store.set('used', used); };

function start() {
  const names = D.names.map((n, i) => n.trim() || `Player ${i + 1}`);
  G = { names, pool: D.pool, ladder: LADDERS[D.ladder], turns: D.each * 2, turn: -1, g: 0, log: [], songs: draw(D.each * 2) };
  G.turns = D.pool === 'own' ? G.turns : Math.min(G.turns, G.songs.length - G.songs.length % 2);
  nextTurn();
}
function nextTurn() {
  if (G.turn + 1 >= G.turns) { G.step = 'over'; return; }
  G.turn++; G.g = 1 - G.g; G.stage = 0; G.step = 'secret'; G.msg = '';
  G.song = G.songs[G.turn] ?? null; G.dial = Math.round((1950 + NOW) / 2);
  G.now = { g: G.g, title: 0, artist: 0, yearPts: 0, year: null };
}
function swapSong() {
  const taken = new Set([...used, ...G.songs.map(songKey)]);
  const list = G.pool === 'years' ? pickYears(1, D.from, D.to, taken) : pickHits(1, taken);
  if (list[0]) { remember(G.song); G.song = G.songs[G.turn] = list[0]; }
}
function guess(title, artist) {
  const pts = POINTS[G.stage], n = G.now, hit = [];
  if (!n.title && titleOk(title, G.song.title, TITLES)) { n.title = pts; hit.push('Title'); }
  if (!n.artist && artistOk(artist, G.song.artists, ARTISTS)) { n.artist = pts; hit.push('Artist'); }
  G.stage++;
  const finished = (n.title && n.artist) || G.stage >= G.ladder.length;
  G.msg = hit.length ? `${hit.join(' and ')} right! +${pts * hit.length}` : title || artist ? 'Nope' : 'No guess';
  G.step = finished ? 'year' : 'again';
  sfx(hit.length ? 'hit' : 'miss'); haptic(hit.length ? [30, 40, 60] : 120); say(G.msg);
  return hit.length;
}
function lockYear() {
  G.now.year = G.dial; G.now.yearPts = yearPoints(Math.abs(G.dial - G.song.year));
  Object.assign(G.now, { t: G.song.title, a: G.song.artists.join(', '), y: G.song.year });
  G.log.push(G.now); G.step = 'reveal'; remember(G.song); sfx('reveal');
}

const disc = (inside, cls = '') => `<div class="disc ${cls}" ${inside ? '' : 'aria-hidden="true"'}><div>${inside}</div></div>`;
const pick = (key, value, label) => `<button type="button" data-set="${key}" data-v="${value}" aria-pressed="${D[key] === value}">${label}</button>`;
const scoreRow = () => `<div class="score"><span>${name(0)} <b>${total(0)}</b></span><span>Song ${G.turn + 1} of ${G.turns}</span><span><b>${total(1)}</b> ${name(1)}</span></div>`;
const spotify = () => `https://open.spotify.com/search/${encodeURIComponent(`${G.song.title} ${G.song.artists[0]}`)}`;
const playIt = () => `<a class="btn hot" id="open" href="${esc(spotify())}" target="_blank" rel="noopener">Find it in Spotify</a>`;

const screens = {
  home: () => `<header class="poster">${disc('')}<h1>Needle<br>Drop</h1></header>
    <form class="scr" id="setup"><p>Real songs, played from your own Spotify app. Take turns as DJ.</p>
      <div class="row"><label class="f">Player 1<input type="text" id="n0" maxlength="14" autocomplete="off" value="${esc(D.names[0])}" placeholder="Name"></label>
      <label class="f">Player 2<input type="text" id="n1" maxlength="14" autocomplete="off" value="${esc(D.names[1])}" placeholder="Name"></label></div>
      <fieldset><legend>Which songs?</legend><div class="pick">
        ${pick('pool', 'hits', '<b>Big hits</b><small>Among the most streamed songs ever</small>')}
        ${pick('pool', 'years', `<b>Through the years</b><small>A mix from 1950 to ${NOW}</small>`)}
        ${pick('pool', 'own', '<b>Your own picks</b><small>The DJ picks a song from their Spotify, like one you both play a lot</small>')}</div>
        ${D.pool === 'years' ? `<div class="pick eight">${DECADES.map(y => `<button type="button" data-decade="${y}" aria-pressed="${y >= D.from && y <= D.to}">${y}s</button>`).join('')}</div><p class="note">Tap one decade, then another to make a range.</p>` : ''}</fieldset>
      <fieldset><legend>Songs each</legend><div class="pick three">${[3, 5, 8].map(n => pick('each', n, n)).join('')}</div></fieldset>
      <fieldset><legend>Clip lengths</legend><div class="pick three">${Object.entries(LADDERS).map(([k, l]) => pick('ladder', k, `<b>${k[0].toUpperCase() + k.slice(1)}</b><small>${l.join(', ')} s</small>`)).join('')}</div></fieldset>
      <button class="btn">Start</button></form>`,

  secret: () => `<section class="scr p${dj()}">${scoreRow()}<div class="grow"><h1>${name(dj())}, you're the DJ</h1><p>Take the phone. ${name(G.g)}, look away!</p></div>
    <button class="btn" data-do="show">${G.pool === 'own' ? 'Pick a song' : 'Show me the song'}</button></section>`,

  own: () => `<form class="scr p${dj()}" id="ownform">${scoreRow()}<h1>Your pick</h1><p>Choose any song from your Spotify and type it in. ${name(G.g)} mustn't see.</p>
    <label class="f">Song title<input type="text" id="ot" maxlength="80" autocomplete="off" required></label><label class="f">Artist<input type="text" id="oa" maxlength="80" autocomplete="off" required></label>
    <label class="f">Year it came out<input type="number" id="oy" inputmode="numeric" min="1900" max="${NOW}" required></label><button class="btn">Use this song</button></form>`,

  play: () => `<section class="scr p${dj()}">${scoreRow()}<div class="card pop"><span><span class="chip">Secret</span></span><p class="big">${esc(G.song.title)}</p><p>${esc(G.song.artists.join(', '))}, ${G.song.year}</p></div>
    <ol class="steps"><li><b>1</b>Find the song in Spotify.</li><li><b>2</b><span>Play it <strong>from the start</strong> for <span class="chip">${sec(secs())}</span>, then pause.</span></li><li><b>3</b>Come back here and pass the phone.</li></ol>
    <div style="flex:1"></div>${playIt()}<button class="btn" data-do="played">Played it. Pass to ${name(G.g)}</button>
    ${G.pool !== 'own' && G.stage === 0 ? '<button class="btn small" data-do="swap">Give me another song</button>' : ''}</section>`,

  pass: () => `<section class="scr night"><div class="grow">${disc('', 'spin')}<h1>Pass the phone to ${name(G.g)}</h1><p>Stay on this page. Spotify still shows the song.</p></div><button class="btn hot" data-do="ready">I'm ${name(G.g)}</button></section>`,

  guess: () => `<form class="scr p${G.g}" id="guess">${scoreRow()}<h1>What was that?</h1><p><span class="chip">${POINTS[G.stage]} points each</span></p>
    ${G.now.title ? `<p class="won"><span>${esc(G.song.title)}</span><span>+${G.now.title}</span></p>` : '<label class="f">Song title<input type="text" id="gt" maxlength="80" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="next"></label>'}
    ${G.now.artist ? `<p class="won"><span>${esc(G.song.artists.join(', '))}</span><span>+${G.now.artist}</span></p>` : '<label class="f">Artist<input type="text" id="ga" maxlength="80" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="done"></label>'}
    <p class="note">Typos are fine. Leave blank what you don't know.</p><button class="btn hot">Lock it in</button></form>`,

  again: () => `<section class="scr p${G.g}">${scoreRow()}<div class="grow"><h1 class="pop">${G.msg}</h1><p>Give the phone back to ${name(dj())} for a longer clip: <strong>${sec(secs())}</strong>.</p></div>
    <button class="btn" data-do="longer">I'm ${name(dj())}</button><button class="btn small" data-do="giveup">Skip to the year</button></section>`,

  year: () => `<section class="scr p${G.g}">${scoreRow()}<div class="grow"><h2 class="pop">${G.msg}</h2><p>${name(G.g)}, what year did it come out?</p><div class="year" id="yr">${G.dial}</div>
    <input type="range" id="dial" aria-label="Year" min="${Math.min(1950, Math.floor(G.song.year / 10) * 10)}" max="${NOW}" value="${G.dial}"><div class="row" style="width:100%">${[-10, -1, 1, 10].map(n => `<button class="btn small" data-turn="${n}">${n > 0 ? '+' : ''}${n}</button>`).join('')}</div></div>
    <button class="btn hot" data-do="lock">Lock the year</button></section>`,

  reveal: () => { const n = G.now, off = Math.abs(n.year - n.y), line = (label, k, note) => `<li><span>${label}<small>${note}</small></span>${n[k] ? `<em>+${n[k]}</em>` : `<button class="btn small" data-count="${k}">Count it</button>`}</li>`;
    return `<section class="scr p${G.g}">${scoreRow()}<div class="card pop"><span class="chip" style="align-self:start">${n.y}</span><p class="big">${esc(n.t)}</p><p>${esc(n.a)}</p></div>
      <div class="card"><h2>${name(n.g)}: +${n.title + n.artist + n.yearPts}</h2><ul class="lines">${line('Title', 'title', n.title ? 'Right' : 'Missed')}${line('Artist', 'artist', n.artist ? 'Right' : 'Missed')}
      <li><span>Year<small>Said ${n.year}, ${off ? `${off} off` : 'spot on'}</small></span><em>+${n.yearPts}</em></li></ul>${n.title && n.artist ? '' : '<p class="note">Unfair? The DJ can tap Count it for 30 points.</p>'}</div>
      <div style="flex:1"></div><button class="btn hot" data-do="next">${G.turn + 1 < G.turns ? 'Next song' : 'See who won'}</button></section>`; },

  over: () => { const [a, b] = [total(0), total(1)], w = a === b ? null : a > b ? 0 : 1;
    return `<section class="scr ${w === null ? 'night' : `p${w}`}"><h1 class="pop" id="win">${w === null ? "It's a draw" : `${name(w)} wins`}</h1><div class="row"><p class="card"><span>${name(0)}</span><span class="big">${a}</span></p><p class="card"><span>${name(1)}</span><span class="big">${b}</span></p></div>
      <div class="card"><h2>The songs</h2><ul class="lines">${G.log.map(l => `<li><span>${esc(l.t)}<small>${esc(l.a)}, ${l.y}</small></span><em class="p${l.g}">+${l.title + l.artist + l.yearPts}</em></li>`).join('')}</ul></div>
      <button class="btn hot" data-do="replay">Play again</button><button class="btn small" data-do="home">Change songs or names</button></section>`; },
};

function render(keep = false) {
  app.innerHTML = (screens[G?.step] ?? screens.home)();
  if (G && !['home', 'over'].includes(G.step)) app.insertAdjacentHTML('beforeend', `<button class="btn small" id="quit" data-do="quit" style="border-radius:0;background:var(--ink);color:#fff">${G.sure ? 'Tap again to end this game' : 'End game'}</button>`);
  if (!keep) scrollTo(0, 0);
}
const update = () => { save(); render(); };

let lastTap = 0;
document.addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const { set, v, decade, turn, count } = b.dataset, act = b.dataset.do;
  if (set) { D[set] = set === 'each' ? Number(v) : v; store.set('setup', D); return render(true); }
  if (decade) {
    const y = Number(decade), one = D.from === D.to;
    [D.from, D.to] = one ? [Math.min(D.from, y), Math.max(D.to, y)] : [y, y];
    store.set('setup', D); return render(true);
  }
  if (turn) { const r = $('#dial'); G.dial = Math.max(+r.min, Math.min(+r.max, G.dial + Number(turn))); r.value = G.dial; $('#yr').textContent = G.dial; return save(); }
  if (count) { G.now[count] = 30; G.log[G.log.length - 1] = G.now; sfx('hit'); return update(); }
  if (!act || Date.now() - lastTap < 350) return;      // a double tap must not skip a screen
  lastTap = Date.now();
  if (act === 'quit' && !G.sure) { G.sure = true; render(true); setTimeout(() => { if (G?.sure) { G.sure = false; const q = $('#quit'); if (q) q.textContent = 'End game'; } }, 3000); return; }
  ({
    show() { G.step = G.pool === 'own' ? 'own' : 'play'; }, swap: swapSong, played() { G.step = 'pass'; }, ready() { G.step = 'guess'; }, longer() { G.step = 'play'; },
    giveup() { G.step = 'year'; G.msg = 'Last question'; }, lock: lockYear, next: nextTurn, replay: start, home() { G = null; }, quit() { G = null; },
  })[act]();
  update();
  if (G?.step === 'over') { sfx('win'); burst($('#win'), '#ffd23f'); }
});
document.addEventListener('input', e => {
  if (e.target.id === 'dial') { G.dial = Number(e.target.value); $('#yr').textContent = G.dial; save(); }
  if (/^n[01]$/.test(e.target.id)) { D.names[Number(e.target.id[1])] = e.target.value; store.set('setup', D); }
});
document.addEventListener('submit', e => {
  e.preventDefault(); lastTap = Date.now();
  let hits = 0;
  if (e.target.id === 'setup') start();
  if (e.target.id === 'ownform') { G.song = { title: $('#ot').value.trim(), artists: [$('#oa').value.trim()], year: Number($('#oy').value) }; if (!G.song.title || !G.song.artists[0]) return; G.step = 'play'; }
  if (e.target.id === 'guess') hits = guess($('#gt')?.value.trim() ?? '', $('#ga')?.value.trim() ?? '');
  update();
  if (hits) burst($('.pop'), '#ffd23f');
});
document.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.id === 'gt' && $('#ga')) { e.preventDefault(); $('#ga').focus(); } });
render();
