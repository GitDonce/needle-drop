// Everything that talks to Spotify (and MusicBrainz for release years). Call init(clientId) before anything else.
import { norm, titleForms, titleOk, artistOk, showTitle } from './match.js?v=202612222211-8b0686';

const API = 'https://api.spotify.com/v1';
const ACCOUNTS = 'https://accounts.spotify.com';
const SDK_URL = 'https://sdk.scdn.co/spotify-player.js';
const SCOPES = 'streaming user-read-email user-read-private user-read-playback-state user-modify-playback-state '
  + 'playlist-read-private playlist-read-collaborative user-library-read user-top-read';
const PAGE = 50, MAX_PAGES = 6, MAX_TOP = 60, MAX_LIKED = 90, MAX_RECENT = 200;

const SIGN_IN = 'Please sign in to Spotify again.';
const FORBIDDEN = 'Spotify refused this. It needs Spotify Premium, and the account must be added as a user of the Spotify app.';
const NO_DEVICE = 'Spotify cannot find that device. Open the Spotify app on it, play any song for a second, then refresh the device list.';
const OFFLINE = 'Could not reach Spotify. Check your connection and try again.';

let clientId = '';
export function init(id) { clientId = id ?? ''; }

const sleep = ms => new Promise(done => setTimeout(done, ms));
const oops = (message, status) => Object.assign(new Error(message), { status });

// ---- storage (may be blocked, e.g. in private windows) ----
const store = {
  get(key) { try { return JSON.parse(localStorage.getItem('needle-drop:' + key)); } catch { return null; } },
  set(key, value) { try { localStorage.setItem('needle-drop:' + key, JSON.stringify(value)); return true; } catch { return false; } },
  del(key) { try { localStorage.removeItem('needle-drop:' + key); } catch { /* nothing to delete */ } },
};

// ---- signing in ----
let unsaved = null;      // tokens live here only when storage is blocked
let refreshing = null;

function tokens() {
  const t = store.get('tokens') ?? unsaved;
  return t?.refresh && t.clientId === clientId ? t : null;
}

function saveTokens(answer, oldRefresh) {
  const t = {
    clientId, access: answer.access_token, refresh: answer.refresh_token ?? oldRefresh,
    expires: Date.now() + (answer.expires_in ?? 3600) * 1000,
  };
  unsaved = store.set('tokens', t) ? null : t;
}

export const isLoggedIn = () => !!tokens();

export function logout() {
  store.del('tokens'); unsaved = null;
  closeSdk();
}

const base64url = bytes => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const randomText = bytes => base64url(crypto.getRandomValues(new Uint8Array(bytes)));
// The folder this page lives in, so the game also works below a site's root. Spotify compares it letter by letter.
export const redirectUri = () => new URL('.', location.href).href;

// Leaves the page. finishLogin() hands `resume` back after the return trip.
// `choose` makes Spotify show whose account it is, with a way to switch.
export async function login(resume, { slot, choose = slot === 'second' } = {}) {
  if (!clientId) throw oops('This server has no Spotify app set up yet (SPOTIFY_CLIENT_ID is missing).');
  if (!globalThis.crypto?.subtle) throw oops('Spotify sign-in needs a secure address (https, or http://127.0.0.1).');
  const verifier = randomText(64), state = randomText(16);
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  if (!store.set('login', { state, verifier, slot: slot ?? null, resume: resume ?? null }))
    throw oops('This browser is blocking storage, which Spotify sign-in needs. Leave private browsing and try again.');
  const query = new URLSearchParams({
    client_id: clientId, response_type: 'code', redirect_uri: redirectUri(), scope: SCOPES, state,
    code_challenge_method: 'S256', code_challenge: base64url(new Uint8Array(hash)),
  });
  if (choose) query.set('show_dialog', 'true');
  location.assign(`${ACCOUNTS}/authorize?${query}`);
}

export async function finishLogin() {
  const url = new URL(location.href), q = url.searchParams;
  const code = q.get('code'), state = q.get('state'), refused = q.get('error');
  if (!refused && !(code && state)) return null;
  for (const name of ['code', 'state', 'error']) q.delete(name);
  history.replaceState(null, '', url.pathname + url.search + url.hash);

  const pending = store.get('login');
  store.del('login');
  const resume = pending?.resume ?? null;
  if (!pending || pending.state !== state) return { resume, error: 'That Spotify sign-in did not start in this browser. Please try again.' };
  if (refused === 'access_denied') return { resume, error: 'Spotify sign-in was cancelled.' };
  try {
    if (refused) throw oops('Spotify sign-in failed.');
    const answer = await tokenRequest({
      grant_type: 'authorization_code', code, redirect_uri: redirectUri(), code_verifier: pending.verifier,
    });
    // The second player's token is used here once and never stored.
    if (pending.slot === 'second') return { resume, secondTracks: await tasteOf(answer.access_token) };
    saveTokens(answer);
    return { resume };
  } catch (err) {
    const hint = err.message.includes('added as a user') ? '' : ' If it keeps failing, check that the account is added as a user of the Spotify app.';
    return { resume, error: err.message + hint };
  }
}

async function tokenRequest(fields) {
  let res;
  try {
    res = await fetch(`${ACCOUNTS}/api/token`, { method: 'POST', body: new URLSearchParams({ client_id: clientId, ...fields }) });
  } catch { throw oops(OFFLINE); }
  if (!res.ok) throw oops(res.status < 500 && res.status !== 429 ? 'Spotify sign-in failed.' : 'Spotify is not answering. Try again in a moment.', res.status);
  return res.json();
}

// Returns a working access token. Pass the one that was just rejected to force a new one.
async function accessToken(rejected) {
  const t = tokens();
  if (!t) throw oops(SIGN_IN, 401);
  if (t.access !== rejected && t.expires - 60_000 > Date.now()) return t.access;
  return refreshing ??= refresh(t).finally(() => { refreshing = null; });
}

async function refresh(old) {
  let answer = null;
  try {
    answer = await tokenRequest({ grant_type: 'refresh_token', refresh_token: old.refresh });
  } catch (err) {
    if (err.status !== 400 && err.status !== 401) throw err;
  }
  const now = tokens();
  if (!now) throw oops(SIGN_IN, 401);                       // logged out meanwhile
  if (now.refresh !== old.refresh) return now.access;       // another tab or a new login got there first
  if (!answer) { logout(); throw oops(SIGN_IN, 401); }
  saveTokens(answer, old.refresh);
  return answer.access_token;
}

// ---- requests ----
// `token` uses that token only. `alive` is asked right before every request, so a cancelled command is never sent.
async function api(path, { method = 'GET', body, token, signal, alive } = {}) {
  let access = token ?? await accessToken(), refreshed = false, waits = 0;
  for (;;) {
    if (alive && !alive()) throw oops('Cancelled');
    let res;
    try {
      res = await fetch(API + path, {
        method, signal, body: body && JSON.stringify(body),
        headers: { Authorization: `Bearer ${access}`, ...(body && { 'Content-Type': 'application/json' }) },
      });
    } catch (err) {
      throw err?.name === 'AbortError' ? err : oops(OFFLINE);
    }
    if (res.ok) {
      try { return JSON.parse(await res.text()); } catch { return null; }   // 204, or the odd body of player commands
    }
    if (res.status === 401) {
      if (!token && !refreshed) { refreshed = true; access = await accessToken(access); continue; }
      if (!token) logout();
      throw oops(SIGN_IN, 401);
    }
    if (res.status === 429) {
      const secs = Math.max(1, Number(res.headers.get('Retry-After')) || 2);
      if (secs > 10 || ++waits > 2) throw oops(`Spotify asks us to slow down. Try again in ${secs > 90 ? Math.ceil(secs / 60) + ' minutes' : secs + ' seconds'}.`, 429);
      await sleep(secs * 1000);
      continue;
    }
    if (res.status === 403) throw oops(FORBIDDEN, 403);
    if (res.status === 404) throw oops(path.startsWith('/me/player') ? NO_DEVICE : 'Spotify could not find that.', 404);
    throw oops('Spotify had a problem. Try again in a moment.', res.status);
  }
}

// ---- songs ----
function shuffle(list) {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Accepts a bare track, { item } (new playlists), or { track } (liked songs, old playlists). year is null if unknown.
function toTrack(entry) {
  const t = [entry?.item, entry?.track, entry].find(x => x && typeof x === 'object');
  if (!t?.name || t.is_local || t.is_playable === false || t.restrictions || !/^spotify:track:\w+$/.test(t.uri ?? '')) return null;
  const artists = (t.artists ?? []).map(a => a?.name).filter(Boolean);
  if (!artists.length) return null;
  const year = Number(String(t.album?.release_date ?? '').slice(0, 4));
  const images = t.album?.images ?? [];
  return {
    title: t.name, artists, year: year >= 1900 ? year : null,
    cover: (images[1] ?? images[0])?.url ?? null, clip: { kind: 'spotify', uri: t.uri, ...(t.duration_ms > 0 && { length: Math.round(t.duration_ms / 1000) }) },
  };
}

const songKey = t => `${titleForms(t.title)[0] ?? t.title.toLowerCase()}|${norm(t.artists[0]) || t.artists[0].toLowerCase()}`;

// One entry per song. Of several releases the oldest wins, because its year is closest to the truth.
function usable(entries) {
  const songs = new Map();
  for (const t of entries.map(toTrack)) {
    if (!t?.year) continue;
    const key = songKey(t), seen = songs.get(key);
    if (!seen || t.year < seen.year) songs.set(key, t);
  }
  noteKnown([...songs.values()]);
  return [...songs.values()];
}

// Names from the players' own music, to suggest while they type.
const MAX_KNOWN = 800;
export const knownSongs = () => { const k = store.get('known'); return Array.isArray(k) ? k.map(([title, ...artists]) => ({ title, artists })) : []; };
function noteKnown(songs) {
  const all = new Map([...knownSongs(), ...songs].map(s => [`${s.title}|${s.artists[0]}`, [s.title, ...s.artists]]));
  store.set('known', [...all.values()].slice(-MAX_KNOWN));
}

const pageOf = (path, page) => `${path}?limit=${PAGE}&offset=${page * PAGE}`;

// The first page, then the rest, or a random sample of the rest when the list is long.
async function readPages(path, token) {
  const first = await api(pageOf(path, 0), { token });
  const rest = Array.from({ length: Math.max(0, Math.ceil((first?.total ?? 0) / PAGE) - 1) }, (_, i) => i + 1);
  const more = await Promise.allSettled(shuffle(rest).slice(0, MAX_PAGES - 1).map(p => api(pageOf(path, p), { token })));
  return [first, ...more.map(m => m.value)].flatMap(p => p?.items ?? []);
}

async function readPlaylist(id) {
  const base = `/playlists/${encodeURIComponent(id)}`, blocked = err => err.status === 403 || err.status === 404;
  try { return await readPages(`${base}/items`); } catch (err) { if (!blocked(err)) throw err; }
  try { return await readPages(`${base}/tracks`); } catch (err) {
    if (!blocked(err)) throw err;
    throw oops('Spotify will not share the songs in that playlist. Use one you made or collaborate on, and check that your account is added as a user of the Spotify app.', err.status);
  }
}

async function readTop(token) {
  const lists = await Promise.all(['long_term', 'medium_term', 'short_term']
    .map(range => api(`/me/top/tracks?limit=${PAGE}&time_range=${range}`, { token })));
  const songs = usable(lists.flatMap(l => l?.items ?? []));
  if (!songs.length) throw Object.assign(oops('Spotify does not know this account\'s most played songs yet. Listen a bit more, or pick other music.'), { empty: true });
  return songs;
}
// What one player listens to: their most played songs (marked `top`), then some of their liked songs. Either may be missing.
async function tasteOf(token) {
  const [top, liked] = await Promise.allSettled([readTop(token), readPages('/me/tracks', token).then(usable)]);
  if (top.status === 'rejected' && (!top.reason.empty || !liked.value?.length)) throw top.reason;
  const best = (top.value ?? []).slice(0, MAX_TOP).map(t => ({ ...t, top: true })), has = new Set(best.map(songKey));
  return [...best, ...shuffle((liked.value ?? []).filter(t => !has.has(songKey(t)))).slice(0, MAX_LIKED)];
}
export const myTaste = () => tasteOf();

const recentUris = () => { const r = store.get('recent'); return Array.isArray(r) ? r : []; };
const remember = uri => store.set('recent', [...recentUris().filter(u => u !== uri), uri].slice(-MAX_RECENT));

export async function loadTracks(source, wanted) {
  const songs = source.type === 'top' ? await readTop()
    : usable(await (source.type === 'playlist' ? readPlaylist(source.id) : readPages('/me/tracks')));
  if (!songs.length) throw oops(source.type === 'liked' ? 'No playable liked songs found on this Spotify account.' : 'No playable songs found in that playlist.');
  const recent = recentUris(), lastPlayed = t => recent.indexOf(t.clip.uri);   // -1 is not lately; higher is more recent
  return shuffle(shuffle(songs).sort((a, b) => lastPlayed(a) - lastPlayed(b)).slice(0, wanted));
}

// count is null when Spotify does not say (playlists of other people).
export async function listPlaylists() {
  const found = [];
  for (let page = 0; page < MAX_PAGES; page++) {
    const p = await api(pageOf('/me/playlists', page));
    found.push(...(p?.items ?? []));
    if (!p?.items?.length || (page + 1) * PAGE >= p.total) break;
  }
  return found.filter(p => p?.id).map(p => ({
    id: p.id, name: p.name || 'Untitled playlist', count: p.items?.total ?? p.tracks?.total ?? null, image: p.images?.[0]?.url ?? null,
  }));
}

export function parsePlaylistId(text) {
  const s = String(text ?? '').trim();
  return s.match(/(?:^|[/:])playlist[/:]([A-Za-z0-9]{22})(?![A-Za-z0-9])/)?.[1] ?? s.match(/^[A-Za-z0-9]{22}$/)?.[0] ?? null;
}

// ---- finding our own song list on Spotify ----
const OTHER_VERSION = /\b(live|unplugged|karaoke|tribute|cover|tv size|tv edit|tv version|remix|mixed|instrumental|acoustic|demo|sped up|slowed|re-?recorded|taylor.s version)\b/gi;

const sameSong = (title, names, song) =>
  (titleOk(title, song.title) || titleOk(song.title, title)) && names.some(n => artistOk(n, song.artists));

// Spotify spells artists the way our list does, so near misses here are tribute acts and namesakes.
const spellings = name => [norm(name), norm(name).replace(/ and (the|his|her) .+$/, '')].filter(Boolean);
const sameArtist = (names, song) => names.some(n => song.artists.some(a => spellings(a).some(s => spellings(n).includes(s))));

// "Pt. 1" is not "Pt. 2", and "Blue Monday '88" is not "Blue Monday".
const digits = title => (titleForms(title)[0]?.match(/\d+/g) ?? []).join();
const nearTitle = (title, song) => digits(title) === digits(song.title) && (titleOk(title, song.title) || titleOk(song.title, title));

// How far a search result is from the plain studio version. 0 is best, null is a different song.
function oddness(raw, found, song) {
  if (song.alts?.length || song.artistAlts?.length) {          // an anime song: Spotify may write it in Japanese or in Latin letters
    const artists = [...song.artists, ...song.artistAlts], all = [song.title, ...song.alts].map(title => oddness(raw, found, { title, artists })).filter(odd => odd !== null);
    return all.length ? Math.min(...all) : null;
  }
  if (!sameArtist(found.artists, song)) return null;
  const exact = titleForms(found.title).some(f => titleForms(song.title).includes(f));
  if (!exact && !nearTitle(found.title, song)) return null;
  const odd = text => (String(text ?? '').match(OTHER_VERSION) ?? []).some(word => !norm(song.title).includes(norm(word)));
  return (exact ? 0 : 4) + (odd(raw.name) ? 2 : 0) + (odd(raw.album?.name) ? 1 : 0);
}

async function findSong(song) {
  const clean = s => s.replace(/["():]/g, ' ').replace(/\s+/g, ' ').trim();
  const title = clean(song.title), artist = clean(song.artists[0]);
  const found = [];
  const native = song.alts?.length ? [`${clean(song.alts[0])} ${clean(song.artistAlts[0] ?? song.artists[0])}`] : [];
  for (const q of [`track:${title} artist:${artist}`, `${title} ${artist}`, ...native]) {
    const answer = await api(`/search?${new URLSearchParams({ type: 'track', limit: 5, q })}`);
    for (const raw of answer?.tracks?.items ?? []) {
      const t = toTrack(raw), odd = t && oddness(raw, t, song);
      if (odd !== null) found.push({ t, odd });
    }
    if (found.some(f => f.odd === 0)) break;
  }
  const best = found.sort((a, b) => a.odd - b.odd)[0]?.t;
  return best ? { ...best, title: song.title, artists: [...song.artists], year: song.year, fixedYear: true, ...(song.anime && { anime: song.anime, alts: song.alts }) } : null;
}

export async function resolveSongs(entries, wanted) {
  const found = [], queue = [...entries];
  let problem = null, stop = false;
  while (found.length < wanted && queue.length && !stop) {
    const batch = queue.splice(0, Math.min(5, wanted - found.length));
    for (const r of await Promise.allSettled(batch.map(findSong))) {
      if (r.status === 'fulfilled') { if (r.value) found.push(r.value); continue; }
      problem = r.reason;
      if (problem.status === 401 || problem.status === 403) throw problem;
      if (!problem.status || problem.status === 429) stop = true;   // offline or told to wait: more searches will not help
    }
  }
  if (!found.length) throw problem ?? oops('None of these songs could be found on Spotify. Try again or pick other music.');
  return found;
}

// ---- release years ----
const years = new Map();
let yearLine = Promise.resolve(), lastAsk = -Infinity;

// Spotify dates remasters and compilations by their own release, so ask MusicBrainz for the first one.
export function originalYear(track) {
  if (track.fixedYear) return Promise.resolve(null);
  const key = songKey(track);
  if (years.has(key)) return Promise.resolve(Math.min(years.get(key), track.year));
  const job = yearLine.then(async () => {
    if (!years.has(key)) {
      const wait = lastAsk + 1100 - Date.now();
      if (wait > 0) await sleep(wait);
      lastAsk = Date.now();
      const year = await firstRelease(track);
      if (!year) return null;
      years.set(key, year);
    }
    return Math.min(years.get(key), track.year);
  }).catch(() => null);
  yearLine = job;
  return job;
}

async function firstRelease(track) {
  const lucene = s => s.replace(/[+\-&|!(){}[\]^"~*?:\\/]/g, '\\$&');
  const shown = showTitle(track.title).replace(/\s(feat|ft)\.?\s.*$/i, '');
  const title = shown.replace(/\s*[([][^)\]]*[)\]]?\s*$/, '') || shown;
  const query = `recording:"${lucene(title)}" AND artist:"${lucene(track.artists[0])}"`;
  const abort = new AbortController(), timer = setTimeout(() => abort.abort(), 6000);
  try {
    const res = await fetch(`https://musicbrainz.org/ws/2/recording?${new URLSearchParams({ query, fmt: 'json', limit: 50 })}`,
      { signal: abort.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!res.ok) return null;
    const { recordings = [] } = await res.json();
    const found = recordings
      .filter(r => sameSong(r.title ?? '', (r['artist-credit'] ?? []).map(c => c.name ?? c.artist?.name ?? ''), track))
      .map(r => Number(String(r['first-release-date'] ?? '').slice(0, 4)))
      .filter(y => y >= 1900);
    return found.length ? Math.min(...found) : null;
  } finally { clearTimeout(timer); }
}

// ---- playing ----
export async function listDevices() {
  const answer = await api('/me/player/devices');
  return (answer?.devices ?? []).filter(d => d.id && !d.is_restricted && d.id !== sdk.id)
    .map(d => ({ id: d.id, name: d.name, type: d.type, active: !!d.is_active }));
}

const playCommand = (deviceId, uri, { from = 0, ...opts } = {}) => api(`/me/player/play?device_id=${encodeURIComponent(deviceId)}`,
  { method: 'PUT', body: { uris: [uri], position_ms: Math.round(from * 1000) }, ...opts });

const within = (promise, ms, otherwise) => {
  let timer;
  return Promise.race([promise, new Promise(done => { timer = setTimeout(done, ms, otherwise); })]).finally(() => clearTimeout(timer));
};

// Shared start/stop logic. `how` supplies:
//   prepare(), touch() (needs the tap itself), send(uri, opts), pause(), state() -> null | { playing, uri, from, position },
//   nudge(), every (ms between looks), limit (ms to start), latency (ms a pause takes), failed (message)
// Commands go out one at a time, and every play() or stop() makes older ones step aside.
function makePlayer(how) {
  let gen = 0, timer = 0, abort = null, line = Promise.resolve();
  let dirty = !!how.wasLoud?.();   // a play command went out and silence has not been confirmed since
  let riskUntil = 0;       // a sent command may still turn into sound until then
  let last = null;         // { asked, actual }: Spotify may swap in another release of the same track
  const queue = job => (line = line.then(job, job));
  const quietPause = () => within(Promise.resolve().then(how.pause).catch(() => {}), 3000);

  function supersede() {
    clearTimeout(timer);
    const old = abort;
    if (old) setTimeout(() => old.abort(), 2000);   // do not wait long for a command that hangs
    abort = null;
    return ++gen;
  }

  // Resolves after the first pause, then keeps checking until it is really silent or a newer play() takes over.
  function hush(mine) {
    const ours = () => gen === mine;
    const pause = () => queue(() => ours() ? quietPause() : undefined);
    const first = pause(), giveUp = Date.now() + 15_000;
    (async () => {
      await first;
      while (ours() && Date.now() < giveUp) {
        const s = await within(how.state().catch(() => undefined), 3000);
        if (!ours()) return;
        if (s === undefined || s?.playing) await pause();
        else if (Date.now() >= riskUntil) { dirty = false; how.loud?.(false); return; }
        await sleep(how.every);
      }
    })();
    return first;
  }

  async function start(mine, uri, secs, { onstart, onend, from = 0 }) {
    const alive = () => gen === mine;
    await how.prepare();
    let sentAt = 0;
    const control = new AbortController();
    await queue(async () => {
      if (!alive()) return;
      if (dirty) await quietPause();
      if (!alive()) return;
      abort = control;
      dirty = true; riskUntil = Infinity; sentAt = Date.now(); how.loud?.(true);
      try {
        const sent = how.send(uri, { signal: control.signal, alive, from }).then(() => true);
        if (!await within(sent, how.limit)) { control.abort(); throw oops(how.failed); }
        riskUntil = Date.now() + 4000;
      } catch (err) {
        riskUntil = err.status < 500 ? 0 : Date.now() + 4000;   // a clear "no" cannot turn into sound later
        throw err;
      }
    });

    let state = null, before = null, nudged = false, asked = 0, ready = !how.settle;
    while (alive()) {
      const left = sentAt + how.limit - Date.now();
      if (left <= 0) throw oops(how.failed);
      asked = Date.now();
      state = await within(how.state().catch(err => { if (err.status === 401 || err.status === 403) throw err; return null; }), left, null);
      if (!alive()) return;
      // "Playing" can still mean loading in silence. Only a position that moves is music.
      if (state?.playing && hasBegun(state, before, Date.now() - sentAt) && (!how.settle || moving(state, before))) {
        if (ready || !await how.settle(uri, from, alive)) break;
        ready = true; state = null; nudged = false;
      }
      before = state;
      if (!nudged && Date.now() - sentAt >= 2500) { nudged = true; Promise.resolve(how.nudge?.()).catch(() => {}); }
      await sleep(how.every);
    }
    if (!alive()) return;

    riskUntil = 0;
    last = { asked: uri, actual: state.uri };
    remember(uri);
    const played = state.position - from * 1000 + (Date.now() - asked) / 2;
    const startedAt = Date.now(), wait = left => { timer = setTimeout(finish, Math.max(0, left - how.latency)); };
    // The clip ends when that much music has played. If the song stalled on the way, it gets the missing time back.
    async function finish() {
      const look = Date.now(), s = await within(how.state().catch(() => null), 400, null);
      if (!alive()) return;
      const left = s?.playing ? (from + secs) * 1000 - s.position - (Date.now() - look) / 2 : 0;
      if (left > how.latency + 120 && left <= secs * 1000 && Date.now() - startedAt < secs * 1000 + 6000) return wait(left);
      await hush(mine);
      if (alive()) onend?.();
    }
    if (how.settle) wait(secs * 1000 - played);
    else timer = setTimeout(async () => { await hush(mine); if (alive()) onend?.(); }, Math.max(0, secs * 1000 - played - how.latency));
    onstart?.();

    function moving(s, before) {
      return !!before?.playing && before.uri === s.uri && s.position > before.position;
    }

    function hasBegun(s, before, elapsed) {
      const past = s.position - from * 1000, onTime = past <= elapsed + 500 && past >= -1000;
      const ours = s.uri === uri || s.from === uri || (last?.asked === uri && last.actual === s.uri);
      if (!ours) return onTime && s.uri !== last?.asked && s.uri !== last?.actual;
      return onTime || (before?.playing && before.uri === s.uri && s.position > before.position);
    }
  }

  return {
    async prepare() { how.touch?.(); await how.prepare(); },
    play(clip, secs, on = {}) {
      how.touch?.();
      const mine = supersede();
      return start(mine, clip.uri, secs, on).catch(err => {
        if (gen !== mine) return;             // replaced or stopped: nobody is waiting for this error
        clearTimeout(timer);
        if (dirty) hush(mine);
        throw err?.name === 'AbortError' ? oops(how.failed) : err;
      });
    },
    async stop() {
      const mine = supersede();
      if (dirty) await hush(mine);
    },
  };
}

// The app plays on when this page is reloaded or closed, so the page notes which device it left playing.
const LOUD_MS = 10 * 60_000;
const loudDevice = () => { const l = store.get('loud'); return l && Date.now() - l.at < LOUD_MS ? l.id : null; };
globalThis.addEventListener?.('pagehide', () => {
  const id = loudDevice(), access = tokens()?.access;
  if (id && access) fetch(`${API}/me/player/pause?device_id=${encodeURIComponent(id)}`,
    { method: 'PUT', keepalive: true, headers: { Authorization: `Bearer ${access}` } }).catch(() => {});
});

// The Spotify app on a phone, computer or speaker.
export function devicePlayer(deviceId) {
  return makePlayer({
    wasLoud: () => loudDevice() === deviceId,
    loud: on => on ? store.set('loud', { id: deviceId, at: Date.now() }) : store.del('loud'),
    every: 300, limit: 10_000, latency: 150,
    failed: 'The song did not start on that device. Open the Spotify app there, play any song for a second, then try again.',
    async prepare() { await accessToken(); },
    send: (uri, opts) => playCommand(deviceId, uri, opts),
    pause: () => api(`/me/player/pause?device_id=${encodeURIComponent(deviceId)}`, { method: 'PUT' }),
    async state() {
      const s = await api('/me/player');
      if (!s?.item || (s.device?.id && s.device.id !== deviceId)) return null;
      return { playing: s.is_playing && s.progress_ms > 0, uri: s.item.uri, from: s.item.linked_from?.uri, position: s.progress_ms ?? 0 };
    },
  });
}

// This browser, through Spotify's Web Playback SDK. There is one connection per page.
const sdk = { script: null, opening: null, player: null, id: null, error: null, onReady: null, onFail: null };
const TRY_APP = 'Try again, or choose the Spotify app as the place where sound plays.';

function closeSdk(err = null) {
  const old = sdk.player;
  sdk.player = sdk.id = sdk.loaded = null; sdk.error = err;
  sdk.onFail?.(err ?? oops(SIGN_IN, 401));
  try { old?.disconnect(); } catch { /* already gone */ }
}

function loadSdk() {
  return sdk.script ??= new Promise((done, fail) => {
    if (globalThis.Spotify?.Player) return done();
    globalThis.onSpotifyWebPlaybackSDKReady = done;
    const el = document.createElement('script');
    el.src = SDK_URL;
    el.onerror = () => { sdk.script = null; el.remove(); fail(oops(`Spotify's player could not be loaded. ${TRY_APP}`)); };
    document.head.append(el);
  });
}

function createSdkPlayer() {
  const player = sdk.player = new Spotify.Player({
    name: 'Needle Drop', volume: 1,
    getOAuthToken: give => { accessToken().then(give, () => {}); },
  });
  const on = (event, fn) => player.addListener(event, data => { if (sdk.player === player) fn(data); });
  on('ready', ({ device_id }) => { sdk.id = device_id; sdk.onReady?.(); });
  on('not_ready', ({ device_id }) => { if (sdk.id === device_id) sdk.id = null; });
  on('initialization_error', () => closeSdk(oops(`This browser cannot play Spotify. ${TRY_APP}`, 403)));
  on('authentication_error', () => closeSdk(oops(SIGN_IN, 401)));
  on('account_error', () => closeSdk(oops(FORBIDDEN, 403)));
  // playback_error is left alone: it also fires for a harmless pause with nothing loaded.
}

function openSdk() {
  if (sdk.player && sdk.id) return Promise.resolve();
  return sdk.opening ??= (async () => {
    if (!isLoggedIn()) throw oops(SIGN_IN, 401);
    sdk.error = null;
    let late = false;
    const connected = (async () => {
      await loadSdk();
      if (late) return;
      const ready = new Promise((done, fail) => { sdk.onReady = done; sdk.onFail = fail; });
      if (!sdk.player) createSdkPlayer();
      touchSdk();
      await Promise.all([ready, sdk.player.connect().then(ok => { if (!ok) throw oops(`This browser could not connect to Spotify. ${TRY_APP}`); })]);
      return true;
    })();
    late = !await within(connected, 12_000);
    if (late) throw oops(`This browser took too long to connect to Spotify. ${TRY_APP}`);
  })().catch(err => { sdk.onFail = null; closeSdk(); throw err; })
    .finally(() => { sdk.opening = sdk.onReady = sdk.onFail = null; });
}

// Phones only allow sound that a tap asked for, so this must run before any await.
function touchSdk() {
  try { Promise.resolve(sdk.player?.activateElement?.()).catch(() => {}); } catch { /* not needed here */ }
}

// iPhones ignore the volume a page asks for.
const fixedVolume = () => /iP(hone|ad|od)/.test(navigator.userAgent ?? '') || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const volume = async v => { try { await within(Promise.resolve(sdk.player?.setVolume?.(v)), 800); } catch { /* keeps its volume */ } };

// Without control over the volume only the very first song runs in, because that one is always slow to load.
const runsIn = uri => sdk.loaded !== uri && !!sdk.player?.seek && !(fixedVolume() && sdk.loaded);

const inBrowser = makePlayer({
  every: 100, limit: 7000, latency: 0,
  failed: `The song did not start in this browser. ${TRY_APP}`,
  prepare: openSdk,
  touch: touchSdk,
  nudge: () => sdk.player?.resume(),
  // The first moments of a new song can stutter or stay silent while it loads. So a new song runs in for a blink, unheard
  // where the volume can be changed, and then starts again cleanly from the right spot. True if it did.
  async settle(uri, from, alive) {
    const { player } = sdk;
    if (!runsIn(uri)) return false;
    await sleep(120);
    for (const step of [() => player.pause(), () => player.seek(Math.round(from * 1000)), () => volume(1), () => player.resume()]) {
      if (!alive()) return true;
      try { await within(Promise.resolve(step()), 1500); } catch { /* plays on as it is */ }
    }
    sdk.loaded = uri;
    return true;
  },
  async send(uri, opts) {
    await volume(runsIn(uri) && !fixedVolume() ? 0 : 1);
    try { await playCommand(sdk.id, uri, opts); } catch (err) {
      if (err.status !== 404 && !(err.status >= 500)) throw err;
      await sleep(800);                    // a brand new device can take a moment to be known
      await openSdk();
      await playCommand(sdk.id, uri, opts);
    }
  },
  async pause() { await sdk.player?.pause(); await volume(1); },
  async state() {
    if (sdk.error) throw sdk.error;
    const s = await sdk.player?.getCurrentState();
    if (!s) return null;
    const t = s.track_window?.current_track;
    return { playing: !s.paused && !(s.loading && !s.position), uri: t?.uri, from: t?.linked_from?.uri, position: s.position ?? 0 };
  },
});
export const browserPlayer = () => inBrowser;
