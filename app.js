import { newGame, apply, viewFor, setYear, LADDERS } from './engine.js?v=202612222256-2c4352';
import { SONGS, GENRES, ANIME, pickHits, pickYears, pickGenres, pickAnime, mixPools, songKey } from './songs.js?v=202612222256-2c4352';
import { norm, secondNames, showTitle } from './match.js?v=202612222256-2c4352';
import { makeCatalogue, suggest, understand, saysPass, canListen, listen } from './answers.js?v=202612222256-2c4352';
import * as spotify from './spotify.js?v=202612222256-2c4352';
import * as sound from './sound.js?v=202612222256-2c4352';
import { Room } from './net.js?v=202612222256-2c4352';
import { DirectRoom } from './direct.js?v=202612222256-2c4352';
import { findChorus, guessChorus, randomSpot } from './chorus.js?v=202612222256-2c4352';
import { html, yes } from './html.js?v=202612222256-2c4352';
import { GAMES, gameById, NEEDED } from './modes/index.js?v=202612222256-2c4352';

const $ = s => document.querySelector(s);
const NOW = new Date().getFullYear();
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const shuffle = list => list.map(x => [Math.random(), x]).sort((a, b) => a[0] - b[0]).map(x => x[1]);

/* ---------- storage: every access can throw in private or sandboxed pages ---------- */

const store = area => ({
  get(k) { try { return JSON.parse(window[area].getItem('nd-' + k)); } catch { return null; } },
  set(k, v) { try { v == null ? window[area].removeItem('nd-' + k) : window[area].setItem('nd-' + k, JSON.stringify(v)); } catch { /* not kept */ } },
});
const tab = store('sessionStorage'), device = store('localStorage');

// Updates the page in place, so inputs keep their text and focus, and animations keep running.
const sig = n => n.nodeType === 1 ? `${n.nodeName}|${n.dataset.key ?? ''}|${n.classList[0] ?? ''}` : String(n.nodeType);
function morph(el, next) {
  if (el.nodeType !== 1) { if (el.data !== next.data) el.data = next.data; return; }
  for (const { name, value } of next.attributes) if (el.getAttribute(name) !== value) el.setAttribute(name, value);
  for (const { name } of [...el.attributes]) if (!next.hasAttribute(name)) el.removeAttribute(name);
  morphKids(el, next);
}
function morphKids(el, next) {
  let cur = el.firstChild;
  const kids = [...next.childNodes], sigs = kids.map(sig);
  kids.forEach((kid, i) => {
    let match = cur;
    while (match && sig(match) !== sigs[i]) match = sigs.includes(sig(match), i) && match.nodeType === 1 ? null : match.nextSibling;
    if (!match) return el.insertBefore(kid, cur);
    while (cur !== match) { const gone = cur; cur = cur.nextSibling; gone.remove(); }
    morph(match, kid);
    cur = match.nextSibling;
  });
  while (cur) { const gone = cur; cur = cur.nextSibling; gone.remove(); }
}

/* ---------- state ---------- */

const blankDraft = () => ({
  mode: 'shared', names: [device.get('name') ?? '', ''], pool: 'demo', from: 1950, to: 2020,
  mine: null, rounds: 10, ladder: 'normal', second: null, genres: device.get('genres') ?? ['rock', 'pop'], anime: device.get('anime') ?? 'top',
  game: device.get('game') ?? (device.get('start') === 'random' ? 'random' : 'classic'), opts: device.get('opts') ?? {},
});
const app = {
  screen: 'home', preview: false, static: false, clientId: '', broker: null, joinOrigin: null, error: '', busy: '', menu: false,
  name: device.get('name') ?? '', code: '',
  draft: blankDraft(),
  role: null,            // 'shared' | 'host' | 'guest'
  S: null, v: null,      // the real state (never on a guest) and what this screen may show
  G: null,               // a game other than Classic: { id, S, local, reserve, dry }
  room: null, seat: null, peer: { on: false, name: '' }, link: 'ok',
  guestPool: null, lobby: null, guest: { sound: 'host', pool: '' },
  output: device.get('output') ?? { type: 'browser' },
  devices: null, playlists: null, listError: '', notice: '',
};
const ui = { seen: 0, dial: null, deadline: null, copied: false, field: 'title', digits: false, ownKeys: false };

const me = () => ({ shared: null, host: 0, guest: 1 })[app.role] ?? null;
const cleanName = (s, other) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, 14) || other;
const twoNames = (a, b) => a.toLowerCase() === b.toLowerCase() ? [a, `${b.slice(0, 12)} 2`] : [a, b];
// Spotify sign-in works only on https or 127.0.0.1, so not on a phone that opened this computer's Wi-Fi address.
const canSignIn = () => !!app.clientId && window.isSecureContext;
const signedIn = () => { try { return !!app.clientId && spotify.isLoggedIn(); } catch { return false; } };
// No server behind the page means no relay, so only one phone can play.
const alone = () => app.preview || (app.static && !globalThis.RTCPeerConnection);
const say = message => { $('#live').textContent = message; };

const snapshot = () => ({
  screen: app.screen, code: app.code, role: app.role, draft: app.draft, S: app.S, seat: app.seat, name: app.name,
  peerName: app.peer.name, guestPool: app.guestPool, guest: app.guest, deadline: ui.deadline, G: app.G,
});
const save = () => tab.set('session', ['home', 'join'].includes(app.screen) ? null : snapshot());

function go(screen) {
  app.screen = screen; app.error = ''; app.menu = false;
  save(); render(); scrollTo(0, 0);
}

/* ---------- sound ---------- */

const audio = { on: false, starting: false, since: 0, secs: 0, error: '', id: 0, player: null, remote: null, warming: false };
const players = {};
let heard = { round: -1, at: 0 };
const sfx = async (...a) => { try { await sound.sfx(...a); } catch { /* never block the game */ } };
const buzzPhone = ms => { try { sound.haptic(ms); } catch { /* no vibration */ } };
const confetti = (el, color) => { try { if (el) sound.burst(el, color); } catch { /* decoration only */ } };

function playerFor(kind) {
  if (kind === 'demo') return players.demo ??= sound.demoPlayer();
  const { type, id } = app.output;
  return type === 'device' ? players[id] ??= spotify.devicePlayer(id) : players.browser ??= spotify.browserPlayer();
}
const warmUp = kind => { try { playerFor(kind).prepare()?.catch?.(() => {}); } catch { /* reported when playing */ } };
// Loads Spotify's player ahead of time. The record waits for it, because a phone only allows sound from a player
// that already exists when the finger lands.
let warmId = 0;
async function warmSpotify() {
  if (!signedIn()) return;
  const id = ++warmId;
  audio.warming = true; audio.error = '';
  try { await playerFor('spotify').prepare(); }
  catch (e) { if (id === warmId) audio.error = e?.message || 'Spotify\'s player did not load.'; }
  if (id !== warmId) return;
  audio.warming = false; render();
}

// Must run directly inside a tap: phones only allow sound that starts from one.
// `from` counts from where this round's song begins, which is `base` seconds into the record.
async function playClip(clip, secs, { from = 0, base = clip.at ?? 0, open = false, onstart, onend } = {}) {
  markHeard(); clearTimeout(autoTimer); ui.soon = false;
  const id = ++audio.id;
  Object.assign(audio, { starting: true, on: false, error: '', secs, from, open, round: app.v?.phase === 'listen' ? app.v.round : -1 });
  try {
    const player = playerFor(clip.kind);
    if (audio.player && audio.player !== player) audio.player.stop()?.catch?.(() => {});
    audio.player = player;
    const playing = player.play(clip, secs, {
      from: base + from,
      onstart() {
        if (id !== audio.id) return;
        Object.assign(audio, { starting: false, on: true, since: performance.now() });
        tellSound(secs); onstart?.(); render(); tick();
      },
      onend() { if (id === audio.id) { markHeard(secs); audio.on = audio.starting = false; tellSound(0); onend?.(); render(); } },
    });
    render();
    await playing;
  } catch (e) {
    if (id !== audio.id) return;
    audio.on = audio.starting = false;
    audio.error = e?.message || 'The music did not start.';
    tellSound(0); say(audio.error); render();
  }
}
// How far into this round's song this phone has got, so that a longer clip carries on from there.
function markHeard(played = (performance.now() - audio.since) / 1000) {
  if (!audio.on || audio.round < 0) return;
  const before = heard.round === audio.round ? heard.at : 0;
  heard = { round: audio.round, at: Math.max(before, audio.from + Math.min(played, audio.secs)) };
}
// The clip a tap on the record plays: the new part first, and after that everything so far from the beginning.
const lastPart = (v, stage = v.r.stage) => stage === v.ladder.length - 1;   // plays until someone passes
const songEnd = clip => clip.kind === 'demo' ? 60 : clip.length ? Math.max(40, clip.length - (clip.at ?? 0) - 1) : 180;
function nextClip(v) {
  const { stage } = v.r, open = lastPart(v), end = open ? songEnd(v.clip) : v.ladder[stage], at = heard.round === v.round ? heard.at : stage ? v.ladder[stage - 1] : 0;
  const from = at < end - .3 ? at : 0;
  return { from, secs: end - from, open };
}
function stopClip() {
  markHeard();
  audio.id++; audio.error = '';
  if (audio.on) tellSound(0);
  audio.on = audio.starting = false;
  try { audio.player?.stop()?.catch?.(() => {}); } catch { /* nothing was playing */ }
}
const tellSound = secs => { if (app.role === 'host') app.room?.send({ t: 'sound', secs, open: audio.open }); };

// What is sounding now, on this phone or on the host's.
function sounding() {
  const live = audio.on ? audio : audio.remote;
  if (!live) return null;
  const past = (performance.now() - live.since) / 1000;
  if (past > live.secs + 1) return null;
  return { part: clamp(past / (live.open ? 20 : live.secs), 0, 1), left: live.open ? 'on' : Math.max(0, Math.ceil(live.secs - past)) };
}
let ticking = false;
function tick() {
  if (ticking) return;
  ticking = true;
  const step = () => {
    const now = sounding();
    if (!now) { ticking = false; return render(); }
    $('#arc')?.setAttribute('stroke-dasharray', `${now.part * 100} 200`);
    const count = $('#left');
    if (count) count.textContent = now.left;
    if (app.screen === 'play') for (const el of document.querySelectorAll('[data-part]')) el.style.setProperty('--part', now.part.toFixed(4));
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/* ---------- playing ---------- */

function act(p, a) {
  const v = app.v;
  if (!v) return false;
  a = { round: v.round, stage: v.r.stage, ...a };
  if (app.role === 'guest') {
    const sent = app.room?.send({ t: 'act', a });
    if (!sent) toast('Not connected yet. Try again in a moment.');
    return !!sent;
  }
  if (!apply(app.S, p, a)) return false;
  changed();
  return true;
}
function changed() {
  if (app.role === 'host') app.room?.send({ t: 'view', v: viewFor(app.S, 1) });
  show(viewFor(app.S, me()));
}

function show(v, quiet = false) {
  const old = app.v, moved = !old || old.round !== v.round || old.phase !== v.phase || old.r.stage !== v.r.stage;
  // The chorus goes on from the year to the answer.
  if (old && moved && !(old.phase === 'year' && v.phase === 'reveal')) { stopClip(); audio.remote = null; }
  if (moved || old.r.turn !== v.r.turn) { stopVoice(); clearTimeout(autoTimer); ui.soon = false; Object.assign(ui, { field: partsOf(v)[0], digits: false, ownKeys: false }); }
  if (old?.round !== v.round) heard = { round: v.round, at: 0 };
  if (moved || old.r.turn !== v.r.turn) settle(450);
  app.v = v;
  if (v.phase === 'answer') {
    const key = `${v.round}-${v.r.stage}-${v.r.turn}-${v.r.tried.length}`;
    if (ui.deadline?.key !== key) ui.deadline = { key, at: Date.now() + ANSWER_MS + (v.r.tried.length ? 1200 : 0) };
  } else if (v.mode === 'duel' && v.phase === 'listen' && v.r.done[1 - me()] && !v.r.done[me()]) {      // the other one has answered
    const key = `${v.round}-${v.r.stage}`, alone = isThrough(v, 1 - me());      // through with the whole song: then there is time to hear each new part
    if (alone && lastPart(v)) ui.deadline = null;
    else if (ui.deadline?.key !== key) ui.deadline = { key, at: Date.now() + (alone && !v.r.heard ? ANSWER_MS + 2000 + 1000 * (v.ladder[v.r.stage] - (v.ladder[v.r.stage - 1] ?? 0)) : v.r.passed?.[1 - me()] && !alone ? DUEL_PASS_MS : ANSWER_MS) };
  } else ui.deadline = null;
  if (ui.dial?.round !== v.round || ui.dial.low > v.yearMin) {
    const mid = Math.round((v.yearMin + v.yearMax) / 2);
    ui.dial = { round: v.round, low: v.yearMin, years: ui.dial?.round === v.round ? ui.dial.years : [mid, mid] };
  }
  // Two phones, the last part: after a guess the fields are empty for another try.
  const tryAgain = old && !moved && v.mode === 'duel' && v.phase === 'listen' && v.last?.seq > ui.seen && v.last.p === me() && !v.r.done[me()];
  if (tryAgain) { stopVoice(); for (const [, el] of inputs()) el.value = ''; }
  if (app.screen !== 'game') { app.screen = 'game'; app.error = ''; app.menu = false; scrollTo(0, 0); }
  else if (moved) scrollTo(0, 0);
  save(); render();
  if (v.seq < ui.seen) ui.seen = 0;                       // a new game counts from zero
  if (!quiet && v.last && v.last.seq > ui.seen) celebrate(v, old);
  ui.seen = v.seq;
  if (moved && app.role !== 'guest') knowChorus(app.S);
  if (quiet || !old || (app.role === 'guest' && !ownSound())) return;
  if (moved && (v.phase === 'year' || v.phase === 'reveal')) chorusSoon(v.phase === 'year' ? 700 : 200);
  if (old.phase === 'answer' && v.phase === 'listen' && v.r.heard) {        // a buzz taken back, or wrong answers in the last part
    if (nextClip(v).from) autoPlay(v.last?.type === 'cancel' ? 450 : 1000, true); else partOver();             // the rest of the clip that the buzz cut off
  } else if (tryAgain) autoPlay(900, true);                                  // the microphone had stopped the song
  else if (v.phase === 'listen' && moved) autoPlay(old.round === v.round ? 1900 : 500, app.role === 'guest' && autoOn());
}

// The next clip starts by itself. Only the first one of a game needs a tap, which also unlocks the sound.
let autoTimer = 0;
const autoOn = () => device.get('auto') !== false;
function autoPlay(ms, goOn = false) {
  if (!autoOn() && !goOn) return;
  const { round, r: { stage } } = app.v;
  autoTimer = setTimeout(() => {
    const v = app.v;
    if (app.screen === 'game' && !app.menu && !document.hidden && v?.phase === 'listen' && v.round === round && v.r.stage === stage && (goOn || !v.r.heard) && !audio.on && !audio.starting && !audio.error) actions.play();
  }, ms);
}

// A part of the song is over: three seconds to think, then the next part starts by itself.
const THINK_MS = 3000;
function partOver() {
  const v = app.v;
  if (!autoOn() || v?.phase !== 'listen' || (app.role !== 'shared' && !lastPart(v))) return;
  clearTimeout(autoTimer);
  const { round, r: { stage } } = v, last = lastPart(v);
  ui.soon = !last;
  autoTimer = setTimeout(() => {
    const { v } = app;
    ui.soon = false;
    if (app.screen === 'game' && !app.menu && !document.hidden && v?.phase === 'listen' && v.round === round && v.r.stage === stage && !audio.on && !audio.starting) {
      if (last) { heard = { round, at: 0 }; actions.play(); } else actions.more();       // the whole song is over: from the start again
    }
    else render();
  }, THINK_MS);
  render();
}
const waitAgain = () => { if (app.screen === 'game' && app.v?.phase === 'listen' && app.v.r.heard && !audio.on && !audio.starting && !audio.error) partOver(); };
document.addEventListener('visibilitychange', () => { if (!document.hidden) waitAgain(); });

// Once the guessing is over, the chorus plays until the next song.
function chorusSoon(ms) {
  if (!autoOn()) return;
  const { round } = app.v;
  autoTimer = setTimeout(() => {
    if (app.screen === 'game' && !document.hidden && app.v?.round === round && ['year', 'reveal'].includes(app.v.phase) && !audio.on && !audio.starting) playChorus();
  }, ms);
}
function playChorus() {
  chorusOf((app.S?.tracks[app.v.round] ?? app.v).clip);
}
function chorusOf(clip) {
  const known = clip.kind === 'demo' ? 0 : clip.chorus ?? guessChorus(clip.length);
  const rest = clip.length ? Math.max(20, clip.length - known - 2) : 90;
  playClip(clip, Math.min(rest, 300), { base: known });
}
// Looks up this song's chorus and the next one's while the players are still guessing.
async function knowChorus(S) {
  for (const t of S?.tracks.slice(S.round, S.round + 2) ?? []) {
    if (t.clip.kind !== 'spotify' || t.chorusAsked) continue;
    t.chorusAsked = true;
    const at = await findChorus(t);
    if (at !== null) t.clip.chorus = at;
    if (app.S === S || app.G?.S === S) save();
  }
}

/* ---------- answering by voice, or on the keys in the game ---------- */

const voice = { state: 'off', text: '', id: 0, tries: 0, stop: null, timer: 0, asking: 0 };
function stopVoice() {
  voice.id++; clearTimeout(voice.timer); voice.stop?.();
  Object.assign(voice, { state: 'off', text: '', stop: null, asking: 0 });
}
// True while this phone is typing or saying an answer.
const answering = () => { const v = app.v; if (app.G) return !!$('#g-any'); return app.screen === 'game' && (v?.phase === 'answer' || (v?.mode === 'duel' && v.phase === 'listen' && !v.r.done[me()])); };
const isThrough = (v, p) => !!v.r.gone?.[p] || ['title', 'artist'].every(part => v.r.got[p][part] !== undefined);
const inputs = () => partsOf(app.v).map(part => [part, $(`#g-${part}`)]).filter(([, el]) => el);
const emptyParts = () => inputs().filter(([, el]) => !el.value.trim()).map(([part]) => part);

function startVoice() {
  stopVoice();
  const id = voice.id, mine = fn => (...a) => { if (id === voice.id) fn(...a); };
  voice.state = 'on'; ui.ownKeys = false; render();
  if (!voice.tries) voice.asking = Date.now();
  voice.stop = listen({
    onready: mine(() => { voice.asking = 0; }),
    onheard: mine((ways, final) => { voice.text = ways[0]; if (final) heardAnswer(ways); render(); }),
    onfail: mine(why => {
      voice.asking = 0;
      if (why === 'silent' && inputs().some(([, el]) => el.value.trim())) lockSoon(); else voice.state = why;
      render();
    }),
  });
}
function fillFrom(ways) {
  const S = app.G?.S ?? app.S, t = S?.tracks[S.round], open = emptyParts(), got = understand(ways, catalogue(), t && { ...t, artists: secondNames(t) }, app.G ? ['title', 'artist'] : open);
  if (got && app.G) got.any = got.title || got.artist;
  for (const part of open) if (got?.[part]) $(`#g-${part}`).value = got[part];
  return got;
}
function heardAnswer(ways) {
  voice.asking = 0;
  if (saysPass(ways[0])) return actions.pass();
  const open = emptyParts(), got = fillFrom(ways);
  if (!got) {
    // Heard something, but no known song: show it and let the player decide.
    if (inputs().length > open.length) return lockSoon();
    if (open[0]) $(`#g-${open[0]}`).value = ways[0];
    voice.state = 'unsure';
    return;
  }
  if (emptyParts().length && voice.tries++ < 1) startVoice(); else lockSoon();
}
const LOCK_MS = 2500;                                     // time to see what was understood, and to clear it
function lockSoon() {
  const { id } = voice;
  voice.state = 'lock';
  voice.timer = setTimeout(() => { if (id === voice.id && answering()) submitGuess(); }, LOCK_MS);
}

let animeShelf = null, shelf = { S: null, list: null };
const withAny = list => ({ ...list, any: [...list.title, ...list.artist] });
function catalogue() {
  if (app.G ? themed() : app.v?.anime) return animeShelf ??= withAny({ title: makeCatalogue(ANIME).title, artist: ANIME.reduce((list, { anime }) => list.some(x => x.show === anime[0]) ? list : [...list, { show: anime[0], forms: [...new Set(anime.map(norm))] }], []) });
  const S = app.G?.S ?? app.S ?? app.names;
  if (!shelf.list || shelf.S !== S) shelf = { S, list: withAny(makeCatalogue([...SONGS, ...GENRES.flatMap(g => g.songs), ...spotify.knownSongs(), ...(S?.tracks ?? app.names ?? [])])) };
  return shelf.list;
}
function edit(change) {
  const el = $(`#g-${ui.field}`) ?? inputs()[0]?.[1];
  if (!el) return;
  if (voice.state !== 'off') stopVoice();
  el.value = change(el.value).slice(0, 100);
  render(); el.scrollLeft = el.scrollWidth;
}
function pressKey(key) {
  if (key === '123') ui.digits = !ui.digits;
  else if (key === 'own') { stopVoice(); ui.ownKeys = true; render(); return $(`#g-${ui.field}`)?.focus(); }
  else return edit(s => key === 'del' ? s.slice(0, -1) : s + key);
  render();
}

// The next screen often has a button where the last one was, so a second tap must not count there.
let settled = 0, settleTimer = 0;
const settling = () => $('#app').classList.contains('settling');
function settle(ms) {
  if (performance.now() + ms < settled) return;
  settled = performance.now() + ms;
  $('#app').classList.add('settling');
  clearTimeout(settleTimer);
  settleTimer = setTimeout(() => $('#app').classList.remove('settling'), ms);
}

// For an anime song the second answer is the show, and it is asked first.
// A game in modes/ asks for one thing: the title or the artist, whichever they know.
const partsOf = v => app.G ? ['any'] : v?.anime ? ['artist', 'title'] : ['title', 'artist'];
const partName = part => part === 'title' ? 'Title' : app.v?.anime ? 'Anime' : 'Artist';
function celebrate(v, old) {
  const { type, p, hits, pts } = v.last, mine = me() === null || p === me(), name = v.names[p];
  if (type === 'buzz') { sfx('buzz', p); buzzPhone(40); say(`${name} buzzed.`); }
  if (type === 'hit') {
    const what = hits.length === 2 ? 'Both!' : `${partName(hits[0])}!`;
    if (mine) { flash(p, 'hit', what, `+${pts}`); sfx('hit'); buzzPhone(60); } else toast(`${name} got the ${hits.map(h => partName(h).toLowerCase()).join(' and ')}`);
    say(`${name} got the ${hits.map(h => partName(h).toLowerCase()).join(' and ')}, ${pts} points.`);
  }
  if (type === 'miss' || type === 'pass') {
    const next = v.phase === 'answer' ? `${v.names[v.r.turn]} can steal it` : v.phase === 'year' ? 'On to the year' : lastPart(v) ? 'Now it plays on' : `${v.ladder[v.r.stage] - v.ladder[v.r.stage - 1]} more seconds`;
    if (type === 'miss') { if (mine) { flash(p, 'miss', 'Nope', me() === null ? next : '', 950); sfx('miss'); buzzPhone(20); } say(`${name} missed.`); }
    else if (me() === null) { flash(p, 'pass', 'Pass', next, 800); say(`${name} passed.`); }
  }
  if (type === 'gone') { if (mine) say('You gave up. The other player goes on.'); else toast(`${name} gave up. Your turn`); }
  if (type === 'drop') { sfx('tick'); toast(`Skipped. It was ${v.last.title}`); say(`Skipped. It was ${v.last.title} by ${v.last.artist}.`); }
  if (type === 'cancel') say(`${name} took the buzz back.`);
  if (type === 'gaveup') { flash(0, 'pass', 'Pass', v.race ? 'Nobody got it' : 'On to the year', 750); say(v.race ? `Nobody got it. It was ${v.track?.title}.` : 'On to the year.'); }
  if (type === 'reveal') {
    sfx('reveal');
    const spot = [0, 1].filter(i => v.r.yearPts[i] === 60);
    if (spot.length) setTimeout(() => confetti($('.year-big'), spot[0] ? '#1f3fd6' : '#ff5a3c'), 450);
    say(`It was ${v.track.title} by ${v.track.artists.join(', ')}${v.track.anime ? ` from ${v.track.anime}` : ''}, ${v.track.year}.`);
  }
  if (type === 'over') {
    const win = winner(v);
    sfx('win'); buzzPhone(120);
    setTimeout(() => confetti($('.over .record'), win === 1 ? '#ff5a3c' : '#1f3fd6'), 300);
    say(win < 0 ? 'It is a tie.' : `${v.names[win]} wins.`);
  }
  if (!old || calm()) return;
  for (const i of [0, 1]) if (old.scores[i] !== v.scores[i]) {
    document.querySelectorAll(`[data-score="${i}"]`).forEach(el => el.animate(
      [{ transform: 'scale(1)' }, { transform: 'scale(1.5) rotate(-5deg)', offset: .35 }, { transform: 'scale(1)' }],
      { duration: 520, delay: type === 'hit' && mine ? 900 : 0, easing: 'cubic-bezier(.3,1.6,.5,1)' }));
  }
}
const winner = v => v.scores[0] === v.scores[1] ? -1 : v.scores[0] > v.scores[1] ? 0 : 1;

let flashTimer = 0;
function flash(p, kind, big, small, ms = 1250, far = me() === null && p === 1) {
  const el = $('#flash');
  settle(ms - 200);                                          // nobody can aim at a button under it
  clearTimeout(flashTimer);
  el.innerHTML = html`<div class="flash p${p} ${kind} ${far ? 'far' : ''}" style="animation-duration:${ms}ms"><b>${big}</b>${small && html`<span>${small}</span>`}</div>`.s;
  if (kind === 'hit') setTimeout(() => confetti(el.querySelector('b'), p ? '#ff5a3c' : '#1f3fd6'), 120);
  flashTimer = setTimeout(() => { el.innerHTML = ''; }, ms);
}
function toast(message) {
  const el = $('#flash');
  if (el.querySelector('.flash')) return;
  clearTimeout(flashTimer);
  el.innerHTML = html`<div class="toast">${message}</div>`.s;
  flashTimer = setTimeout(() => { el.innerHTML = ''; }, 2600);
}

setInterval(() => {
  if (!ui.hurry || !['game', 'play'].includes(app.screen)) return;
  if (app.menu || app.busy || document.hidden || audio.starting || audio.warming || audio.error) { ui.hurry.at = Math.max(ui.hurry.at, Date.now() + 2000); return; }     // the clock waits
  const left = hurryLeft();
  for (const el of document.querySelectorAll('.hurry-left')) el.textContent = left;
  if (left > 0) return;
  if (app.G) guarded(() => play.mode.actions.timeup(play.ctx, ui.hurry.p)); else act(ui.hurry.p, { type: 'timeup' });
}, 200);
setInterval(() => {
  if (!ui.deadline || !answering()) return;
  // The clock waits while the phone asks whether the microphone may be used.
  if (voice.asking) { if (Date.now() - voice.asking < 20_000) { ui.deadline.at = Date.now() + ANSWER_MS; return; } voice.asking = 0; }
  const left = secondsLeft(), el = $('#clock');
  if (el) { el.textContent = left; el.classList.toggle('late', left <= 5); }
  if (left > 0) return;
  if (voice.state === 'on' && voice.text) fillFrom([voice.text]);      // cut off in the middle of a word
  ui.deadline.at += 2000;                                             // the guest's answer needs a moment to arrive
  submitGuess();
}, 250);
const ANSWER_MS = 13_000;
const PASS_MS = 5000, DUEL_PASS_MS = 6000;               // after the other player passed
// One phone: after one pass the other player has a few seconds left. The clock runs on while longer parts play.
// A game says who is still to answer with `waiting(S)`: 0, 1 or -1. Its action `timeup` runs when the time is over.
function noteHurry() {
  const v = app.v, G = app.G, { passed } = v?.r ?? {};
  const p = app.screen === 'play' && G && play ? play.mode.waiting?.(G.S) ?? -1
    : app.screen === 'game' && v?.mode === 'shared' && v.phase === 'listen' && passed && passed[0] !== passed[1] ? passed.indexOf(false) : -1;
  const key = `${G?.id ?? 'classic'}-${(G?.S ?? v)?.round}-${p}`;
  if (p < 0) ui.hurry = null;
  else if (ui.hurry?.key !== key) ui.hurry = { key, p, at: Date.now() + PASS_MS };
}
const hurryLeft = () => clamp(Math.ceil(((ui.hurry?.at ?? 0) - Date.now()) / 1000), 0, PASS_MS / 1000);
const secondsLeft = () => clamp(Math.ceil(((ui.deadline?.at ?? 0) - Date.now()) / 1000), 0, ANSWER_MS / 1000);

function submitGuess() {
  if (app.G) return $('form[data-typing]')?.requestSubmit();
  const v = app.v, p = v.phase === 'answer' ? v.r.turn : me();
  act(p, { type: 'guess', title: $('#g-title')?.value ?? '', artist: $('#g-artist')?.value ?? '' });
}

/* ---------- finding songs ---------- */

const usedSongs = () => new Set(device.get('used') ?? []);
// The latest songs stand last.
const remember = tracks => { const now = tracks.map(songKey); device.set('used', [...[...usedSongs()].filter(k => !now.includes(k)), ...now].slice(-150)); };
const SPARE = 8;

// `has` is only given by the other games: the songs of the running game, which must not come again.
// `spread` is for the games about years: Big hits then come evenly from all decades instead of mostly from the last few years.
async function findSongs(d, n = songCount(d), has = null, spread = false) {
  const used = usedSongs();
  if (d.pool === 'demo') return shuffle(sound.demoTracks()).slice(0, n);
  // Every pool that is a list in the game: it can go on for as long as the game lasts.
  const list = { hits: k => pickHits(k, used, spread), years: k => pickYears(k, d.from, Math.min(d.to + 9, NOW), used), anime: k => pickAnime(k, used, d.anime === 'all'), genre: k => pickGenres(k, d.genres, used) }[d.pool];
  if (list) {
    const fresh = has ? list(Infinity).filter(s => !has.has(songKey(s))).slice(0, n + SPARE) : list(n + SPARE);
    return fresh.length || !has ? spotify.resolveSongs(fresh, n) : [];
  }
    if (d.pool === 'mine') return spotify.loadTracks({ type: d.mine.type, id: d.mine.id }, n);
  const theirs = (d.mode === 'duel' ? app.guestPool : d.second) ?? [];
  const names = (d.mode === 'duel' ? [app.name, app.peer.name] : d.names).map((name, i) => cleanName(name, `Player ${i + 1}`));
  const mine = await spotify.myTaste().catch(e => { if (e.empty && theirs.length) return []; throw e; });
  if (sameList(mine, theirs)) {
    if (d.mode === 'shared') throw new Error('Both sign-ins used the same Spotify account. Press Change next to the player whose account is wrong, and choose "Not you?" on Spotify\'s page.');
    app.guestPool = null; save(); tellLobby();
    throw new Error(`Both sign-ins used the same Spotify account. Sign in again, and choose "Not you?" on Spotify's page to switch to ${names[1]}'s account.`);
  }
  if (!mine.length) app.notice = `Spotify knows no songs of ${names[0]} yet, so these are all from ${names[1]}`;
  return shuffle(mixPools(mine, theirs, n, used));
}
// The most played songs tell whose account it is. Of the liked songs only some are read, so those may differ.
const sameList = (...lists) => {
  const [a, b] = lists.map(list => list.filter(t => t.top)), keys = new Set(a.map(songKey));
  return a.length >= 5 && a.length === b.length && b.every(t => keys.has(songKey(t)));
};

let search = 0;
async function startGame() {
  if (!gameById(gameOf(app.draft)).classic) return startMode();
  const d = app.draft, id = ++search;
  if (d.pool === 'demo') warmUp('demo'); else warmSpotify();
  app.notice = ''; app.error = ''; app.busy = d.pool === 'demo' ? 'Cueing the tunes' : 'Finding songs'; render();
  try {
    const tracks = await findSongs(d);
    if (id !== search) return;
    if (!tracks?.length) throw new Error('No songs were found there. Try another choice.');
    const names = d.mode === 'duel'
      ? twoNames(cleanName(app.name, 'Player 1'), cleanName(app.peer.name, 'Player 2'))
      : twoNames(cleanName(d.names[0], 'Player 1'), cleanName(d.names[1], 'Player 2'));
    app.role = d.mode === 'duel' ? 'host' : 'shared';
    if (gameOf(d) === 'random') for (const t of tracks) t.clip = { ...t.clip, at: randomSpot(t.clip.length) };
    endPlay(); app.G = null;
    app.S = newGame({ mode: d.mode, names, tracks, ladder: d.ladder, race: gameOf(d) === 'nonstop' }); app.S.game = gameOf(d);
    if (app.role === 'host') app.room?.send({ t: 'new' });
    if (d.pool !== 'demo') remember(tracks);
    app.busy = ''; app.v = null; ui.dial = null;
    keepAwake(); changed(); improveYears(app.S);
    if (app.notice) toast(app.notice);
    else if (tracks.length < songCount(d)) toast(`Playing ${tracks.length} ${tracks.length === 1 ? 'song' : 'songs'}, that is all there was`);
  } catch (e) {
    if (id !== search) return;
    app.busy = ''; app.error = e?.message || 'Something went wrong while finding songs.'; say(app.error); render();
    $('.problem')?.scrollIntoView({ block: 'nearest' });
  }
}

// Spotify dates remasters by their reissue, so better years are looked up while the game runs.
async function improveYears(S) {
  for (let i = S.round; i < S.tracks.length; i++) {
    const t = S.tracks[i];
    if (t.clip.kind !== 'spotify' || t.fixedYear || t.yearChecked) continue;
    const year = await spotify.originalYear(t).catch(() => null);
    if (app.S !== S) return;
    t.yearChecked = true;
    if (Number.isInteger(year) && year !== t.year && setYear(S, i, year)) changed();
  }
}

let lock = null;
async function keepAwake() { try { if (!lock || lock.released) lock = await navigator.wakeLock.request('screen'); } catch { /* optional */ } }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && ['game', 'play'].includes(app.screen)) keepAwake(); });

/* ---------- two phones ---------- */

const isText = (s, max) => typeof s === 'string' && s.trim() !== '' && s.length <= max;
function cleanTrack(t) {
  if (!t || !isText(t.title, 200) || !Array.isArray(t.artists) || !t.artists.length || t.artists.length > 10) return null;
  if (!t.artists.every(a => isText(a, 100)) || !Number.isInteger(t.year) || t.year < 1900 || t.year > NOW) return null;
  if (typeof t.uri !== 'string' || !/^spotify:track:[A-Za-z0-9]{22}$/.test(t.uri)) return null;
  const cover = typeof t.cover === 'string' && /^https:\/\/i\.scdn\.co\/image\/\w+$/.test(t.cover) ? t.cover : null;
  return { title: t.title, artists: [...t.artists], year: t.year, cover, clip: { kind: 'spotify', uri: t.uri }, ...(t.top === true && { top: true }) };
}
const safeCover = url => typeof url === 'string' && /^https:\/\/[\w.-]+\/[\w./?=&%-]*$/.test(url) ? url : null;

function connect(seat) {
  app.room?.close();
  app.link = 'connecting'; app.peer.on = false;
  // Without a server of our own the phones talk to each other directly.
  app.room = new (app.static ? DirectRoom : Room)((event, d) => {
    if (event === 'seated') {
      app.link = 'ok'; app.peer.on = d.peer;
      if (app.screen === 'join') app.error = '';      // elsewhere it may hold a sign-in problem that nobody has read yet
      app.seat = { code: d.code, key: app.room.key };
      if (app.role === 'guest') {
        device.set('seat', app.seat);
        if (app.screen === 'join' || app.screen === 'home') app.screen = 'guest';
      }
      if (d.peer) greet();
      save();
    }
    if (event === 'peer') { app.peer.on = d; if (d) greet(); else { audio.remote = null; if (app.role === 'host' && !app.S) app.room.freeSeat(); } }
    if (event === 'offline') { app.link = 'offline'; app.peer.on = false; if (app.screen === 'join') app.error = app.static ? 'The phones cannot reach each other yet. Still trying. The same Wi-Fi works best.' : 'The server cannot be reached. Still trying.'; }
    if (event === 'looking' && app.screen === 'join') app.error = `Looking for room ${app.code}. The other phone has to have the game open.`;
    if (event === 'fail') return failed(d);
    if (event === 'msg') { try { hear(d); } catch (e) { console.warn('Ignored a message from the other phone', e); } }
    render();
  }, app.broker);
  seat ? app.room.join(seat.code, seat.key) : app.room.create();
}
const reasons = {
  missing: 'There is no room with that code. Check it with the other player.',
  taken: 'That room already has two players. Ask for a new one.',
  full: 'The server has no free rooms right now. Try again later.',
  elsewhere: 'This game was opened in another tab. Close that tab to go on here.',
};
function failed(why) {
  app.peer.on = false;
  if (why === 'missing' && app.role === 'host') {          // the server restarted: open a new room, keep the game
    toast('The room was restarted, so it has a new code'); app.menu = app.screen === 'game';
    return connect();
  }
  app.link = why === 'elsewhere' ? 'elsewhere' : 'ok';
  if (app.role === 'guest' && why !== 'elsewhere') { const code = app.seat?.code ?? app.code; leave(true); app.code = code; app.screen = 'join'; }
  app.error = reasons[why] ?? 'The room could not be opened.';
  say(app.error); render();
}

function greet() {
  if (app.role === 'guest') return app.room.send({ t: 'hello', name: cleanName(app.name, 'Player 2') });
  if (app.S) tellNames();
  app.room.send(app.S ? { t: 'view', v: viewFor(app.S, 1) } : lobbyFor());
}
const lobbyFor = () => ({
  t: 'lobby', host: cleanName(app.name, 'Player 1'), songs: songsLabel(app.draft), demo: app.draft.pool === 'demo',
  needPool: app.draft.pool === 'both', gotPool: !!app.guestPool, setup: app.screen !== 'lobby',
});
// What the guest's phone may suggest: the names in this game, in alphabetical order, so they say nothing about what comes when.
const tellNames = () => app.role === 'host' && app.room?.send({ t: 'names', songs: app.S.tracks.map(t => ({ title: t.title, artists: t.artists })).sort((a, b) => a.title.localeCompare(b.title)) });
const tellLobby = () => { if (app.role === 'host' && !app.S) app.room?.send(lobbyFor()); };

const GUEST_ACTIONS = ['guess', 'year', 'next', 'giveup', 'drop'];
function hear(d) {
  if (!d || typeof d !== 'object') return;
  if (d.t === 'bye') {
    if (app.role === 'guest') { const name = app.lobby?.host ?? app.v?.names[0] ?? 'The host'; leave(true); app.error = `${name} closed the room.`; say(app.error); }
    else { app.peer = { on: false, name: app.peer.name, left: true }; app.guestPool = null; }
    return;
  }
  if (app.role === 'host') {
    if (d.t === 'hello') { app.peer = { on: true, name: cleanName(d.name, 'Player 2') }; save(); }
    if (d.t === 'pool') takePool(d);
    if (d.t === 'swap' && app.S && app.screen === 'game' && !app.busy && gameById(d.game)?.classic) { toast(`${app.peer.name} picked ${gameById(d.game).name}`); swapTo(d.game); }
    if (d.t === 'refused' && !app.S) { app.peer.refused = true; render(); say(`Spotify does not know ${app.peer.name} yet.`); }
    if (d.t === 'act' && app.S && GUEST_ACTIONS.includes(d.a?.type)) {
      const { type, round, stage, title, artist, year } = d.a, line = s => String(s ?? '').slice(0, 120);
      const a = { type, round, stage: Number(stage) };
      if (type === 'guess') Object.assign(a, { title: line(title), artist: line(artist) });
      if (type === 'year') a.year = clamp(Math.round(Number(year)), app.S.yearMin, app.S.yearMax);
      if (apply(app.S, 1, a)) changed(); else greet();
    }
    return;
  }
  if (d.t === 'lobby') {
    if (app.screen === 'game') { stopClip(); app.v = null; app.screen = 'guest'; ui.dial = null; }
    app.lobby = d; app.peer.name = cleanName(d.host, 'Player 1');
    if (d.needPool && !d.gotPool && signedIn() && (app.guest.addPool || (app.guest.pool === '' && !app.guest.asked))) { app.guest.asked = true; addMySongs(); }      // connected already: the songs come by themselves
    if (d.gotPool) app.guest.pool = '';
    save();
  }
  if (d.t === 'new' && app.screen === 'game') { stopClip(); audio.remote = null; app.v = null; app.screen = 'guest'; ui.dial = null; }     // a new game follows
  if (d.t === 'view' && d.v?.r && Array.isArray(d.v.names)) { app.peer.name = d.v.names[0]; keepAwake(); show(d.v, !app.v); }
  if (d.t === 'again' && !app.v && signedIn() && app.guest.pool === 'refused') addMySongs();
  if (d.t === 'names' && Array.isArray(d.songs)) app.names = d.songs.slice(0, 100).filter(s => typeof s?.title === 'string' && Array.isArray(s.artists) && s.artists.length && s.artists.every(a => typeof a === 'string'));
  if (d.t === 'sound') {
    const secs = clamp(Number(d.secs) || 0, 0, 400);
    audio.remote = secs && !ownSound() ? { since: performance.now(), secs, open: !!d.open } : null;
    if (secs) tick();
  }
}

const MAX_POOL = 150;
let incoming = [];
function takePool({ part, parts, tracks }) {
  if (!Array.isArray(tracks) || !Number.isInteger(part) || !Number.isInteger(parts) || parts > 12) return;
  if (part === 0) incoming = [];
  incoming.push(...tracks.slice(0, MAX_POOL).map(cleanTrack).filter(Boolean));
  if (part !== parts - 1) return;
  app.guestPool = incoming.length ? incoming.slice(0, MAX_POOL) : null;
  incoming = []; app.peer.refused = false; save(); tellLobby();
  if (app.guestPool) say(`${app.peer.name}'s songs are added.`);
}
async function addMySongs() {
  app.guest.addPool = false; app.guest.pool = 'busy'; app.error = ''; render();
  try {
    const tracks = (await spotify.myTaste()).slice(0, MAX_POOL).map(t => ({ title: t.title, artists: t.artists.slice(0, 10), year: t.year, cover: t.cover, uri: t.clip.uri, top: !!t.top }));
    if (!tracks.length) throw new Error('Spotify has no top or liked songs for this account yet.');
    const chunks = [[]], size = x => new TextEncoder().encode(JSON.stringify(x)).length;
    for (const t of tracks) { if (size([...chunks.at(-1), t]) > 20_000) chunks.push([]); chunks.at(-1).push(t); }
    const sent = chunks.every((part, i) => app.room.send({ t: 'pool', part: i, parts: chunks.length, tracks: part }));
    app.guest.pool = sent ? 'sent' : '';
    if (!sent) throw new Error('The connection dropped. Try again.');
  } catch (e) {
    app.guest.pool = '';
    // Spotify only lets in the accounts on the app's list, and only the host can add one.
    if (e.status === 403) { app.guest.pool = 'refused'; app.room?.send({ t: 'refused' }); } else app.error = e.message;
  }
  save(); render();
}

function leave(quiet = false) {
  stopClip(); search++; endPlay();
  if (!quiet) app.room?.send({ t: 'bye' });
  app.room?.leave();
  if (app.role === 'guest') device.set('seat', null);
  Object.assign(app, { room: null, seat: null, role: null, S: null, v: null, G: null, busy: '', link: 'ok', lobby: null, guestPool: null, code: '',
    peer: { on: false, name: '' }, guest: { sound: 'host', pool: '' } });
  ui.dial = null; ui.deadline = null; ui.seen = 0; audio.remote = null;
  if (location.search) try { history.replaceState(null, '', location.pathname); } catch { /* sandboxed */ }
  try { lock?.release(); } catch { /* optional */ }
  go('home');
}

/* ---------- Spotify sign-in leaves the page and comes back ---------- */

async function signIn(slot) {
  app.error = ''; save();
  // With two people on one screen, Spotify has to ask who is signing in, whoever goes first.
  const choose = !!slot || (app.draft.pool === 'both' && app.draft.mode === 'shared');
  try { await spotify.login(snapshot(), { slot, choose }); } catch (e) { app.error = e.message; render(); }
}
function restore(s) {
  app.draft = { ...blankDraft(), ...s.draft };
  app.draft.second ??= device.get('second');
  Object.assign(app, { role: s.role, S: s.S ?? null, seat: s.seat ?? null, name: s.name ?? app.name, code: s.code ?? app.code, screen: Object.hasOwn(screens, s.screen) ? s.screen : 'home',
    guestPool: s.guestPool ?? null, guest: { sound: 'host', pool: '', ...s.guest } });
  app.peer.name = s.peerName ?? '';
  ui.deadline = s.deadline ?? null;
  if (app.guest.pool === 'busy') app.guest.pool = '';
  if (app.role === 'guest') app.screen = 'guest';
  if (app.S) {
    ui.seen = app.S.seq;
    app.screen = 'game'; show(viewFor(app.S, me()), true); improveYears(app.S);
  } else if (s.G?.S && gameById(s.G.id)?.id !== 'classic' && gameById(s.G.id)) {
    app.G = s.G; app.role = 'shared'; app.screen = 'play'; resumePlay();
  } else if (app.screen === 'play') app.screen = 'setup';
  if (app.S || app.G ? (app.S ?? app.G.S).tracks?.[0]?.clip.kind === 'spotify' : app.role === 'guest' && app.guest.sound === 'own') {
    warmSpotify();
    if (app.role !== 'guest') { audio.player = playerFor('spotify'); audio.player.stop()?.catch?.(() => {}); }   // a clip may still run in the Spotify app
  }
  if (app.seat) connect(app.seat);
  else if (app.screen === 'lobby') app.screen = 'setup';
}

const NO_APP = 'No Spotify app found. Open the Spotify app on this phone, play any song and pause it. Then come back here and press Refresh.';
async function refreshDevices() {
  app.devices = 'busy'; app.listError = ''; render();
  try {
    app.devices = await spotify.listDevices();
    say(app.devices.length ? `Found ${app.devices.map(d => d.name).join(', ')}.` : NO_APP);
  } catch (e) { app.devices = []; app.listError = e.message; }
  render(); $('.notice')?.scrollIntoView({ block: 'center' });
}
async function refreshPlaylists() {
  app.playlists = 'busy'; render();
  try { app.playlists = await spotify.listPlaylists(); } catch (e) { app.playlists = null; app.error = e.message; }
  render();
}

/* ---------- pieces ---------- */

const icon = {
  back: html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 4 7 12l8 8" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
  menu: html`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 6.5h14M5 12h14M5 17.5h14" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>`,
  one: html`<svg viewBox="0 0 48 60" aria-hidden="true"><rect x="8" y="2" width="32" height="56" rx="7" fill="#14110f"/><path d="M12 10a4 4 0 0 1 4-4h16a4 4 0 0 1 4 4v20H12z" fill="#1f3fd6"/><path d="M12 30h24v20a4 4 0 0 1-4 4H16a4 4 0 0 1-4-4z" fill="#ff5a3c"/><circle cx="24" cy="30" r="7" fill="#14110f"/><circle cx="24" cy="30" r="2.4" fill="#ffd23f"/></svg>`,
  two: html`<svg viewBox="0 0 72 60" aria-hidden="true"><g transform="rotate(-9 20 30)"><rect x="6" y="6" width="28" height="48" rx="6" fill="#14110f"/><rect x="10" y="10" width="20" height="40" rx="3" fill="#ff5a3c"/></g><g transform="rotate(9 52 30)"><rect x="38" y="6" width="28" height="48" rx="6" fill="#14110f"/><rect x="42" y="10" width="20" height="40" rx="3" fill="#1f3fd6"/></g><circle cx="36" cy="30" r="8" fill="#14110f" stroke="#fff" stroke-width="2"/><circle cx="36" cy="30" r="2.6" fill="#ffd23f"/></svg>`,
};

const arc = (from, to, r = 92) => {
  const at = turn => { const a = turn * 2 * Math.PI - Math.PI / 2; return `${(100 + r * Math.cos(a)).toFixed(2)} ${(100 + r * Math.sin(a)).toFixed(2)}`; };
  return `M${at(from)}A${r} ${r} 0 ${to - from > .5 ? 1 : 0} 1 ${at(to)}`;
};
// The record: one ring segment per clip length, grooves, and the yellow label that carries the text.
function disc({ stages = 0, stage = -1, full = 0, playing = null }) {
  return html`<svg class="disc" viewBox="0 0 200 200" aria-hidden="true">
    <circle cx="100" cy="100" r="100" fill="#14110f"/>
    ${Array.from({ length: stages }, (_, i) => {
      const d = arc(i / stages + .012, (i + 1) / stages - .012);
      const part = i === stage && playing ? playing.part * 100 : i < full ? 100 : 0;
      return html`<path d="${d}" fill="none" stroke="#4a423b" stroke-width="7"/><path d="${d}" fill="none" stroke="${i === stage ? '#ffd23f' : '#fff'}" stroke-width="7" pathLength="100" stroke-dasharray="${part} 200" ${i === stage ? html`id="arc"` : ''}/>`;
    })}
    <g class="spin">
      ${[82, 76, 70, 64, 58, 52, 46].map((r, i) => html`<circle cx="100" cy="100" r="${r}" fill="none" stroke="${i % 3 ? '#2b2622' : '#3b342e'}" stroke-width="1.4"/>`)}
      <path d="M100 100 71 26a80 80 0 0 1 27-6zM100 100l29 74a80 80 0 0 1-27 6z" fill="#fff" opacity=".13"/>
      <circle cx="100" cy="100" r="39" fill="#ffd23f"/>
      <path d="M100 65a35 35 0 0 1 30 17M100 135a35 35 0 0 1-30-17" fill="none" stroke="#14110f" stroke-width="2.5" stroke-linecap="round"/>
    </g></svg>`;
}
const arm = html`<svg class="arm" viewBox="0 0 60 130" aria-hidden="true"><path d="M44 16v58L22 108" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/><path d="m27 99-13 20" stroke="#14110f" stroke-width="13" stroke-linecap="round"/><path d="m27 99-13 20" stroke="#fff" stroke-width="7" stroke-linecap="round"/><circle cx="44" cy="16" r="13" fill="#fff" stroke="#14110f" stroke-width="3"/><circle cx="44" cy="16" r="4" fill="#14110f"/></svg>`;

function recordFor(v, { mute = false } = {}) {
  const r = v.r, secs = v.ladder[r.stage], more = r.stage && !r.heard ? secs - v.ladder[r.stage - 1] : 0, now = v.phase === 'listen' ? sounding() : null;
  const state = now ? 'playing' : audio.starting || (audio.warming && !mute) ? 'starting' : 'idle';
  return html`<button class="record ${state} ${!r.heard && !now && !mute ? 'inviting' : ''}" data-key="record" data-act="play"
      aria-label="${now ? 'Playing' : mute ? `${v.names[0]} plays the ${secs} second clip` : more ? `Play ${more} more seconds` : `Play the first ${secs} ${secs === 1 ? 'second' : 'seconds'}`}">
    ${disc({ stages: v.ladder.length, stage: r.stage, full: r.stage + (r.heard ? 1 : 0), playing: now })}
    <span class="label"><small>${now ? (now.left === 'on' ? 'Plays' : 'Listen') : state === 'starting' ? 'Cueing' : r.heard ? 'Again' : mute ? 'Next up' : 'Play'}</small>
      ${now ? html`<b id="left">${now.left}</b>` : html`<b>${lastPart(v) ? 'on' : html`${more ? '+' : ''}${more || secs}s`}</b>`}</span>
    ${arm}</button>`;
}

const problem = message => message && html`<p class="problem" role="alert">${message}</p>`;
const trouble = again => {
  const v = app.v, skip = again === 'play' && !v.r.heard && app.role !== 'guest';
  return audio.error && html`<div class="trouble" role="alert"><p>${audio.error}</p><div class="row">
    <button class="btn small" data-act="${again}">Try again</button><button class="btn small plain" data-act="menu">Change sound</button>${skip && html`<button class="btn small plain" data-act="skip">Skip song</button>`}</div></div>`;
};

const field = (id, label, extra) => html`<label class="field" data-key="${id}"><span>${label}</span><input id="${id}" data-key="${id}" ${extra}></label>`;
const guessInput = (next, keys) => html`${keys && html`inputmode="none"`} type="text" maxlength="100" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="${next}"`;

function guessFields(v, p) {
  const shared = v.mode === 'shared', key = `${v.round}-${v.r.stage}-${v.r.turn}`;
  const open = partsOf(v).filter(part => v.r.got[p][part] === undefined && !(shared && v.r.got[1 - p][part] !== undefined));
  return partsOf(v).map(part => {
    if (open.includes(part)) return html`<div class="slot" data-key="${key}-${part}">${field(`g-${part}`, part === 'title' ? 'Song' : partName(part), guessInput(part === open.at(-1) ? 'go' : 'next', shared && !ui.ownKeys))}${$(`#g-${part}`)?.value && html`<button type="button" class="wipe" data-key="wipe" data-act="wipe" data-part="${part}" aria-label="Clear ${part === 'title' ? 'the song' : `the ${partName(part).toLowerCase()}`}">${cross}</button>`}</div>`;
    const by = v.r.got[p][part] !== undefined ? p : 1 - p;
    return html`<p class="found p${by}" data-key="found-${part}"><span>${partName(part)} found${shared ? ` by ${v.names[by]}` : ''}</span><b>+${v.r.got[by][part]}</b></p>`;
  });
}

// "Title" and "Artist" tags under a name, filled once that player has them.
const tags = (v, p) => html`<span class="tags">${partsOf(v).map(part => html`<i class="${v.r.got[p][part] !== undefined ? 'has' : ''}">${partName(part)}</i>`)}</span>`;

function dial(v, p, flipped = false) {
  const year = clamp(ui.dial.years[p], v.yearMin, v.yearMax), wide = v.yearMax - v.yearMin > 100;
  const first = Math.ceil((year - 26) / 10) * 10, decades = Array.from({ length: 6 }, (_, i) => first + i * 10).filter(d => d >= v.yearMin && d <= v.yearMax);
  const step = (n, label) => html`<button type="button" data-act="dial" data-p="${p}" data-n="${n}" aria-label="${n < 0 ? 'Back' : 'Forward'} ${Math.abs(n)} ${Math.abs(n) === 1 ? 'year' : 'years'}">${label}</button>`;
  return html`<div class="dial" data-key="dial${p}">
    <output class="dial-year" aria-label="Year">${year}</output>
    <div class="ruler" data-ruler="${p}" data-flip="${flipped ? 1 : ''}" aria-hidden="true"><div class="ticks" style="background-position-x:calc(50% - ${(year % 10) * 9}px)"></div>
      ${decades.map(d => html`<span data-key="d${d}" style="transform:translateX(${(d - year) * 9}px)">${d}</span>`)}<i></i></div>
    <div class="steps">${wide && step(-50, '-50')}${step(-10, '-10')}${step(-1, '-1')}${step(1, '+1')}${step(10, '+10')}${wide && step(50, '+50')}</div>
  </div>`;
}

function soundPicker() {
  const { type, id } = app.output, list = Array.isArray(app.devices) ? app.devices : [];
  const known = list.some(d => d.id === id), option = (on, attrs, name, note) => html`<button type="button" class="line" aria-pressed="${yes(on)}" ${attrs}><span><b>${name}</b>${note && html`<small>${note}</small>`}</span></button>`;
  return html`<div class="lines">
    ${option(type === 'browser', html`data-act="output"`, 'This browser', 'Needs Spotify Premium')}
    ${type === 'browser' && !list.length && option(false, html`data-act="devices"`, 'The Spotify app', 'On this phone or another device. Press to find it')}
    ${type === 'device' && !known && option(true, html`data-act="output" data-id="${id}" data-name="${app.output.name}"`, app.output.name, Array.isArray(app.devices) ? 'Not found just now' : 'Chosen last time')}
    ${list.map(d => option(type === 'device' && d.id === id, html`data-act="output" data-id="${d.id}" data-name="${d.name}"`, d.name, `Spotify app, ${String(d.type).toLowerCase()}`))}
    </div>
    <button type="button" class="btn small plain" data-act="devices" ${app.devices === 'busy' && html`disabled`}>${app.devices === 'busy' ? 'Looking' : app.devices ? 'Refresh devices' : 'Find Spotify apps'}</button>
    ${problem(app.listError)}
    ${Array.isArray(app.devices) && !list.length && !app.listError && html`<p class="notice">${NO_APP}</p>`}
    <p class="hint">Choose the Spotify app if this browser stays silent, which can happen on an iPhone. No peeking at the app or the lock screen.</p>`;
}

const genreNames = d => { const names = GENRES.filter(g => d.genres.includes(g.id)).map(g => g.name); return names.length > 3 ? `${names.length} genres` : names.join(', ') || 'By genre'; };
const decadeName = d => `${d}s`;
function songsLabel(d) {
  return { demo: 'Demo tunes', hits: 'Big hits', anime: 'Anime', genre: genreNames(d), both: 'Both of you', years: `${decadeName(d.from)} to ${decadeName(d.to)}`, mine: d.mine?.name ?? 'My music' }[d.pool];
}

/* ---------- screens ---------- */

const poster = (inside, cls = '') => html`<header class="poster ${cls}">${inside}</header>`;
const nameField = value => field('name', 'Your name', html`type="text" value="${value}" maxlength="14" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="done" data-bind="name"`);

// Who is connected to Spotify, on the main page. The other player can connect here, or on their own phone.
const ticked = html`<svg class="tick" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 13 5 5L20 7" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
function accounts() {
  if (!app.clientId || !canSignIn()) return '';
  const second = !!app.draft.second?.length, ok = [signedIn(), second];
  const row = (p, name, note, button) => html`<div class="who-slot p${p}" data-key="acc${p}"><span><b>${name}</b><small>${note}</small></span>${ok[p] && ticked}${button}</div>`;
  return html`<section class="accounts" data-key="accounts"><h2>Spotify</h2>
    ${row(0, cleanName(app.name, 'You'), ok[0] ? 'Connected' : 'Plays the music, needs Premium', ok[0] ? html`<button type="button" class="btn small" data-act="signout" aria-label="Sign out of Spotify">Sign out</button>` : html`<button type="button" class="btn small" data-act="signin" data-slot="other" aria-label="Connect your Spotify">Connect</button>`)}
    ${row(1, 'Player 2', second ? 'Songs added' : 'Adds their own songs', second ? html`<button type="button" class="btn small" data-act="forget" aria-label="Remove player 2's songs">Remove</button>` : html`<button type="button" class="btn small" data-act="signin" data-slot="second" aria-label="Connect player 2's Spotify">Connect</button>`)}
    <p class="hint">One phone: player 2 taps Connect here and signs in. Two phones: player 2 opens this page on their own phone and connects in the top row.</p>
    <details class="how" data-key="letin"><summary>Player 2 can't sign in?</summary>${letIn("player 2's")}</details></section>`;
}

const screens = {
  home: () => html`<main class="home">
    ${poster(html`<h1><span>Needle</span><span>Drop</span></h1><div class="record show">${disc({})}${arm}</div>`)}
    <div class="sheet">
      ${problem(app.error)}
      ${alone() ? html`
        <button class="btn big" data-act="new" data-mode="shared">Play on this phone</button>
        ${app.preview && html`<p class="hint center">Preview with demo tunes. Spotify and two phones work once you host it.</p>`}`
      : html`${nameField(app.name)}
        <div class="modes">
          <button data-act="new" data-mode="shared">${icon.one}<b>One phone</b><small>Share it, buzz first</small></button>
          <button data-act="new" data-mode="duel">${icon.two}<b>Two phones</b><small>${app.static ? 'Send a link, both play' : 'Or a computer and a phone'}</small></button></div>
        ${accounts()}
        <form class="join" data-form="join" autocomplete="off">
          ${field('code', 'Have a code?', html`type="text" placeholder="ABCD" value="${app.code}" maxlength="4" autocomplete="off" autocorrect="off" autocapitalize="characters" spellcheck="false" enterkeyhint="go" data-bind="code"`)}
          <button class="btn">Join</button></form>`}
      <details class="how"><summary>How to play</summary>
        <p><b>Classic.</b> A song plays for a few seconds. Name the title or the artist. If nobody gets it, the song plays on after three seconds, for fewer points. The last part plays until one of you passes, and you can guess as often as you like. You have 13 seconds to answer. Buzzed too early? Cancel, and the song plays on. If one of you presses Pass, the other has 5 seconds, then you guess the year. Skip goes to the next song at once. Buzzed but no idea? Give up, and the other one answers.</p>
        <p>After you buzz, say the answer out loud. Or type a few letters and tap the right one.</p>
        <p>Then both of you guess the year. Close counts, and so do typos. The chorus plays until the next song.</p>
        <p><b>Random spot.</b> The same, but the song starts somewhere in the middle.</p>
        <p><b>Non-stop.</b> The song just plays. The first right answer takes it: 100 points for the title, 100 for the artist. No year to guess.</p>
        <p>On one phone there are more games under "Which game?".</p>
        ${GAMES.filter(g => g.how).map(g => html`<p><b>${g.name}.</b> ${g.how}</p>`)}</details>
      ${pageVersion !== 'dev' && html`<p class="hint center">Version ${pageVersion.replace(/^\d{4}(\d\d)(\d\d)(\d\d)(\d\d)-.*$/, (all, m, d, h, min) => `${Number(d)}.${Number(m)}. ${h}:${min} UTC`)}</p>`}
    </div></main>`,

  join: () => html`<main class="home">
    ${poster(html`<h1 class="room"><small>Join room</small><span>${app.code || 'ABCD'}</span></h1><div class="record show">${disc({})}${arm}</div>`)}
    <form class="sheet" data-form="join" autocomplete="off">
      ${problem(app.error)}
      ${nameField(app.name)}
      ${field('code', 'Room code', html`type="text" value="${app.code}" maxlength="4" autocomplete="off" autocorrect="off" autocapitalize="characters" spellcheck="false" data-bind="code"`)}
      <button class="btn big" ${app.link === 'connecting' && html`disabled`}>${app.link === 'connecting' ? 'Joining' : 'Join the game'}</button>
      ${app.clientId && canSignIn() && html`<div class="who-slot p1" data-key="acc"><span><b>Your Spotify</b><small>${signedIn() ? 'Connected' : 'Adds your top and liked songs'}</small></span>${signedIn() ? ticked : html`<button type="button" class="btn small" data-act="signin" data-slot="other">Connect</button>`}</div>`}
      <button type="button" class="btn plain" data-act="home">Start my own game</button></form></main>`,

  setup: setupScreen,
  play: playScreen,
  lobby: lobbyScreen,
  guest: guestScreen,
  game: () => {
    const v = app.v;
    if (!v) return html`<main class="wait"><p>Waiting for the game.</p></main>`;
    if (v.phase === 'over') return overScreen(v);
    if (v.phase === 'reveal') return revealScreen(v);
    if (v.mode === 'duel') return duelScreen(v);
    return v.phase === 'listen' ? tableScreen(v) : v.phase === 'answer' ? answerScreen(v) : yearsScreen(v);
  },
};

const art = {
  hits: html`<svg viewBox="0 0 120 60" aria-hidden="true"><path d="M8 60V38h18v22zM34 60V24h18v36zM60 60V8h18v52zM86 60V30h18v30z" fill="#ffd23f"/></svg>`,
  both: html`<svg viewBox="0 0 120 60" aria-hidden="true"><circle cx="46" cy="30" r="26" fill="#ff5a3c"/><circle cx="76" cy="30" r="26" fill="#1f3fd6"/><path d="M61 8.8a26 26 0 0 1 0 42.4 26 26 0 0 1 0-42.4z" fill="#ffd23f"/></svg>`,
  genre: html`<svg viewBox="0 0 120 60" aria-hidden="true">${[['#ff5a3c', 14, -10], ['#fff', 40, -3], ['#ffd23f', 66, 4]].map(([fill, x, turn]) => html`<g transform="rotate(${turn} ${x + 20} 34)"><rect x="${x}" y="12" width="40" height="40" rx="3" fill="${fill}"/><circle cx="${x + 20}" cy="32" r="13" fill="#14110f"/><circle cx="${x + 20}" cy="32" r="4" fill="${fill}"/></g>`)}</svg>`,
  anime: html`<svg viewBox="22 74 156 70" preserveAspectRatio="xMidYMid slice" aria-hidden="true"><path d='M0 0h200v236H0z' fill='#79c2ff'/><path d='M46 70C20 96 22 150 8 178c16 2 24-4 28-10-2 16-8 26-14 34 26 0 44-12 52-28h52c8 16 26 28 52 28-6-8-12-18-14-34 4 6 12 12 28 10-14-28-12-82-38-108z' fill='#e0592a' stroke='#1a1440' stroke-width='4' stroke-linejoin='round' stroke-linecap='round'/><path d='M84 150v26c-26 6-52 12-60 62h152c-8-50-34-56-60-62v-26z' fill='#ffe3d3' stroke='#1a1440' stroke-width='4' stroke-linejoin='round' stroke-linecap='round'/><path d='M80 176c-30 6-52 16-58 62h156c-6-46-28-56-58-62l-20 34z' fill='#fff' stroke='#1a1440' stroke-width='4' stroke-linejoin='round' stroke-linecap='round'/><path d='M78 173l-22 12 14 26 30 4 30-4 14-26-22-12-22 36z' fill='#33418f' stroke='#1a1440' stroke-width='4' stroke-linejoin='round' stroke-linecap='round'/><path d='M66 186l12 18 22 4 22-4 12-18' fill='none' stroke='#fff' stroke-width='3'/><path d='M100 208l-22-7v22zM100 208l22-7v22z' fill='#ff3f7f' stroke='#1a1440' stroke-width='4' stroke-linejoin='round' stroke-linecap='round'/><circle cx='100' cy='210' r='6' fill='#ff3f7f' stroke='#1a1440' stroke-width='4' stroke-linejoin='round' stroke-linecap='round'/><path d='M86 158q14 14 28 0v10q-14 12-28 0z' fill='#f2b59d'/><path d='M56 84C54 118 60 134 74 146 84 155 93 162 100 163c7-1 16-8 26-17 14-12 20-28 18-62z' fill='#ffe9db' stroke='#1a1440' stroke-width='4' stroke-linejoin='round' stroke-linecap='round'/><path d='M60 86h80v12q-10 8-18-2-10 12-22 2-12 10-22-2-8 10-18 2z' fill='#f7c4ac'/><g fill='#ff8f9f' opacity='.65'><ellipse cx='70' cy='133' rx='9' ry='4.500'/><ellipse cx='130' cy='133' rx='9' ry='4.500'/></g><g stroke='#e8536f' stroke-width='1.800' stroke-linecap='round'><path d='M67 135l2-4M72 135l2-4M127 135l2-4M132 135l2-4'/></g><g transform='matrix(-1.12 0 0 1.12 78 112)'><path d='M-15-6C-12-19 10-20 15-6c2 9-2 19-9 22-6 2-13 1-17-4-4-5-5-12-4-18z' fill='#fff'/><clipPath id='card-e78'><path d='M-15-6C-12-19 10-20 15-6c2 9-2 19-9 22-6 2-13 1-17-4-4-5-5-12-4-18z'/></clipPath><g clip-path='url(#card-e78)'><ellipse cy='1' rx='11.500' ry='16.500' fill='#c65bff'/><path d='M-12-2a11.500 16.500 0 0 1 24 0q-12-7-24 0z' fill='#5b1fa6'/><ellipse cy='10' rx='7.500' ry='6' fill='#f7b2ff'/><ellipse cy='0' rx='4.500' ry='7' fill='#1a1440'/></g><ellipse cx='-4.500' cy='-7' rx='4.200' ry='5' fill='#fff'/><circle cx='5' cy='8' r='2.300' fill='#fff'/><path d='M-16-3C-13-20 9-22 16-8l5-4M16-8l6 0' fill='none' stroke='#1a1440' stroke-width='4.500' stroke-linecap='round' stroke-linejoin='round'/><path d='M-8 16.500q7 2.500 13-1' fill='none' stroke='#1a1440' stroke-width='2' stroke-linecap='round'/></g><g transform='matrix(1.12 0 0 1.12 122 112)'><path d='M-15-6C-12-19 10-20 15-6c2 9-2 19-9 22-6 2-13 1-17-4-4-5-5-12-4-18z' fill='#fff'/><clipPath id='card-e122'><path d='M-15-6C-12-19 10-20 15-6c2 9-2 19-9 22-6 2-13 1-17-4-4-5-5-12-4-18z'/></clipPath><g clip-path='url(#card-e122)'><ellipse cy='1' rx='11.500' ry='16.500' fill='#c65bff'/><path d='M-12-2a11.500 16.500 0 0 1 24 0q-12-7-24 0z' fill='#5b1fa6'/><ellipse cy='10' rx='7.500' ry='6' fill='#f7b2ff'/><ellipse cy='0' rx='4.500' ry='7' fill='#1a1440'/></g><ellipse cx='-4.500' cy='-7' rx='4.200' ry='5' fill='#fff'/><circle cx='5' cy='8' r='2.300' fill='#fff'/><path d='M-16-3C-13-20 9-22 16-8l5-4M16-8l6 0' fill='none' stroke='#1a1440' stroke-width='4.500' stroke-linecap='round' stroke-linejoin='round'/><path d='M-8 16.500q7 2.500 13-1' fill='none' stroke='#1a1440' stroke-width='2' stroke-linecap='round'/></g><path d='M99 128l2 2' stroke='#c97a63' stroke-width='3' stroke-linecap='round'/><path d='M90 135q10 5 20 0-1 17-10 18-10-1-10-18z' fill='#a3224a' stroke='#1a1440' stroke-width='3' stroke-linejoin='round'/><path d='M94 148q6-6 12 0-3 5-6 5-3 0-6-5z' fill='#ff8fa6'/><path d='M44 96C34 34 70 14 104 14c38 0 62 26 53 84-3 14-4 30-2 44-10-10-13-26-13-40-4-6-7-12-8-20-2 8-6 14-12 18 0-8-1-16-4-24-4 12-12 22-24 28 3-8 4-16 3-24-8 10-18 18-31 22-1 16-5 32-14 42 2-16 0-32-8-48z' fill='#ff8a3d' stroke='#1a1440' stroke-width='4' stroke-linejoin='round' stroke-linecap='round'/><path d='M58 50q14-18 40-21M62 60q8-9 18-13' fill='none' stroke='#ffd08a' stroke-width='6' stroke-linecap='round'/><path d='M104 15q-6-14 10-15-6 6 2 14' fill='#ff8a3d' stroke='#1a1440' stroke-width='4' stroke-linejoin='round' stroke-linecap='round'/><path d='M41 104C30 30 70 4 100 4s70 26 59 100' fill='none' stroke='#1a1440' stroke-width='13' stroke-linecap='round'/><path d='M41 104C30 30 70 4 100 4s70 26 59 100' fill='none' stroke='#fff' stroke-width='6' stroke-linecap='round'/><rect x='30' y='88' width='20' height='42' rx='10' fill='#ff3f7f' stroke='#1a1440' stroke-width='4' stroke-linejoin='round' stroke-linecap='round'/><path d='M37 98v14' stroke='#fff' stroke-width='4' stroke-linecap='round'/><rect x='150' y='88' width='20' height='42' rx='10' fill='#ff3f7f' stroke='#1a1440' stroke-width='4' stroke-linejoin='round' stroke-linecap='round'/><path d='M157 98v14' stroke='#fff' stroke-width='4' stroke-linecap='round'/></svg>`,
  years: html`<svg viewBox="0 0 120 60" aria-hidden="true">${[56, 46, 36, 26, 16].map((r, i) => html`<circle cx="60" cy="60" r="${r}" fill="${['#ff5a3c', '#14110f', '#ffd23f', '#14110f', '#fff'][i]}"/>`)}</svg>`,
  mine: html`<svg viewBox="0 0 120 60" aria-hidden="true"><circle cx="74" cy="30" r="26" fill="#14110f"/><circle cx="74" cy="30" r="9" fill="#ffd23f"/><rect x="18" y="4" width="52" height="52" rx="3" fill="#fff"/><path d="M44 45 31 32a7.5 7.5 0 0 1 13-8 7.5 7.5 0 0 1 13 8z" fill="#ff5a3c"/></svg>`,
  demo: html`<svg viewBox="0 0 120 60" aria-hidden="true"><rect x="16" y="8" width="88" height="60" rx="4" fill="#14110f"/>${[0, 1, 2, 3, 4, 5].map(i => html`<rect x="${20 + i * 13.5}" y="8" width="12" height="60" fill="#fff"/>`)}${[0, 1, 3, 4].map(i => html`<rect x="${28.5 + i * 13.5}" y="8" width="8" height="32" fill="#14110f"/>`)}</svg>`,
};
const pools = [
  ['hits', 'Big hits', 'The most streamed songs'],
  ['both', 'Both of you', 'A mix of your top and liked songs'],
  ['genre', 'By genre', 'Rock, hip hop, K-pop and more'],
  ['anime', 'Anime', 'Name the anime and its song'],
  ['years', 'Through the years', 'Anything from 1950 to now'],
  ['mine', 'My music', 'Liked songs, top songs, playlists'],
  ['demo', 'Demo tunes', 'Eight classics, no Spotify needed'],
];
const roundChoices = d => d.pool === 'demo' ? [5, 8] : [5, 10, 15];
const songCount = d => Math.min(d.rounds, roundChoices(d).at(-1));

function whyNot(d) {
  if (d.pool === 'demo') return '';
  if (!app.clientId) return 'Spotify is not set up here yet.';
  if (!signedIn()) return d.pool === 'both' && d.mode === 'shared' ? 'Both players need to sign in first.' : 'Sign in to Spotify first.';
  if (d.pool === 'both' && d.mode === 'shared' && !d.second?.length) return `${cleanName(d.names[1], 'Player 2')} needs to sign in first.`;
  if (d.pool === 'genre' && !d.genres.length) return 'Pick a genre first.';
  if (d.pool === 'mine' && !d.mine) return 'Pick a list of songs first.';
  return '';
}

// The sign-in that has to happen next, if any. It takes the place of the start button, so it is always in view.
function nextSignIn(d) {
  if (d.pool === 'demo' || !app.clientId) return null;
  const both = d.pool === 'both' && d.mode === 'shared';
  if (!signedIn()) return { label: both ? `Sign in as ${cleanName(d.names[0], 'Player 1')}` : 'Sign in to Spotify', slot: '' };
  return both && !d.second?.length ? { label: `Sign in as ${cleanName(d.names[1], 'Player 2')}`, slot: 'second' } : null;
}

function poolPanel(d) {
  if (d.pool === 'demo') return '';
  if (!app.clientId) return html`<div class="panel" data-key="noid"><p><b>Spotify is not connected yet.</b> ${app.static
      ? 'The file config.json has no client ID. Create an app in the Spotify developer dashboard, add this redirect URI, and put the app\'s client ID in config.json.'
      : 'The server has no SPOTIFY_CLIENT_ID. Create an app in the Spotify developer dashboard, add this redirect URI, put the app\'s client ID in the server\'s .env file and start it again.'} The README has the steps.</p>
    <p class="uri">${spotify.redirectUri()}</p><button type="button" class="btn small" data-act="copy" data-text="${spotify.redirectUri()}">${ui.copied ? 'Copied' : 'Copy redirect URI'}</button></div>`;
  if (d.pool === 'both' && d.mode === 'shared') {
    const names = [cleanName(d.names[0], 'Player 1'), cleanName(d.names[1], 'Player 2')], ok = [signedIn(), !!d.second?.length];
    return html`<div class="panel" data-key="both">${[0, 1].map(p => html`<div class="who-slot p${p}"><span>${names[p]}'s songs${ok[p] ? ': added' : ''}</span>
        ${ok[p] && html`<svg class="tick" viewBox="0 0 24 24" aria-hidden="true"><path d="m5 13 5 5L20 7" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>`}
        <button type="button" class="btn small" data-act="signin" data-slot="${p ? 'second' : ''}" aria-label="${ok[p] ? 'Change' : 'Sign in for'} ${names[p]}">${ok[p] ? 'Change' : 'Sign in'}</button></div>`)}
      <p class="hint">Both accounts have to be added as users of the Spotify app. ${names[1]}'s sign-in is only used to read top and liked songs. The list stays on this phone until you remove it on the main page. If Spotify shows the wrong account, choose "Not you?".</p>
      ${ok[0] && !ok[1] && html`<button type="button" class="link" data-act="justmine">Just use ${names[0]}'s songs</button>`}</div>`;
  }
  if (!signedIn()) return html`<div class="panel" data-key="sign"><p>These songs play through Spotify, so sign in first.</p><p class="hint">Needs Spotify Premium, and your account has to be added as a user of this Spotify app.</p></div>`;
  const out = html`<button type="button" class="link" data-act="signout">Sign out of Spotify</button>`;
  if (d.pool === 'hits') return html`<div class="panel" data-key="hits"><p class="hint">A fixed list, not live: Spotify does not share a most streamed chart.</p>${out}</div>`;
  if (d.pool === 'anime') return html`<div class="panel" data-key="anime"><div class="seg" role="group" aria-label="Which anime">${[['top', 'Top 250', 'on MyAnimeList'], ['all', 'All', 'more shows']].map(([id, name, note]) => html`<button type="button" data-act="animeset" data-id="${id}" aria-pressed="${yes((d.anime ?? 'top') === id)}"><b>${name}</b><small>${note}</small></button>`)}</div>
    <p>Openings, endings and film songs. The anime and the song both count.</p>${out}</div>`;
  if (d.pool === 'genre') return html`<div class="panel" data-key="genre"><div class="genres" role="group" aria-label="Genres to include">${GENRES.map(g => html`<button type="button" data-act="genre" data-id="${g.id}" aria-pressed="${yes(d.genres.includes(g.id))}">${g.name}</button>`)}</div>
    <p class="hint">Tap as many as you like.</p>${out}</div>`;
  if (d.pool === 'both') return html`<div class="panel" data-key="both2"><p>${location.protocol === 'https:' ? 'The other player adds their top and liked songs from their own phone' : 'The other player signs in on this screen'}, once they are in the room.</p>${letIn('their')}${out}</div>`;
  if (d.pool === 'years') return html`<div class="panel" data-key="years"><p class="range"><b>${decadeName(d.from)}</b>${d.from !== d.to && html` to <b>${decadeName(d.to)}</b>`}</p>
    <div class="decades" role="group" aria-label="Decades to include">${[1950, 1960, 1970, 1980, 1990, 2000, 2010, 2020].map(y => html`<button type="button" data-act="decade" data-y="${y}" aria-pressed="${yes(y >= d.from && y <= d.to)}" aria-label="${y}s">${String(y).slice(2)}s</button>`)}</div>
    <p class="hint">Tap one decade, or the first and the last. Songs are spread evenly over them.</p>${out}</div>`;
  const line = (type, id, name, note, img) => html`<button type="button" class="line" data-act="mine" data-type="${type}" data-id="${id ?? ''}" data-name="${name}" aria-pressed="${yes(d.mine?.type === type && (d.mine.id ?? '') === (id ?? ''))}">
    ${img && html`<img src="${img}" alt="" loading="lazy">`}<span><b>${name}</b>${note && html`<small>${note}</small>`}</span></button>`;
  const lists = Array.isArray(app.playlists) ? app.playlists : [];
  const pasted = d.mine?.type === 'playlist' && !lists.some(l => l.id === d.mine.id);
  return html`<div class="panel" data-key="mine"><div class="lines">${line('liked', null, 'Liked songs')}${line('top', null, 'Your top songs')}
      ${lists.map(l => line('playlist', l.id, l.name, l.count !== null && `${l.count} ${l.count === 1 ? 'song' : 'songs'}`, safeCover(l.image)))}
      ${pasted && line('playlist', d.mine.id, d.mine.name)}</div>
    ${app.playlists === 'busy' ? html`<p class="hint">Loading your playlists.</p>` : !app.playlists && html`<button type="button" class="btn small plain" data-act="playlists">Show my playlists</button>`}
    ${field('paste', 'Or paste a playlist link', html`type="url" inputmode="url" autocomplete="off" spellcheck="false" data-bind="paste"`)}
    ${ui.badLink && html`<p class="hint bad">That is not a playlist link.</p>`}${out}</div>`;
}

function setupScreen() {
  const d = app.draft, duel = d.mode === 'duel', why = whyNot(d), sign = nextSignIn(d), counts = roundChoices(d), rounds = songCount(d), game = gameOf(d);
  return html`<main class="setup">
    ${poster(html`<button class="round-btn" data-act="home" aria-label="Back">${icon.back}</button><h1>${duel ? 'Two phones' : 'One phone'}</h1><div class="record show">${disc({})}</div>`, 'slim')}
    <div class="sheet">
      ${duel ? nameField(app.name) : html`<div class="pair" data-key="pair">
        ${[['Player 1, near side', 'name0'], ['Player 2, far side', 'name1']].map(([label, bind], p) => html`<div class="tint p${p}">${field(bind, label, html`type="text" value="${d.names[p]}" placeholder="Name" maxlength="14" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="done" data-bind="${bind}"`)}</div>`)}</div>`}
      <section data-key="game"><h2>Which game?</h2>
        <div class="games">${GAMES.filter(g => !duel || g.classic).map(g => html`<button type="button" class="game" data-key="${g.id}" data-act="game" data-id="${g.id}" aria-pressed="${yes(game === g.id)}">${g.art}<b>${g.name}</b><small>${g.line}</small></button>`)}</div>
        ${gameById(game).how && html`<p class="hint rules" data-key="rules-${game}">${gameById(game).how}</p>`}</section>
      <section data-key="songs"><h2>Which songs?</h2>
        <div class="cards">${pools.filter(([id]) => !app.preview || id === 'demo').map(([id, name, note]) => html`<button type="button" class="card ${id}" data-act="pool" data-id="${id}" aria-pressed="${yes(d.pool === id)}">${art[id]}<b>${name}</b><small>${note}</small></button>`)}</div>
        ${poolPanel(d)}</section>
      ${!gameById(game).classic && (ready[game]?.options ?? []).map(o => html`<section data-key="opt-${o.key}"><h2>${o.title}</h2>
        <div class="seg">${o.choices.map(c => html`<button type="button" data-act="opt" data-opt="${o.key}" data-value="${c.value}" aria-pressed="${yes(optionsFor(ready[game], d)[o.key] === c.value)}"><b>${c.label ?? c.value}</b>${c.small && html`<small>${c.small}</small>`}</button>`)}</div>
        ${o.hint && html`<p class="hint">${o.hint}</p>`}</section>`)}
      ${gameById(game).classic && html`<section data-key="rounds"><h2>How many?</h2><div class="seg">${counts.map(n => html`<button type="button" data-act="rounds" data-n="${n}" aria-pressed="${yes(rounds === n)}"><b>${n}</b><small>songs</small></button>`)}</div></section>
      ${game !== 'nonstop' && html`<section data-key="level"><h2>How hard?</h2><div class="seg">${Object.entries(LADDERS).map(([id, l]) => html`<button type="button" data-act="ladder" data-id="${id}" aria-pressed="${yes(d.ladder === id)}"><b>${id[0].toUpperCase() + id.slice(1)}</b><small>${l.slice(0, -1).join(' ')}s, on</small></button>`)}</div>
        <p class="hint">Seconds of the song you have heard in total. Each part carries on where the last one stopped. The last one plays until one of you passes.</p></section>`}`}
      ${d.pool !== 'demo' && signedIn() && html`<section data-key="sound"><h2>Where does it play?</h2>${soundPicker()}</section>`}
    </div>
    <footer class="bar">${problem(app.error)}${!app.error && why && !sign && html`<p class="hint center">${why}</p>`}
      ${sign ? html`<button class="btn big" data-key="sign" data-act="signin" data-slot="${sign.slot}">${sign.label}</button>` : html`<button class="btn big" data-key="go" data-act="${duel ? 'open' : 'start'}" ${why && html`disabled`}>${duel ? (app.room ? 'Back to the room' : 'Open the room') : 'Start the game'}</button>`}</footer></main>`;
}

const netBanner = () => {
  if (!app.room) return '';
  const name = app.peer.name || 'The other player';
  const message = app.link === 'elsewhere' ? 'Open in another tab.' : app.link !== 'ok' ? 'Reconnecting.' : !app.peer.on && app.screen === 'game' ? (app.peer.left ? `${name} left the game.` : `${name} is offline. The game waits.`) : '';
  return message && html`<div class="net" role="status"><span>${message}</span>${app.link === 'elsewhere' && html`<button data-act="reconnect">Play here</button>`}</div>`;
};

// The address the other phone opens: this computer's Wi-Fi address when the game runs at home.
const joinAddress = () => app.joinOrigin ? `${app.joinOrigin}/` : location.origin + location.pathname;
const roomLink = () => `${joinAddress()}?room=${app.room?.code ?? ''}`;
function howToJoin() {
  if (app.peer.on) return '';
  if (app.static) return html`<div class="address" data-key="address"><p><b>Send the link to the other player.</b> They open it, type a name and tap Join. Then come back here and keep this page open.</p></div>`;
  if (!app.joinOrigin && location.hostname === '127.0.0.1') return html`<div class="panel" data-key="address"><p><b>No Wi-Fi found.</b> Connect this computer to the same Wi-Fi as the phone, then reload this page.</p></div>`;
  return html`<div class="address" data-key="address"><p>On the other phone, open</p><b>${joinAddress().replace(/\/$/, '')}</b>
    <p>${location.protocol === 'http:' ? 'It has to be on the same Wi-Fi. Then type' : 'Then type'} the room code.</p></div>`;
}
// Spotify only answers accounts that the owner of its app has listed. That is done once, on Spotify's own page.
const letIn = (whose, button = '') => html`<ol class="todo"><li>Ask for ${whose} Spotify email.</li>
    <li>Open your list at Spotify, type the email there and tap Add user.</li></ol>
  <a class="btn small" href="https://developer.spotify.com/dashboard/${encodeURIComponent(app.clientId)}/users" target="_blank" rel="noopener">Open my Spotify list</a>${button}
  <p class="hint">Only once, and only you can do it. If the list does not open: tap your app there, then Settings, then User Management.</p>`;
function lobbyScreen() {
  const d = app.draft, here = app.peer.on, name = app.peer.name || 'Player 2', need = d.pool === 'both' && !app.guestPool, why = whyNot(d);
  return html`<main class="lobby">${app.link === 'offline' && netBanner()}
    ${poster(html`<button class="round-btn" data-act="tosetup" aria-label="Change setup">${icon.back}</button>
      <p>Room code</p><h1 class="code" aria-label="${(app.room?.code ?? '').split('').join(' ')}">${(app.room?.code || '····').split('').map(c => html`<span>${c}</span>`)}</h1>
      <div class="row">${navigator.share && html`<button class="btn small" data-act="share" ${!app.room?.code && html`disabled`}>Send the link</button>`}<button class="btn small" data-act="copy" data-text="${roomLink()}" ${!app.room?.code && html`disabled`}>${ui.copied ? 'Link copied' : 'Copy link'}</button></div>`, 'tall')}
    <div class="sheet">
      ${ui.copyFailed && field('link', 'Copy this link', html`type="text" readonly value="${roomLink()}"`)}
      <div class="seats"><div class="seat p0"><b>${cleanName(app.name, 'Player 1')}</b><small>You</small></div>
        <div class="seat p1 ${here ? '' : 'empty'}"><b>${here ? name : 'Empty seat'}</b><small>${here ? 'Ready' : 'Waiting for a friend'}</small></div></div>
      ${howToJoin()}
      <p class="facts"><b>${songsLabel(d)}</b><span>${songCount(d)} songs, ${d.ladder}</span></p>
      ${d.pool === 'both' && html`<div class="panel" data-key="pools"><p>${need ? `Waiting for ${name} to add their songs.` : `${name}'s songs: added`}</p>
        ${need && here && app.peer.refused && html`<p><b>Spotify refused ${name}'s account.</b> You have to let ${name} in:</p>${letIn(`${name}'s`, html`<button class="btn small" data-act="askagain">I added ${name}, try again</button>`)}`}
        ${need && here && !app.peer.refused && html`<button class="btn small" data-act="signin" data-slot="second">Sign in here as ${name}</button>
          <p class="hint">Only used to read top and liked songs, then forgotten. If Spotify still shows ${cleanName(app.name, 'Player 1')}'s account, choose "Not you?".</p>`}
        ${need && html`<button class="link" data-act="justmine">Just use ${cleanName(app.name, 'Player 1')}'s songs</button>`}</div>`}
    </div>
    <footer class="bar">${problem(app.error)}${!app.error && why && html`<p class="hint center">${why}</p>`}
      <button class="btn big" data-act="start" ${(!here || need || why) && html`disabled`}>${here ? 'Start the game' : 'Waiting for a friend'}</button></footer></main>`;
}

// The guest may hear clips on their own phone too, if that phone can play them.
const demoOn = () => app.v ? app.v.clip.kind === 'demo' : !!app.lobby?.demo;
const ownSound = () => app.guest.sound === 'own' && (demoOn() || canSignIn());
function guestSound() {
  const own = ownSound(), host = app.peer.name || 'the host', demo = demoOn();
  if (!demo && !canSignIn()) return html`<p>${host} plays it. Just listen and guess.</p>`;
  return html`<div class="lines">
      <button class="line" data-act="guestsound" data-id="host" aria-pressed="${yes(!own)}"><span><b>${host} plays it</b><small>You are in the same room</small></span></button>
      <button class="line" data-act="guestsound" data-id="own" aria-pressed="${yes(own)}"><span><b>On my phone too</b><small>${demo ? 'You are somewhere else' : 'Uses your own Spotify'}</small></span></button></div>
    ${own && !demo && (signedIn() ? soundPicker() : html`<button class="btn" data-act="signin">Sign in to Spotify</button><p class="hint">Needs Premium, and your account has to be added as a user of the Spotify app.</p>`)}`;
}
function guestScreen() {
  const l = app.lobby, host = app.peer.name || 'the host', needs = l?.needPool && !l.gotPool;
  return html`<main class="lobby guest">${netBanner()}
    ${poster(html`<button class="round-btn" data-act="leave" aria-label="Leave the room">${icon.back}</button><p>You are in</p><h1>${l ? `${host}'s room` : `Room ${app.room?.code ?? ''}`}</h1><div class="record show playing">${disc({})}</div>`, 'tall')}
    <div class="sheet">${problem(app.error)}
      ${l && html`<p class="facts"><b>${l.songs}</b><span>${l.setup ? `${host} is choosing` : `Picked by ${host}`}</span></p>`}
      ${l?.needPool && html`<section data-key="pool"><h2>Your songs</h2>${!needs ? html`<p class="ok">Your top and liked songs are added.</p>`
        : app.guest.pool === 'busy' ? html`<p>Adding your songs.</p>`
        : app.guest.pool === 'refused' ? html`<p><b>Spotify does not know you here yet.</b> Tell ${host} the email of your Spotify account. ${host} adds it once, then your songs come by themselves.</p><button class="btn" data-act="addpool">Try again</button><button type="button" class="link" data-act="signin" data-pool="1" data-slot="other">Use another Spotify account</button>`
        : signedIn() ? html`<button class="btn" data-act="addpool">Add my top and liked songs</button>`
        : canSignIn() ? html`<button class="btn" data-act="signin" data-pool="1">Add my songs from Spotify</button><p class="hint">You sign in at Spotify and come straight back.</p>`
        : html`<p>Add them on ${host}'s screen: press "Sign in here" there.</p>`}</section>`}
      <section data-key="gs"><h2>Where does the music play?</h2>${guestSound()}</section>
    </div><footer class="bar"><p class="hint center waiting">${app.peer.on ? `Waiting for ${host} to start` : `${host} is offline`}</p></footer></main>`;
}

/* one phone */

const menuButton = html`<button class="round-btn menu" data-act="menu" aria-label="Game menu">${icon.menu}</button>`;

const upright = html`<p class="upright">Turn the phone upright</p>`;   // shown by the style sheet when it lies sideways
function tableScreen(v) {
  const r = v.r, live = r.heard, next = v.ladder[r.stage + 1];
  const out = p => live && !!r.passed?.[p];
  const passer = p => live && html`<button class="giveup p${p}" data-key="giveup${p}" data-act="giveup" data-p="${p}" aria-label="${v.names[p]}, ${out(p) ? 'take back the pass' : 'pass'}">${out(p) ? 'Undo' : 'Pass'}</button><button class="giveup drop p${p}" data-key="drop${p}" data-act="drop" data-p="${p}" aria-label="${v.names[p]}, skip this song">Skip</button>`;
  const half = p => html`<button class="half p${p} buzzer ${live && !out(p) ? 'live' : ''}" data-key="half${p}" data-act="buzz" data-p="${p}" ${(!live || out(p)) && html`disabled`} aria-label="${v.names[p]}, buzz">
    <span class="mid">${out(p) ? html`<b class="ready">Passed</b><small>${v.race ? 'Answer' : 'Year'} in <b class="hurry-left">${hurryLeft()}</b></small>` : live ? html`<b class="shout">Buzz</b>${out(1 - p) && html`<small><b class="hurry-left">${hurryLeft()}</b> seconds left</small>`}` : html`<b class="ready">${r.stage ? 'Play on' : 'Get ready'}</b><small>${audio.starting ? 'Dropping the needle' : audio.warming ? 'Getting Spotify ready' : 'Tap the record to play'}</small>`}</span>
    <span class="who"><span class="nick">${v.names[p]}</span>${tags(v, p)}<b data-score="${p}">${v.scores[p]}</b></span></button>`;
  return html`<main class="table">${upright}${half(1)}${half(0)}${passer(1)}${passer(0)}
    <div class="deck">${menuButton}${recordFor(v)}
      ${live && !v.race ? html`<button class="more ${ui.soon ? 'soon' : ''}" data-act="more" aria-label="${next ? (lastPart(v, r.stage + 1) ? 'Play on until someone buzzes' : `Play on, up to ${next} seconds`) : 'Skip to the year'}"><small>${!next ? 'Skip to' : lastPart(v, r.stage + 1) ? 'Play' : 'More'}</small><b>${!next ? 'Year' : lastPart(v, r.stage + 1) ? 'on' : `+${next - v.ladder[r.stage]}s`}</b></button>`
        : html`<span class="count">${v.round + 1}<small>of ${v.total}</small></span>`}</div>
    ${trouble('play')}</main>`;
}

const KEYS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'], DIGITS = ['1234567890', "-&'!?.,", ''];
function keyboard() {
  const key = (value, label, wide) => html`<button type="button" class="key ${wide ?? ''}" data-key="k${value}" data-char="${value}" tabindex="-1" aria-label="${{ del: 'Delete', ' ': 'Space', own: 'Use the phone keyboard' }[value] ?? value}">${label ?? value}</button>`;
  return html`<div class="keys" data-key="keys">${(ui.digits ? DIGITS : KEYS).map((row, i) => html`<div class="keyrow" data-key="row${i}">
    ${i === 2 && key('123', ui.digits ? 'abc' : '123', 'wide')}${i === 2 && ui.digits && key('own', 'Phone keyboard', 'widest')}${[...row].map(c => key(c))}${i === 2 && key('del', html`<svg viewBox="0 0 24 24" width="24" aria-hidden="true"><path d="M8 5h13v14H8l-6-7zM12 9l5 6M17 9l-5 6" fill="none" stroke="currentColor" stroke-width="2"/></svg>`, 'wide')}</div>`)}
    <div class="keyrow" data-key="row3">${key(' ', 'space', 'space')}</div></div>`;
}
const cross = html`<svg viewBox="0 0 24 24" width="20" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>`;
// One tap throws away what the microphone understood.
const clearAll = () => ['lock', 'unsure'].includes(voice.state) && html`<button type="button" class="btn clear" data-key="clear" data-act="wipe">${cross}Clear</button>`;
const mic = html`<svg viewBox="0 0 24 24" width="22" aria-hidden="true"><rect x="8.5" y="2" width="7" height="13" rx="3.5" fill="currentColor"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4" fill="none" stroke="currentColor" stroke-width="2.2"/></svg>`;

function answerScreen(v) {
  const p = v.r.turn, steal = v.r.tried.length > 0, left = secondsLeft();
  const second = `the ${partName('artist').toLowerCase()}`, open = partsOf(v).filter(part => v.r.got[0][part] === undefined && v.r.got[1][part] === undefined);
  if (!open.includes(ui.field)) ui.field = open[0];
  const typed = $(`#g-${ui.field}`)?.value ?? '', filled = open.filter(part => $(`#g-${part}`)?.value.trim());
  const picks = ['off', 'blocked', 'silent'].includes(voice.state) ? suggest(typed, catalogue()[ui.field]) : [];
  const missing = open.filter(part => !filled.includes(part)), what = missing.length === 2 ? (v.anime ? 'the anime, the song, or both' : 'the song, the artist, or both') : missing[0] === 'artist' ? second : 'the song';
  const status = {
    on: html`<b>${voice.text || (filled.length ? `And ${what}?` : 'Listening')}</b><small>${voice.text ? 'Listening' : `Say ${what}`}</small>`,
    lock: html`<b>Locking it in</b><small>Wrong? Clear it</small>`,
    blocked: html`<b>The microphone is off</b><small>Tap Speak and allow it, or type</small>`,
    silent: html`<b>Did not catch that</b><small>Tap Speak to try again, or type</small>`,
    unsure: html`<b>Is that right?</b><small>Fix it, speak again or lock it in</small>`,
    off: typed ? '' : canListen() ? html`<b>Tap Speak and say it</b><small>Or type a few letters</small>` : html`<b>Type ${ui.field === 'title' ? 'the song' : second}</b><small>A few letters are enough</small>`,
  }[voice.state];
  return html`<main class="answer p${p} ${ui.ownKeys ? 'own' : ''}" data-key="answer${v.round}-${v.r.stage}-${p}">
    <header><div><p>${steal ? 'Steal it' : 'Your answer'}</p><h1>${v.names[p]}</h1></div><span id="clock" class="clock ${left <= 5 ? 'late' : ''}" role="timer" aria-label="Seconds left">${left}</span></header>
    <form class="paper on-${ui.field}" data-form="guess" data-key="form" autocomplete="off">
      ${guessFields(v, p)}
      <div class="helper ${voice.state}" data-key="helper">${picks.length ? picks.map(name => html`<button type="button" class="pick" data-key="pick-${name}" data-act="pick" data-name="${name}"><span>${name}</span></button>`) : html`<div class="status" role="status">${voice.state === 'on' && html`<i class="ear">${mic}</i>`}<span>${status}</span>${clearAll()}</div>`}</div>
      ${!ui.ownKeys && keyboard()}
      <div class="row"><button type="button" class="btn plain" data-key="pass" data-act="pass">${steal ? 'Pass' : 'Cancel'}</button>${!steal && html`<button type="button" class="btn plain" data-key="giveup" data-act="giveup">Give up</button>`}${canListen() && html`<button type="button" class="btn plain speak ${voice.state === 'off' && !typed ? 'ask' : ''}" data-key="speak" data-act="speak" ${voice.state === 'on' && html`disabled`}>${mic}Speak</button>`}<button class="btn lock ${voice.state === 'lock' ? 'soon' : ''}" data-key="lock">Lock it in</button></div></form></main>`;
}

function yearsScreen(v) {
  const half = p => html`<section class="half year p${p}" data-key="year${p}" aria-label="${v.names[p]}">
    <span class="who"><span class="nick">${v.names[p]}</span><b data-score="${p}">${v.scores[p]}</b></span>
    ${v.r.years[p] !== null ? html`<div class="locked"><b>Locked</b><small>${v.r.years[1 - p] === null ? `Waiting for ${v.names[1 - p]}` : ''}</small></div>`
      : html`<h2>What year?</h2>${dial(v, p, p === 1)}<button class="btn" data-act="year" data-p="${p}">Lock the year</button>`}</section>`;
  return html`<main class="table years">${upright}${half(1)}${half(0)}<button class="year-skip" data-key="skip" data-act="drop" data-p="0">Skip</button></main>`;
}

/* two phones */

const scorebar = v => html`<div class="scorebar">${[0, 1].map(p => html`<div class="p${p}"><span class="nick">${v.names[p]}${p === me() ? html` <small>you</small>` : ''}</span><b data-score="${p}">${v.scores[p]}</b></div>`)}</div>`;

function duelScreen(v) {
  const p = me(), other = v.names[1 - p], r = v.r, next = v.ladder[r.stage + 1], mute = p === 1 && !ownSound();
  const theirs = v.phase === 'year' ? (r.years[1 - p] !== null ? 'has locked a year' : 'is picking a year') : r.gone?.[1 - p] ? 'gave up' : isThrough(v, 1 - p) ? 'has both' : r.done[1 - p] ? 'is done with this clip' : 'is guessing';
  const hurry = ui.deadline && answering(), left = secondsLeft();
  const status = html`<p class="rival p${1 - p} ${hurry ? 'hurry' : ''}"><span>${other} ${theirs}</span>${v.phase === 'listen' && tags(v, 1 - p)}${hurry && html`<b id="clock" class="${left <= 5 ? 'late' : ''}" role="timer" aria-label="Seconds left">${left}</b>`}</p>`;
  if (v.phase === 'year') return html`<main class="duel">${netBanner()}${scorebar(v)}
    <div class="stage p${p} tall">${menuButton}<span class="count">${v.round + 1}<small>of ${v.total}</small></span>
      ${r.years[p] !== null ? html`<div class="locked"><b>${r.years[p]}</b><small>Locked. Waiting for ${other}</small></div>` : html`<h2>What year?</h2>${dial(v, p)}<button class="btn big" data-act="year" data-p="${p}">Lock the year</button>`}</div>
    <div class="sheet">${status}<p class="hint center">60 points for the exact year, fewer when you are close.</p></div></main>`;
  const all = ['title', 'artist'].every(part => r.got[p][part] !== undefined), open = partsOf(v).filter(part => r.got[p][part] === undefined);
  if (open.length && !open.includes(ui.field)) ui.field = open[0];
  const typed = $(`#g-${ui.field}`)?.value ?? '', picks = r.done[p] || ['on', 'lock', 'unsure'].includes(voice.state) ? [] : suggest(typed, catalogue()[ui.field], 2), heardIt = { on: voice.text || 'Listening', lock: 'Sending it', blocked: 'The microphone is off. Allow it, or type', silent: 'Did not catch that', unsure: 'Is that right?', off: '' }[voice.state];
  const loud = !!sounding() && !lastPart(v);                // the microphone would hear the song. The last part stops for it
  return html`<main class="duel">${netBanner()}${scorebar(v)}
    <div class="stage p${p}">${menuButton}${recordFor(v, { mute })}<span class="count">${v.round + 1}<small>of ${v.total}</small></span></div>
    <div class="sheet">${trouble('play')}${status}
      ${r.done[p] ? html`<div class="waiting-card" data-key="w"><b>${all ? 'You have both' : r.gone?.[p] ? 'You gave up' : 'Guess is in'}</b><p>Waiting for ${other}</p></div>`
        : html`<form class="fields on-${ui.field}" data-form="guess" data-key="duel" autocomplete="off">${guessFields(v, p)}
          <div class="ideas" data-key="ideas">${picks.length ? picks.map(name => html`<button type="button" class="pick" data-key="pick-${name}" data-act="pick" data-name="${name}"><span>${name}</span></button>`) : html`<p role="status">${heardIt || (loud ? 'Listen first' : canListen() ? 'Type a few letters, or tap Speak' : 'A few letters are enough')}</p>${clearAll()}`}</div>
          <div class="row"><button type="button" class="btn plain" data-key="skip" data-act="pass">${next || v.race ? 'Pass' : 'To the year'}</button>${canListen() && html`<button type="button" class="btn plain speak ${voice.state === 'off' && !typed && !loud ? 'ask' : ''}" data-key="speak" data-act="speak" ${(loud || voice.state === 'on') && html`disabled`}>${mic}Speak</button>`}<button class="btn lock ${voice.state === 'lock' ? 'soon' : ''}" data-key="go">Guess</button></div></form>`}
      <div class="row outs">${!r.done[p] && html`<button type="button" class="link" data-key="giveup" data-act="giveup">Give up</button>`}<button type="button" class="link" data-key="drop" data-act="drop">Skip song</button></div>
      ${mute && html`<p class="hint center">${other} plays the music</p>`}</div></main>`;
}

/* both */

const offBy = (guess, year) => guess === year ? 'spot on' : `${Math.abs(guess - year)} off`;
function revealScreen(v) {
  const t = v.track, r = v.r, now = sounding(), cover = safeCover(t.cover), host = app.role !== 'guest';
  const from = t.from === 'both' ? 'You both like this' : t.from === 0 || t.from === 1 ? `From ${v.names[t.from]}'s songs` : '';
  const line = (label, pts) => html`<li class="${pts ? '' : 'none'}"><span>${label}</span><b>${pts ? `+${pts}` : 'none'}</b></li>`;
  const canHear = me() !== 1 || ownSound();
  return html`<main class="reveal" data-key="reveal${v.round}">${netBanner()}${scorebar(v)}
    <div class="sleeve-wrap">${menuButton}<div class="sleeve ${now ? 'playing' : ''}"><div class="record">${disc({})}</div>
      ${cover ? html`<img src="${cover}" alt="Album cover">` : html`<div class="blank" aria-hidden="true"><span>${t.title}</span></div>`}</div></div>
    <div class="sheet"><div class="answer-text"><div><h1 class="${t.title.length > 26 ? 'long' : ''}">${t.title}</h1><p>${t.artists.join(', ')}</p>${t.anime && html`<p class="show">${t.anime}</p>`}${from && html`<p class="from">${from}</p>`}</div><b class="year-big">${t.year}</b></div>
      <div class="split">${[0, 1].map(p => html`<section class="p${p}" aria-label="${v.names[p]}"><h2><span>${v.names[p]}</span><b>+${(r.got[p].title ?? 0) + (r.got[p].artist ?? 0) + r.yearPts[p]}</b></h2>
        <ul>${line('Title', r.got[p].title)}${line(partName('artist'), r.got[p].artist)}${r.years[p] !== null && line(html`${r.years[p]}, <small>${offBy(r.years[p], t.year)}</small>`, r.yearPts[p])}</ul></section>`)}</div>
      ${trouble('hear')}
      <div class="row tools">${host && html`<div class="fix" role="group" aria-label="Correct the year"><button data-act="fix" data-n="-1" aria-label="One year earlier">-</button><span>Wrong year?</span><button data-act="fix" data-n="1" aria-label="One year later">+</button></div>`}
        ${canHear && html`<button class="btn small plain" data-act="${now || audio.starting ? 'hush' : 'hear'}">${audio.starting ? 'Cueing' : now ? 'Stop' : 'Play chorus'}</button>`}</div>
    </div><footer class="bar"><button class="btn big" data-act="next">${v.round + 1 >= v.total ? 'See who won' : 'Next song'}</button></footer></main>`;
}

function overScreen(v) {
  const win = winner(v), host = app.role !== 'guest';
  return html`<main class="over ${win < 0 ? 'tie' : `p${win}`}">${netBanner()}
    <header><div class="record show playing">${disc({})}</div><h1><span>${win < 0 ? 'Dead' : v.names[win]}</span><span>${win < 0 ? 'even' : 'wins'}</span></h1></header>
    <div class="final">${[0, 1].map(p => html`<div class="p${p}"><span class="nick">${v.names[p]}</span><b>${v.scores[p]}</b></div>`)}</div>
    <div class="sheet"><h2>The songs</h2><ol class="log">${v.log.map(s => html`<li><div><b>${s.title}</b><small>${s.artist}, ${s.year}${s.skipped && ', skipped'}</small></div><i class="p0">${s.pts[0]}</i><i class="p1">${s.pts[1]}</i></li>`)}</ol></div>
    <footer class="bar">${problem(app.error)}
      ${host ? html`<button class="btn big" data-act="start" ${app.role === 'host' && !app.peer.on && html`disabled`}>Play again</button>` : html`<button class="btn big" data-act="swap" data-id="${nowPlaying()}" ${!app.peer.on && html`disabled`}>${app.peer.on ? 'Play again' : `${v.names[0]} is offline`}</button>`}
      <div class="row"><button class="btn plain" data-act="games">Switch game</button>${host && html`<button class="btn plain" data-act="tosetup">Songs</button>`}<button class="btn plain" data-act="leave">Home</button></div></footer></main>`;
}

/* ---------- other games: each is one file in modes/, loaded when it is picked. CONTRACT.md in the main folder has the rules ---------- */

const gameOf = d => { const g = gameById(d.game); return g && (d.mode === 'shared' || g.classic) ? g.id : 'classic'; };
const ready = {};                 // id -> the loaded file
const loading = new Map(), tries = {};
function loadGame(id) {
  if (!gameById(id) || gameById(id).classic) return Promise.reject(new Error('There is no such game.'));
  if (!loading.has(id)) {
    if (!document.querySelector(`link[data-game="${id}"]`)) {
      const link = Object.assign(document.createElement('link'), { rel: 'stylesheet', href: `modes/${id}.css?v=202612222256-2c4352` });
      link.dataset.game = id; document.head.append(link);
    }
    const again = tries[id] = (tries[id] ?? -1) + 1;   // a failed import can stay failed under the same address
    const job = import(`./modes/${id}.js?v=202612222256-2c4352&try=${again}`).then(mode => {
      const missing = NEEDED.filter(name => typeof mode[name] !== 'function');
      if (missing.length) throw new Error(`modes/${id}.js lacks ${missing.join(', ')}`);
      return ready[id] = mode;
    });
    job.catch(e => { console.warn(`The game ${id} did not load`, e); loading.delete(id); });
    loading.set(id, job);
  }
  return loading.get(id);
}
const cannotLoad = id => `${gameById(id)?.name ?? 'That game'} could not be loaded. Check the connection and try again, or pick another game.`;
// Loads the picked game ahead of time, so that its own choices can be shown.
function preload() {
  const id = gameOf(app.draft);
  if (gameById(id).classic || ready[id]) return;
  loadGame(id).then(() => { if (app.screen === 'setup') render(); }, () => { if (app.screen === 'setup' && gameOf(app.draft) === id) { app.error = cannotLoad(id); render(); } });
}
// The game's own choices, each with a valid value.
function optionsFor(mode, d) {
  const mine = d.opts?.[gameOf(d)] ?? {};
  return Object.fromEntries((mode?.options ?? []).map(o => [o.key, o.choices.some(c => c.value === mine[o.key]) ? mine[o.key] : o.default ?? o.choices[0].value]));
}

let play = null;                  // what runs beside app.G and is not saved: { G, mode, ctx, timers, waiters, ... }
const SONGS_WANTED = { first: 12, low: 5, more: 8, min: 2 };
const RESERVE = 80;
const sceneOf = (mode, S) => mode.scene ? mode.scene(S) : `${S.round}|${S.phase}`;
const lookedUp = t => !t || t.clip.kind !== 'spotify' || !!t.fixedYear || !!t.yearChecked;

// Stops the game that is on and starts another one. If no songs are found, or it is cancelled, the old game is still there.
async function swapTo(id) {
  if (!gameById(id) || app.busy) return;
  app.menu = false; render();
  if (app.role === 'host' && !app.peer.on) return toast(`${app.peer.name || 'The other player'} is offline`);
  const { S, G } = app, before = app.draft.game;
  stopClip(); stopVoice(); clearTimeout(autoTimer); ui.soon = false;
  app.draft.game = id;
  await startGame();
  if (app.S !== S || app.G !== G) device.set('game', id);
  else { app.draft.game = before; if (app.error && !$('main.over')) toast(app.error); }
  save();
}
function endPlay() {
  if (!play) return;
  for (const t of play.timers) { clearTimeout(t); clearInterval(t); }
  for (const w of play.waiters) w.done(false);
  play = null;
}

const LISTS = ['hits', 'years', 'anime', 'genre'];
// The first songs of a game, and those kept back for later. Lists that are read in one go are read once.
async function supply(d, want) {
  if (LISTS.includes(d.pool)) return { tracks: await findSongs(d, want.first, null, !!want.spread), reserve: [] };
  const all = await findSongs({ ...d, rounds: RESERVE }, RESERVE);
  return { tracks: all.slice(0, want.first), reserve: all.slice(want.first) };
}

async function startMode() {
  const d = app.draft, id = ++search, game = gameOf(d);
  if (d.pool === 'demo') warmUp('demo'); else warmSpotify();
  app.notice = ''; app.error = ''; app.busy = d.pool === 'demo' ? 'Cueing the tunes' : 'Finding songs'; render();
  try {
    const mode = await loadGame(game).catch(() => { throw new Error(cannotLoad(game)); });
    if (id !== search) return;
    const want = { ...SONGS_WANTED, ...mode.songs };
    const { tracks, reserve } = await supply(d, want);
    if (id !== search) return;
    if (!tracks?.length) throw new Error('No songs were found there. Try another choice.');
    if (tracks.length < want.min) throw new Error('There are too few songs there for this game. Try another choice.');
    const names = twoNames(cleanName(d.names[0], 'Player 1'), cleanName(d.names[1], 'Player 2'));
    endPlay(); stopClip();
    app.role = 'shared'; app.S = app.v = null; ui.dial = null;
    app.G = { id: game, names, S: mode.newGame({ names, tracks, options: optionsFor(mode, d), now: NOW }), local: {}, reserve, dry: false };
    if (d.pool !== 'demo') remember(tracks);
    app.busy = '';
    openPlay(mode, false);
    if (app.notice) toast(app.notice);
  } catch (e) {
    if (id !== search) return;
    app.busy = ''; app.error = e?.message || 'Something went wrong while finding songs.'; say(app.error); render();
    $('.problem')?.scrollIntoView({ block: 'nearest' });
  }
}

function openPlay(mode, resumed) {
  const G = app.G;
  play = { G, mode, want: { ...SONGS_WANTED, ...mode.songs }, timers: new Set(), waiters: [], urgent: -1, looking: false, filling: false, retryAt: 0, clip: null, heard: { index: -1, at: 0 } };
  play.ctx = contextFor(play);
  app.screen = 'play'; app.error = ''; app.menu = false;
  keepAwake(); save(); render(); scrollTo(0, 0);
  guarded(() => mode.enter?.(play.ctx, { resumed }));
  lookUpYears(); topUp(); knowChorus(G.S);
}
// After a reload the game's file has to be fetched again before its screen can be drawn.
function resumePlay() {
  const G = app.G;
  loadGame(G.id).then(mode => { if (app.G === G && !play) openPlay(mode, true); }, () => {
    if (app.G !== G) return;
    app.G = null; app.role = null; app.screen = 'setup'; app.error = cannotLoad(G.id); save(); render();
  });
}
// A mistake in a game's file must not stop the page. The browser tests fail on this message.
function guarded(run) {
  try { return run(); } catch (e) { console.error('Uncaught in the game', e); return undefined; }
}

// Fetches more songs before an open-ended game runs out.
async function topUp() {
  const p = play, G = p?.G;
  if (!p || p.filling || G.dry || G.S.phase === 'over' || G.S.tracks.length - G.S.round - 1 >= p.want.low) return;
  let more = G.reserve.splice(0, p.want.more), failed = false;
  if (!more.length && LISTS.includes(app.draft.pool)) {
    if (Date.now() < p.retryAt) return;
    p.filling = true;
    try { more = await findSongs(app.draft, p.want.more, new Set(G.S.tracks.map(songKey)), !!p.want.spread); }
    catch { failed = true; p.retryAt = Date.now() + 20_000; }
    p.filling = false;
    if (play !== p) return;
  }
  const have = new Set(G.S.tracks.map(songKey));
  more = more.filter(t => !have.has(songKey(t)) && have.add(songKey(t)));
  if (!more.length) { if (!failed && !G.reserve.length) G.dry = true; save(); return failed ? undefined : topUp(); }
  guarded(() => p.mode.addTracks ? p.mode.addTracks(G.S, more) : G.S.tracks.push(...more));
  if (app.draft.pool !== 'demo') remember(more);
  save(); render(); lookUpYears();
}

// Better years for the songs that Spotify dates by a reissue: the wanted one first, then the one on the table, then the rest.
async function lookUpYears() {
  const p = play;
  if (!p || p.looking) return;
  p.looking = true;
  for (;;) {
    const { S } = p.G, T = S.tracks, rest = T.map((_, i) => i);
    // Songs before the one on the table are only unchecked at the start, when they lie open as first cards.
    const i = [p.urgent, S.round, ...rest.slice(0, S.round), ...rest.slice(S.round)].find(k => T[k] && !lookedUp(T[k]));
    if (i === undefined) break;
    const year = await spotify.originalYear(T[i]).catch(() => null);
    if (play !== p) return;
    T[i].yearChecked = true;
    const before = sceneOf(p.mode, S);
    if (Number.isInteger(year) && year !== T[i].year) guarded(() => p.mode.setYear ? p.mode.setYear(S, i, year, false) : (T[i].year = year));
    if (sceneOf(p.mode, S) !== before) settle(450);      // the year moved the game to another screen: a tap in flight must not hit its buttons
    save();
    p.waiters = p.waiters.filter(w => w.i !== i || w.done(true));
    render();
  }
  p.looking = false;
}

// The end of every game sounds and looks the same as Classic's. Who won is read from the end screen the game drew.
function cheerEnd(names) {
  const over = $('main.over'), win = over?.classList.contains('p0') ? 0 : over?.classList.contains('p1') ? 1 : -1;
  sfx('win'); buzzPhone(120);
  setTimeout(() => { if (app.screen === 'play' && $('.over .record')) confetti($('.over .record'), win === 1 ? '#ff5a3c' : '#1f3fd6'); }, 300);
  say(over?.dataset.say || (win < 0 ? 'It is a tie.' : `${names[win]} wins.`));            // a game with its own end screen can have its own words
}

const tints = ['#1f3fd6', '#ff5a3c'];   // confetti for player 0 and 1: the colour that shows on their own half
function contextFor(p) {
  const { G, mode } = p, alive = () => play === p;
  const noteHeard = () => {
    if (!audio.on || !p.clip) return;
    const at = p.clip.from + Math.min((performance.now() - audio.since) / 1000, p.clip.secs);
    p.heard = { index: p.clip.index, at: Math.max(at, p.heard.index === p.clip.index ? p.heard.at : 0) };
  };
  const timer = (set, ms, fn) => {
    if (!alive()) return 0;
    const id = set(() => { if (set === setTimeout) p.timers.delete(id); if (alive()) guarded(fn); }, ms);
    p.timers.add(id);
    return id;
  };
  const ctx = {
    id: G.id, html, now: NOW, tints, parts: null,
    get state() { return G.S; },
    get local() { return G.local; },
    names: G.names,
    get pool() { return { id: app.draft.pool, name: songsLabel(app.draft) }; },
    get left() { return G.S.tracks.length - G.S.round - 1; },
    get dry() { return G.dry && !G.reserve.length; },
    get alive() { return alive(); },

    // Runs the rules. True when the action counted: the game is then saved and drawn again.
    act(player, action) {
      if (!alive()) return false;
      const before = sceneOf(mode, G.S), was = `${G.S.round} ${G.S.phase}`;
      let ok = false;
      try { ok = mode.apply(G.S, player, action); } catch (e) { console.error('Uncaught in the game', e); }
      if (!ok) return false;
      if (sceneOf(mode, G.S) !== before) { stopVoice(); ui.ownKeys = ui.digits = false; settle(450); scrollTo(0, 0); }
      save(); render(); topUp(); lookUpYears();
      if (G.S.phase === 'reveal' && was !== `${G.S.round} reveal` && autoOn()) { const { round } = G.S; ctx.after(700, () => { if (G.S.phase === 'reveal' && G.S.round === round && !document.hidden && !audio.starting) ctx.chorus(round); }); }
      if (G.S.phase !== 'over') knowChorus(G.S);
      if (G.S.phase === 'over' && !p.ended) { p.ended = true; cheerEnd(G.names); }
      return ok;
    },
    // After changing ctx.local, or anything else the screen shows.
    update() { if (alive()) { save(); render(); } },
    settle,
    calm,

    // Must run directly inside a tap (a click, not data-now). False when nothing was started.
    play(index, secs, { from = 0, onstart, onend } = {}) {
      const t = G.S.tracks[index];
      if (!alive() || !t || audio.starting || audio.warming) return false;
      noteHeard();
      p.clip = { index, from, secs };
      playClip(t.clip, secs, { from,
        onstart: () => { if (alive()) guarded(() => onstart?.()); },
        onend: () => { if (!alive()) return; p.heard = { index, at: Math.max(from + secs, p.heard.index === index ? p.heard.at : 0) }; guarded(() => onend?.()); } });
      return true;
    },
    // For a song that plays until somebody decides: to its end, and then again from `again`, as long as the round is open.
    playOn(index, { from = 0, again = 0, onstart } = {}) {
      const t = G.S.tracks[index];
      if (!alive() || !t || audio.starting || audio.warming) return false;
      const end = songEnd(t.clip);
      if (from > end - 5) from = Math.min(again, end - 5);
      noteHeard();
      p.clip = { index, from, secs: end - from };
      playClip(t.clip, end - from, { from, open: true,
        onstart: () => { if (alive()) guarded(() => onstart?.()); },
        onend: () => { if (alive() && G.S.round === index && !['reveal', 'over'].includes(G.S.phase)) ctx.playOn(index, { from: again, again }); } });
      return true;
    },
    // Seconds left for the other player after a pass, as markup that counts down. See `waiting` in CONTRACT.md.
    get hurry() { return html`<b class="hurry-left">${hurryLeft()}</b>`; },
    // The best part of a song, for the reveal. When a round ends (phase 'reveal') this starts by itself.
    chorus(index = G.S.round) {
      const t = G.S.tracks[index];
      if (!alive() || !t || audio.starting) return false;
      noteHeard(); p.clip = null;
      chorusOf(t.clip);
      return true;
    },
    stop() { noteHeard(); stopClip(); },
    sound() {
      const now = audio.on ? sounding() : null, busy = !!now || audio.starting;
      return { index: busy && p.clip ? p.clip.index : -1, playing: !!now, starting: audio.starting, warming: audio.warming, error: audio.error,
        part: now?.part ?? 0, left: now?.left ?? 0, at: now && p.clip ? p.clip.from + clamp((performance.now() - audio.since) / 1000, 0, p.clip.secs) : 0 };
    },
    // How many seconds of this song have been heard since the page was opened.
    heard(index) { noteHeard(); return p.heard.index === index ? p.heard.at : 0; },

    flash(player, kind, big, small = '', { ms = 1250, far = false } = {}) { if (alive()) flash(player, kind, big, small, ms, far); },
    toast(message) { if (alive()) toast(message); },
    say,
    sfx,
    haptic: buzzPhone,
    confetti(target, color = '#ffd23f') { confetti(typeof target === 'string' ? $(target) : target, color); },
    after: (ms, fn) => timer(setTimeout, ms, fn),
    every: (ms, fn) => timer(setInterval, ms, fn),
    cancel(id) { clearTimeout(id); clearInterval(id); p.timers.delete(id); },

    yearKnown: index => lookedUp(G.S.tracks[index]),
    // Resolves with true once the song's first release year is known, or with false after `ms`.
    yearReady(index, ms = 2500) {
      if (!alive() || lookedUp(G.S.tracks[index])) return Promise.resolve(true);
      p.urgent = index; lookUpYears();
      return new Promise(done => { p.waiters.push({ i: index, done }); setTimeout(() => done(false), ms); });
    },
    // "Wrong year?": the players correct a year by hand, and the game judges the song again.
    fixYear(index, year) {
      const t = G.S.tracks[index];
      if (!alive() || !t || !mode.setYear || !(year >= 1000 && year <= NOW) || year === t.year) return false;
      t.yearChecked = true;
      if (!guarded(() => mode.setYear(G.S, index, year, true))) return false;
      save(); render();
      return true;
    },

    // For parts.typing: what is in the field now, with the words the microphone was still hearing.
    typed() { if (voice.state === 'on' && voice.text) fillFrom([voice.text]); return $('#g-any')?.value.trim() ?? ''; },
    // True while the phone asks whether the microphone may be used: a clock should wait.
    get asking() { return !!voice.asking && Date.now() - voice.asking < 20_000; },
    // The best score ever on this phone: best('team') reads it, best('team', 340) raises it.
    best(key, score = 0) {
      const all = device.get('best') ?? {}, now = Math.max(all[key] ?? 0, score);
      if (now !== (all[key] ?? 0)) device.set('best', { ...all, [key]: now });
      return now;
    },

    again() { if (alive()) startGame(); },
    setup() { if (alive()) actions.tosetup(); },
    leave() { if (alive()) leave(); },
    menu() { if (alive()) actions.menu(); },
  };
  ctx.parts = partsFor(ctx, p);
  return ctx;
}

// Ready-made pieces of screen for the games. All of them return markup for html``.
function partsFor(ctx, p) {
  const title = t => showTitle(t.title);
  return {
    // The menu, and right under it Skip while both could be stuck on a song (the game's `stuck`).
    get menu() { return app.G && p.mode.stuck?.(app.G.S) ? html`<div class="menu corner"><button class="round-btn" data-act="menu" aria-label="Game menu">${icon.menu}</button><button class="round-btn skip-now" data-key="skipnow" data-act="drop" aria-label="Skip this song">Skip</button></div>` : menuButton; },
    upright, disc, arm, field,
    guessAttrs: guessInput,
    // REVEAL ONLY: the address of a song's cover if it is safe to show, or null.
    cover: track => safeCover(track?.cover),
    // The record as the button that plays. `m` is the game's action; `small` and `big` are the label while it is silent.
    record({ m = 'play', small = 'Play', big = '', inviting = false, label = 'Play the song', ring = true } = {}) {
      const s = ctx.sound(), state = s.playing ? 'playing' : s.starting || s.warming ? 'starting' : 'idle';
      return html`<button class="record ${state} ${inviting && state === 'idle' ? 'inviting' : ''}" data-key="record" data-m="${m}" aria-label="${s.playing ? 'Playing' : label}">
        ${disc({ stages: ring ? 1 : 0, stage: 0, full: 0, playing: s.playing ? s : null })}
        <span class="label"><small>${s.playing ? (s.left === 'on' ? 'Plays' : 'Listen') : state === 'starting' ? 'Cueing' : small}</small>${s.playing ? html`<b id="left">${s.left}</b>` : html`<b>${big}</b>`}</span>${arm}</button>`;
    },
    // Shown only when the music failed. `again` and `skip` are the game's actions.
    trouble({ again = 'play', skip = 'skip' } = {}) {
      return audio.error && html`<div class="trouble" role="alert"><p>${audio.error}</p><div class="row">
        <button class="btn small" data-m="${again}">Try again</button><button class="btn small plain" data-act="menu">Change sound</button>${skip && html`<button class="btn small plain" data-m="${skip}">Skip song</button>`}</div></div>`;
    },
    who: (player, score, extra = '') => html`<span class="who"><span class="nick">${ctx.names[player]}</span>${extra}<b data-score="${player}">${score}</b></span>`,
    // The answer. Only for the reveal: these show the title, the artist, the cover and the year.
    sleeve(track, { playing = ctx.sound().playing } = {}) {
      const cover = safeCover(track.cover);
      return html`<div class="sleeve ${playing ? 'playing' : ''}"><div class="record">${disc({})}</div>
        ${cover ? html`<img src="${cover}" alt="Album cover">` : html`<div class="blank" aria-hidden="true"><span>${title(track)}</span></div>`}</div>`;
    },
    answer(track, { year = true } = {}) {
      const names = ctx.names, from = track.from === 'both' ? 'You both like this' : track.from === 0 || track.from === 1 ? `From ${names[track.from]}'s songs` : '';
      return html`<div class="answer-text"><div><h1 class="${title(track).length > 26 ? 'long' : ''}">${title(track)}</h1><p>${track.artists.join(', ')}</p>${track.anime && html`<p class="show">${track.anime[0]}</p>`}${from && html`<p class="from">${from}</p>`}</div>
        ${year && html`<b class="year-big">${track.year}</b>`}</div>`;
    },
    fixYear: index => p.mode.setYear && html`<div class="fix" role="group" aria-label="Correct the year"><button data-act="fixyear" data-i="${index}" data-n="-1" aria-label="One year earlier">-</button><span>Wrong year?</span><button data-act="fixyear" data-i="${index}" data-n="1" aria-label="One year later">+</button></div>`,
    // The whole screen for typing or saying one answer, turned to player `p`: keys, suggestions, Speak, Clear.
    // The game's action `answer` runs when it is locked in and reads ctx.typed(); `giveup` is the way out.
    typing({ p: who, above, lock, hint = 'The song or the artist', left, clock }) {
      ui.field = 'any';
      const typed = $('#g-any')?.value ?? '', picks = ['off', 'blocked', 'silent'].includes(voice.state) ? suggest(typed, catalogue().any) : [];
      const status = {
        on: html`<b>${voice.text || 'Listening'}</b><small>${hint}</small>`,
        lock: html`<b>Locking it in</b><small>Wrong? Clear it</small>`,
        blocked: html`<b>The microphone is off</b><small>Tap Speak and allow it, or type</small>`,
        silent: html`<b>Did not catch that</b><small>Tap Speak to try again, or type</small>`,
        unsure: html`<b>Is that right?</b><small>Fix it, speak again or lock it in</small>`,
        off: typed ? '' : html`<b>${canListen() ? 'Tap Speak and say it' : 'Type a few letters'}</b><small>${hint}</small>`,
      }[voice.state];
      return html`<main class="answer p${who} ${ui.ownKeys ? 'own' : ''}" data-key="typing${ctx.state.round}">
        <header><div><p>${above}</p><h1>${ctx.names[who]}</h1></div><span id="${clock}" class="clock ${left <= 5 ? 'late' : ''}" role="timer" aria-label="Seconds left">${left}</span></header>
        <form class="paper on-any" data-m="answer" data-typing data-key="form" autocomplete="off">
          <div class="slot" data-key="slot">${field('g-any', 'Name it', guessInput('go', !ui.ownKeys))}${typed && html`<button type="button" class="wipe" data-key="wipe" data-act="wipe" data-part="any" aria-label="Clear it">${cross}</button>`}</div>
          <div class="helper ${voice.state}" data-key="helper">${picks.length ? picks.map(name => html`<button type="button" class="pick" data-key="pick-${name}" data-act="pick" data-name="${name}"><span>${name}</span></button>`) : html`<div class="status" role="status">${voice.state === 'on' && html`<i class="ear">${mic}</i>`}<span>${status}</span>${clearAll()}</div>`}</div>
          ${!ui.ownKeys && keyboard()}
          <div class="row"><button type="button" class="btn plain" data-key="pass" data-m="giveup">No idea</button>${canListen() && html`<button type="button" class="btn plain speak ${voice.state === 'off' && !typed ? 'ask' : ''}" data-key="speak" data-act="speak" ${voice.state === 'on' && html`disabled`}>${mic}Speak</button>`}<button class="btn lock ${voice.state === 'lock' ? 'soon' : ''}" data-key="lock">${lock}</button></div></form></main>`;
    },
    // The whole end screen. win is 0, 1 or -1 for a tie; songs are { title, artist, year, note, marks: [a, b] }.
    over({ win, scores, songs = [], heading = 'The songs', extra = '' }) {
      const names = ctx.names;
      return html`<main class="over ${win === 0 || win === 1 ? `p${win}` : 'tie'}" data-key="over">
        <header><div class="record show playing">${disc({})}</div><h1><span>${win === 0 || win === 1 ? names[win] : 'Dead'}</span><span>${win === 0 || win === 1 ? 'wins' : 'even'}</span></h1></header>
        <div class="final">${[0, 1].map(i => html`<div class="p${i}"><span class="nick">${names[i]}</span><b>${scores[i]}</b></div>`)}</div>
        <div class="sheet">${extra}${songs.length > 0 && html`<h2>${heading}</h2><ol class="log">${songs.map(s => html`<li><div><b>${s.title}</b><small>${[s.artist, s.year, s.note].filter(x => x || x === 0).join(', ')}</small></div>
          ${s.marks && [0, 1].map(i => html`<i class="p${i}">${s.marks[i]}</i>`)}</li>`)}</ol>`}</div>
        <footer class="bar">${problem(app.error)}<button class="btn big" data-act="start">Play again</button>
          <div class="row"><button class="btn plain" data-act="games">Switch game</button><button class="btn plain" data-act="tosetup">Songs</button><button class="btn plain" data-act="leave">Home</button></div></footer></main>`;
    },
  };
}

function playScreen() {
  const G = app.G;
  if (!G || play?.G !== G) return html`<main class="wait" data-key="wait"><p>${G ? 'Getting the game ready.' : 'Waiting for the game.'}</p></main>`;
  try {
    const page = play.mode.screen(play.ctx);
    if (page) return page;
    throw new Error('the game drew nothing');
  } catch (e) {
    if (play.broken !== e.message) { play.broken = e.message; console.error('Uncaught in the game', e); }
    return html`<main class="wait" data-key="broken"><div class="sheet"><p class="problem" role="alert">This game has a problem and cannot go on.</p><button class="btn big" data-act="tosetup">Pick another game</button><button class="btn plain" data-act="leave">Home</button></div></main>`;
  }
}
const gameAct = el => { if (play) guarded(() => play.mode.actions?.[el.dataset.m]?.(play.ctx, el)); };

// Another game with one tap: the names, the songs and the room stay. On two phones both players can do it.
const gameList = (act, look) => html`<div class="swaps ${look}" data-key="swaps" role="group" aria-label="Games">${GAMES.filter(g => g.classic || (app.role !== 'guest' && app.role !== 'host')).map(g => html`<button type="button" class="swap" data-key="${g.id}" data-act="${act}" data-id="${g.id}" aria-pressed="${yes(g.id === nowPlaying())}">${g.art}<b>${g.name}</b></button>`)}</div>`;
const nowPlaying = () => app.G?.id ?? app.v?.game ?? gameOf(app.draft);
// Another game's rules say for themselves whether the song on the table can be skipped now.
const canDrop = () => app.G ? !!(play?.mode.actions.skip && play.mode.apply(structuredClone(app.G.S), 0, { type: 'skip' })) : ['listen', 'year'].includes(app.v?.phase);
function menuSheet() {
  const v = app.v, guest = app.role === 'guest';
  if (app.menu === 'games') return html`<div class="overlay" data-key="games"><div class="dialog" role="dialog" aria-modal="true" aria-labelledby="menu-title">
    <h2 id="menu-title">Which game?</h2>${gameList('swap', 'all')}
    <p class="hint">It starts right away. Names and song list stay.</p>
    <button class="btn big" data-act="closemenu">Close</button></div></div>`;
  return html`<div class="overlay" data-key="menu"><div class="dialog" role="dialog" aria-modal="true" aria-labelledby="menu-title">
    <h2 id="menu-title">${v ? `Song ${v.round + 1} of ${v.total}` : app.G ? gameById(app.G.id).name : 'Menu'}</h2>
    ${app.room && app.role === 'host' && html`<p class="facts"><b>Room ${app.room.code}</b><button class="btn small plain" data-act="copy" data-text="${roomLink()}">${ui.copied ? 'Copied' : 'Copy link'}</button></p>`}
    ${canDrop() && html`<button class="btn" data-key="drop" data-act="drop">Skip this song</button>`}
    <h3>Switch game</h3>${gameList('swap', 'strip')}<p class="hint">Names and song list stay. The score starts again.</p>
    ${guest ? html`<h3>Where does the music play?</h3>${guestSound()}` : (v?.clip ?? app.G?.S.tracks[0]?.clip)?.kind === 'spotify' && html`<h3>Where does it play?</h3>${soundPicker()}${!signedIn() && html`<button class="btn" data-act="signin">Sign in to Spotify again</button>`}`}
    ${(app.role !== 'guest' || ownSound()) && html`<div class="row"><button class="btn small plain" data-act="autoplay" aria-pressed="${yes(autoOn())}">Auto play: ${autoOn() ? 'on' : 'off'}</button></div>`}
    ${app.G && gameById(app.G.id)?.how && html`<details class="how rules" data-key="rules"><summary>How to play</summary><p>${gameById(app.G.id).how}</p></details>`}
    <button class="btn big" data-act="closemenu">Keep playing</button>
    <button class="btn plain danger" data-act="leave">Leave the game</button></div></div>`;
}

function render() {
  noteHurry();
  const next = document.createElement('div');
  next.innerHTML = html`${screens[app.screen]()}${app.menu && menuSheet()}
    ${app.busy && html`<div class="overlay busy" data-key="busy" role="status"><div class="record show playing">${disc({})}${arm}</div><p>${app.busy}</p><button class="btn small plain" data-act="cancel">Cancel</button></div>`}`.s;
  morphKids($('#app'), next);
  const look = themed() ? 'anime' : '';
  if (document.documentElement.dataset.look !== look) document.documentElement.dataset.look = look;
}
// Anime songs have a look of their own, see anime.css.
const themed = () => app.G ? !!app.G.S.tracks[0]?.anime : app.v ? app.v.anime : app.role === 'guest' ? app.lobby?.songs === 'Anime' : ['setup', 'lobby'].includes(app.screen) && app.draft.pool === 'anime';

/* ---------- taps and typing ---------- */

const setDraft = change => { Object.assign(app.draft, change); app.error = ''; save(); render(); };

const actions = {
  home() { app.room ? leave() : go('home'); },
  new(el) {
    const d = app.draft;
    d.mode = el.dataset.mode;
    if (d.mode === 'shared') d.names[0] ||= app.name;
    warmUp('demo'); go('setup'); preload();
  },
  pool(el) {
    setDraft({ pool: el.dataset.id });
    if (el.dataset.id === 'mine' && signedIn() && !app.playlists) refreshPlaylists();
    $('.panel')?.scrollIntoView({ block: 'center', behavior: calm() ? 'auto' : 'smooth' });
  },
  game(el) {
    const id = gameById(el.dataset.id) ? el.dataset.id : 'classic';
    device.set('game', id); setDraft({ game: id }); preload();
  },
  opt(el) {
    const game = gameOf(app.draft), option = ready[game]?.options?.find(o => o.key === el.dataset.opt), choice = option?.choices.find(c => String(c.value) === el.dataset.value);
    if (!choice) return;
    const opts = { ...app.draft.opts, [game]: { ...app.draft.opts?.[game], [option.key]: choice.value } };
    device.set('opts', opts); setDraft({ opts });
  },
  fixyear(el) { const i = Number(el.dataset.i), t = app.G?.S.tracks[i]; if (t) play?.ctx.fixYear(i, t.year + Number(el.dataset.n)); },
  animeset(el) { device.set('anime', el.dataset.id); setDraft({ anime: el.dataset.id }); },
  rounds(el) { setDraft({ rounds: Number(el.dataset.n) }); },
  ladder(el) { setDraft({ ladder: el.dataset.id }); },
  genre(el) {
    const { id } = el.dataset, { genres } = app.draft, now = genres.includes(id) ? genres.filter(g => g !== id) : [...genres, id];
    device.set('genres', now); setDraft({ genres: now });
  },
  // One tap picks a decade, a second tap on another one makes it a range, a third starts over.
  decade(el) {
    const y = Number(el.dataset.y), { from, to } = app.draft, single = from === to;
    setDraft({ from: single ? Math.min(from, y) : y, to: single ? Math.max(to, y) : y });
  },
  mine(el) { ui.badLink = false; setDraft({ mine: { type: el.dataset.type, id: el.dataset.id || undefined, name: el.dataset.name } }); },
  playlists: refreshPlaylists,
  devices: refreshDevices,
  output(el) {
    stopClip();
    app.output = el.dataset.id ? { type: 'device', id: el.dataset.id, name: el.dataset.name } : { type: 'browser' };
    device.set('output', app.output); warmSpotify(); render();
  },
  forget() { device.set('second', null); setDraft({ second: null, pool: app.draft.pool === 'both' ? 'hits' : app.draft.pool }); },
  signin(el) { if (el.dataset.pool) app.guest.addPool = true; signIn(el.dataset.slot); },
  signout() { spotify.logout(); app.playlists = null; app.devices = null; setDraft({ mine: null }); },
  justmine() { setDraft({ pool: 'mine', mine: { type: 'top', name: 'Your top songs' } }); tellLobby(); },
  open() {
    app.role = 'host'; app.screen = 'lobby'; app.error = '';
    if (app.room) tellLobby(); else connect();
    save(); render(); scrollTo(0, 0);
  },
  tosetup() {
    stopClip(); endPlay(); app.S = app.v = app.G = null; ui.dial = null;
    if (app.role === 'shared') app.role = null;
    go('setup'); tellLobby(); preload();
  },
  start: startGame,
  games() { app.menu = 'games'; render(); $('.dialog .btn.big')?.focus({ preventScroll: true }); },
  swap(el) {
    const { id } = el.dataset;
    if (app.role !== 'guest') return swapTo(id);
    app.menu = false; render();
    toast(app.room?.send({ t: 'swap', game: id }) ? `Starting ${gameById(id)?.name}` : 'No connection right now');
  },
  cancel() { search++; app.busy = ''; render(); },
  async copy(el) {
    try { await navigator.clipboard.writeText(el.dataset.text); ui.copied = true; ui.copyFailed = false; say('Copied.'); setTimeout(() => { ui.copied = false; render(); }, 1800); }
    catch { ui.copyFailed = true; toast('Copying is blocked here. Select the text instead.'); }
    render(); if (ui.copyFailed) $('#link')?.select();
  },
  share() { navigator.share({ title: 'Needle Drop', text: `Guess the song with me. Room ${app.room.code}`, url: roomLink() }).catch(() => {}); },
  guestsound(el) { stopClip(); audio.remote = null; app.guest.sound = el.dataset.id; if (el.dataset.id === 'own' && (app.lobby?.demo || app.v?.clip.kind === 'demo')) warmUp('demo'); else if (el.dataset.id === 'own') warmSpotify(); save(); render(); },
  addpool: addMySongs,
  askagain() { app.peer.refused = false; app.room?.send({ t: 'again' }); render(); },        // their phone tries once more, nobody has to tap there
  reconnect() { app.error = ''; connect(app.seat); render(); },
  menu() { app.menu = true; stopVoice(); if (audio.error) audio.error = ''; render(); $('.dialog .btn.big')?.focus({ preventScroll: true }); },
  closemenu() { app.menu = false; render(); waitAgain(); },
  leave() { leave(); },

  play() {
    const v = app.v;
    if (!v || v.phase !== 'listen' || audio.starting || audio.warming) return;
    if (app.role === 'guest' && !ownSound()) return toast(`${v.names[0]} plays the clip`);
    const at = { round: v.round, stage: v.r.stage };
    const { from, secs, open } = nextClip(v);
    playClip(v.clip, secs, { from, open, onend: partOver, onstart: () => { if (app.role !== 'guest') act(0, { type: 'heard', ...at }); } });
  },
  buzz(el) { act(Number(el.dataset.p), { type: 'buzz' }); },
  giveup(el) { act(el.dataset.p ? Number(el.dataset.p) : app.v.phase === 'answer' ? app.v.r.turn : me(), { type: 'giveup' }); },
  // The next song, at once. In the other games this is their own skip and their own Next, one after the other.
  drop(el) {
    app.menu = false;
    if (!app.G) {
      if (act(Number(el.dataset.p ?? me() ?? 0), { type: 'drop' }) && app.role !== 'guest' && app.v.phase === 'listen') actions.play();
      return render();
    }
    if (!canDrop()) return render();
    const { round } = app.G.S, title = showTitle(app.G.S.tracks[round].title), run = name => guarded(() => play.mode.actions[name](play.ctx, el));
    run('skip');
    if (app.G?.S.phase === 'reveal') run('next');
    if ($('#flash .toast')) $('#flash').innerHTML = '';
    toast(`Skipped. It was ${title}`); render();
  },
  more() { if (act(0, { type: 'more' }) && app.v.phase === 'listen') actions.play(); },
  skip() { stopClip(); if (act(0, { type: 'skip' })) toast('Song skipped'); render(); },
  pass() { const v = app.v; if (app.G) return $('.answer [data-m="giveup"]')?.click(); act(v.phase === 'answer' ? v.r.turn : me(), { type: 'guess', title: '', artist: '' }); },
  dial(el) { turnDial(Number(el.dataset.p), Number(el.dataset.n)); },
  year(el) { const p = Number(el.dataset.p); act(p, { type: 'year', year: ui.dial.years[p] }); buzzPhone(25); },
  fix(el) { act(0, { type: 'fixYear', year: app.v.track.year + Number(el.dataset.n) }); },
  hear() { playChorus(); },
  hush() { stopClip(); render(); },
  speak() { voice.tries = 0; if (app.v?.mode === 'duel' && audio.on) stopClip(); startVoice(); },
  pick(el) {
    edit(() => el.dataset.name);
    const [next] = emptyParts();
    if (!next) return submitGuess();
    ui.field = next; render();
    if (app.role !== 'shared' && document.activeElement?.tagName === 'INPUT') $(`#g-${next}`)?.focus();
  },
  wipe(el) {
    stopVoice();
    for (const [part, input] of inputs()) if (!el.dataset.part || el.dataset.part === part) input.value = '';
    ui.field = el.dataset.part ?? inputs()[0]?.[0] ?? 'title'; render();
  },
  autoplay() { device.set('auto', !autoOn()); render(); },
  next() { act(me() ?? 0, { type: 'next' }); },
};

function turnDial(p, n) {
  const { yearMin, yearMax } = app.v, year = clamp(ui.dial.years[p] + n, yearMin, yearMax);
  if (year !== ui.dial.years[p]) { ui.dial.years[p] = year; render(); }
}

document.addEventListener('click', e => {
  const el = e.target.closest('[data-act], [data-m]');
  if (!el || el.disabled || settling()) return;
  // A game's button with data-now has already counted when the finger landed. Only a keyboard gets here without that.
  if (el.dataset.m !== undefined) return el.dataset.now === undefined || e.detail === 0 ? gameAct(el) : undefined;
  actions[el.dataset.act]?.(el);
});
// A tap on a key must not take the focus from the text, and screen readers send only a click.
document.addEventListener('mousedown', e => { if (e.target.closest('[data-char], .pick, .wipe')) e.preventDefault(); });
document.addEventListener('click', e => { const key = e.detail === 0 && e.target.closest('[data-char]'); if (key) pressKey(key.dataset.char); });
document.addEventListener('focusin', e => {
  if (!['game', 'play'].includes(app.screen) || !['g-title', 'g-artist', 'g-any'].includes(e.target.id)) return;
  ui.field = e.target.id.slice(2);
  if (voice.state !== 'off') stopVoice();
  render();
});
// Buzzing counts from the moment the finger lands.
document.addEventListener('pointerdown', e => {
  const key = e.target.closest('[data-char]');
  if (key) { if (!settling()) pressKey(key.dataset.char); return; }
  const buzzer = e.target.closest('[data-act="buzz"]');
  if (buzzer && !buzzer.disabled) return actions.buzz(buzzer);
  const now = e.target.closest('[data-m][data-now]');
  if (now) return now.disabled || settling() ? undefined : gameAct(now);
  const ruler = e.target.closest('[data-ruler]');
  if (!ruler) return;
  const p = Number(ruler.dataset.ruler), side = ruler.dataset.flip ? 1 : -1;
  let x = e.clientX;
  const move = m => {
    if (m.pointerId !== e.pointerId) return;
    const years = Math.trunc((m.clientX - x) / 9);
    if (years) { x += years * 9; turnDial(p, years * side); }
  };
  const done = m => { if (m.pointerId === e.pointerId) for (const [name, fn] of [['pointermove', move], ['pointerup', done], ['pointercancel', done]]) removeEventListener(name, fn); };
  addEventListener('pointermove', move); addEventListener('pointerup', done); addEventListener('pointercancel', done);
});

document.addEventListener('submit', e => {
  e.preventDefault();
  if (e.target.dataset.form === 'guess') return settling() ? undefined : submitGuess();
  if (e.target.dataset.m !== undefined) return settling() ? undefined : gameAct(e.target);
  if (e.target.dataset.form === 'join') {
    const code = app.code.trim().toUpperCase();
    if (!/^[A-Z]{4}$/.test(code)) { app.error = 'Type the four letters of the room code.'; return render(); }
    const old = device.get('seat');
    app.role = 'guest'; app.error = ''; app.screen = 'join';
    connect({ code, key: old?.code === code ? old.key : '' });
    warmUp('demo'); render();
  }
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && app.menu) return actions.closemenu();
  // On a phone's keyboard, Enter moves to the artist first. With a real keyboard it submits.
  if (e.key === 'Enter' && matchMedia('(pointer: coarse)').matches && e.target.id === 'g-title' && $('#g-artist') && !$('#g-artist').value) { e.preventDefault(); $('#g-artist').focus(); }
  if (e.key === 'Enter' && e.target.id === 'name') { e.preventDefault(); e.target.blur(); }
});
document.addEventListener('input', e => {
  const { bind } = e.target.dataset, value = e.target.value;
  if (['game', 'play'].includes(app.screen) && ['g-title', 'g-artist', 'g-any'].includes(e.target.id)) { if (voice.state !== 'off') stopVoice(); render(); }
  if (bind === 'name') { app.name = value; device.set('name', value.trim()); save(); }
  if (bind === 'name0' || bind === 'name1') { app.draft.names[Number(bind.at(-1))] = value; if (bind === 'name0') { app.name = value; device.set('name', value.trim()); } save(); render(); }
  if (bind === 'code') { app.code = e.target.value = value.toUpperCase().replace(/[^A-Z]/g, ''); if (app.screen === 'join') render(); }
  if (bind === 'paste') {
    const id = value.trim() && spotify.parsePlaylistId(value.trim());
    ui.badLink = !!value.trim() && !id;
    if (id) setDraft({ mine: { type: 'playlist', id, name: 'Pasted playlist' } }); else render();
  }
});

/* ---------- start ---------- */

async function loadConfig() {
  for (let i = 0; i < 3; i++) {
    try {
      const res = await fetch('config.json', { cache: 'no-store' });
      if (res.ok) { const config = await res.json(); return typeof config?.clientId === 'string' ? config : null; }
      if (res.status < 500) return null;
    } catch { /* offline for a moment, or a static preview */ }
    await new Promise(r => setTimeout(r, 300));
  }
  return null;
}

// Phones keep old copies of a page. config.json is always fetched fresh, so it tells when there is a newer game.
const pageVersion = document.querySelector('meta[name="version"]')?.content ?? 'dev';
function moveToNewest(config) {
  const newest = config?.version, q = new URLSearchParams(location.search);
  if (!newest || pageVersion === 'dev' || newest === pageVersion || tab.get('updated') === newest || q.has('code') || q.has('error')) return false;
  tab.set('updated', newest); q.set('v', newest);
  location.replace(`${location.pathname}?${q}`);
  return true;
}
document.addEventListener('visibilitychange', async () => {
  if (document.visibilityState === 'visible' && ['home', 'setup'].includes(app.screen) && !app.busy) moveToNewest(await loadConfig());
});

async function boot() {
  const config = await loadConfig();
  if (moveToNewest(config)) return;
  if (/[?&]v=/.test(location.search)) history.replaceState(null, '', location.search.replace(/([?&])v=[^&]*&?/, '$1').replace(/[?&]$/, '') || location.pathname);
  // Spotify sends people back to 127.0.0.1 and does not accept localhost.
  if (config && location.hostname === 'localhost') return location.replace(location.href.replace('//localhost', '//127.0.0.1'));
  app.preview = !config; app.static = config?.static === true; app.clientId = config?.clientId ?? ''; app.broker = config?.broker ?? null; app.joinOrigin = config?.joinOrigin ?? null;
  const room = new URLSearchParams(location.search).get('room')?.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
  let back = null;
  if (app.clientId) {
    try { spotify.init(app.clientId); back = await spotify.finishLogin(); } catch (e) { back = { resume: tab.get('session'), error: e.message }; }
  }
  const saved = tab.get('session');
  if (app.clientId) app.draft.pool = 'hits';
  // Player 2's songs stay on this phone until they are removed. Their sign-in does not.
  const kept = device.get('second');
  if (app.clientId && Array.isArray(kept) && kept.length) { app.draft.second = kept; if (signedIn()) app.draft.pool = 'both'; }
  if (back?.resume) {
    restore(back.resume);
    if (back.secondTracks?.length) { if (app.draft.mode === 'duel') app.guestPool = back.secondTracks; else { app.draft.second = back.secondTracks; device.set('second', back.secondTracks); if (app.screen === 'home') app.draft.pool = 'both'; } }
    if (app.draft.pool === 'mine' && signedIn()) refreshPlaylists();
  } else if (!alone() && room && !(saved?.role === 'guest' && saved.seat?.code === room)) {
    app.code = room; app.screen = 'join';
  } else if (saved && !(alone() && saved.seat)) restore(saved);
  if (back?.error) app.error = back.error;
  if (app.preview) app.draft.pool = 'demo';
  if (alone()) app.draft.mode = 'shared';
  if (!gameById(app.draft.game)) app.draft.game = 'classic';
  save(); render();
  if (app.screen === 'setup') preload();
  if (back && app.screen === 'setup') $('.panel')?.scrollIntoView({ block: 'center' });
}
boot().catch(e => { console.error(e); app.screen = 'home'; render(); });
