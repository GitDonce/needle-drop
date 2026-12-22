// Everything outside is faked: fetch, storage, the page and Spotify's player. Nothing here touches the network.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

const LOGIN_KEY = 'needle-drop:login', TOKENS = 'needle-drop:tokens', RECENT = 'needle-drop:recent';
const hold = () => { let open; const wait = new Promise(done => { open = done; }); return { wait, open }; };
const reply = (status, body, headers = {}) => new Response(status === 204 ? null : typeof body === 'string' ? body : JSON.stringify(body ?? {}), { status, headers });

// A fresh copy of the module in a fresh fake page. `routes` maps "METHOD host/path" to an answer.
let copies = 0;
async function page({ href = 'https://game.test/', routes = {}, signedIn = true, blocked = false } = {}) {
  const saved = new Map(), calls = [];
  const guard = fn => (...a) => { if (blocked) throw new Error('storage is blocked'); return fn(...a); };
  globalThis.localStorage = {
    getItem: guard(k => saved.get(k) ?? null), setItem: guard((k, v) => { saved.set(k, String(v)); }), removeItem: guard(k => { saved.delete(k); }),
  };
  const at = new URL(href);
  globalThis.location = { href, origin: at.origin, assign(url) { this.went = url; } };
  globalThis.history = { replaceState(_, __, url) { location.href = new URL(url, location.href).href; } };
  globalThis.fetch = async (url, opts = {}) => {
    const u = new URL(url), method = opts.method ?? 'GET';
    const call = { method, url: u, path: u.pathname.replace(/^\/v1/, ''), opts, at: Date.now(), q: u.searchParams,
      token: opts.headers?.Authorization?.replace('Bearer ', ''), body: opts.body instanceof URLSearchParams ? Object.fromEntries(opts.body) : opts.body && JSON.parse(opts.body) };
    if (opts.signal?.aborted) throw new DOMException('aborted', 'AbortError');
    calls.push(call);
    const route = routes[`${method} ${call.path}`];
    if (!route) throw new Error(`No fake answer for ${method} ${call.path}`);
    const answer = typeof route === 'function' ? Promise.resolve(route(call)) : Promise.resolve(route);
    const aborted = new Promise((_, fail) => opts.signal?.addEventListener('abort', () => fail(new DOMException('aborted', 'AbortError'))));
    const a = await Promise.race([answer, aborted]);
    return a instanceof Response ? a.clone() : reply(200, a);
  };
  const sp = await import(`../public/spotify.js?copy=${++copies}`);
  sp.init('client');
  const setTokens = t => saved.set(TOKENS, JSON.stringify({ clientId: 'client', access: 'A1', refresh: 'R1', expires: Date.now() + 3600e3, ...t }));
  if (signedIn) setTokens();
  return { sp, saved, calls, routes, setTokens, read: k => JSON.parse(saved.get(k) ?? 'null'), to: path => calls.filter(c => c.path === path) };
}

// Fake clock that lets promises settle between ticks.
const breathe = () => new Promise(done => setImmediate(done));
function clock(t) {
  t.mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_800_000_000_000 });
  return async (ms, step = 50) => {
    for (let i = 0; i < 4; i++) await breathe();
    for (let gone = 0; gone < ms; gone += step) { t.mock.timers.tick(step); await breathe(); await breathe(); }
  };
}

const uri = id => `spotify:track:${id}`;
const song = (id, { name = `Song ${id}`, artist = 'Artist', date = '1999-05-01', ...more } = {}) => ({
  type: 'track', uri: uri(id), name, artists: [{ name: artist }],
  album: { name: 'Album', release_date: date, images: [{ url: 'big' }, { url: 'https://i.scdn.co/image/mid' }] }, ...more,
});
const ids = tracks => tracks.map(t => t.clip.uri.split(':')[2]).sort();

// ---- signing in ----
test('login sends a correct PKCE request and remembers where to come back to', async () => {
  const p = await page({ signedIn: false });
  assert.equal(p.sp.isLoggedIn(), false);
  await p.sp.login({ rounds: 10 });
  const u = new URL(location.went), kept = p.read(LOGIN_KEY), q = u.searchParams;
  assert.equal(u.origin + u.pathname, 'https://accounts.spotify.com/authorize');
  assert.ok(kept.verifier.length >= 43 && kept.verifier.length <= 128 && /^[\w-]+$/.test(kept.verifier));
  assert.equal(q.get('code_challenge'), createHash('sha256').update(kept.verifier).digest('base64url'));
  assert.deepEqual([q.get('code_challenge_method'), q.get('response_type'), q.get('client_id'), q.get('redirect_uri'), q.get('state'), q.get('show_dialog')],
    ['S256', 'code', 'client', 'https://game.test/', kept.state, null]);
  for (const s of ['streaming', 'user-top-read', 'user-library-read', 'playlist-read-private', 'user-modify-playback-state']) assert.ok(q.get('scope').split(' ').includes(s));
  assert.deepEqual(kept.resume, { rounds: 10 });
});

test('below a site\'s root, Spotify returns to the page\'s own folder', async () => {
  for (const href of ['https://name.github.io/needle-drop/', 'https://name.github.io/needle-drop/index.html?room=ABCD#x']) {
    const p = await page({ signedIn: false, href, routes: { 'POST /api/token': { access_token: 'A', refresh_token: 'R' } } });
    await p.sp.login({}, { choose: true });
    const q = new URL(location.went).searchParams;
    assert.deepEqual([q.get('redirect_uri'), q.get('show_dialog'), p.sp.redirectUri()], ['https://name.github.io/needle-drop/', 'true', 'https://name.github.io/needle-drop/']);
    location.href = `${q.get('redirect_uri')}?code=C&state=${q.get('state')}`;
    await p.sp.finishLogin();
    assert.equal(p.calls[0].body.redirect_uri, 'https://name.github.io/needle-drop/');
    assert.equal(location.href, 'https://name.github.io/needle-drop/');
  }
});

test('login explains a missing client id and blocked storage', async () => {
  const p = await page({ signedIn: false, blocked: true });
  await assert.rejects(p.sp.login({}), /blocking storage/);
  p.sp.init('');
  await assert.rejects(p.sp.login({}), /SPOTIFY_CLIENT_ID/);
});

test('finishLogin swaps the code for tokens and cleans the address', async () => {
  const p = await page({ signedIn: false, href: 'https://game.test/?code=C&state=S', routes: { 'POST /api/token': { access_token: 'A', refresh_token: 'R', expires_in: 3600 } } });
  p.saved.set(LOGIN_KEY, JSON.stringify({ state: 'S', verifier: 'V', slot: null, resume: { x: 1 } }));
  assert.deepEqual(await p.sp.finishLogin(), { resume: { x: 1 } });
  assert.deepEqual(p.calls[0].body, { client_id: 'client', grant_type: 'authorization_code', code: 'C', redirect_uri: 'https://game.test/', code_verifier: 'V' });
  assert.equal(location.href, 'https://game.test/');
  assert.equal(p.sp.isLoggedIn(), true);
  assert.equal(p.saved.has(LOGIN_KEY), false);
  assert.equal(await p.sp.finishLogin(), null);
  p.sp.logout();
  assert.equal(p.sp.isLoggedIn(), false);
});

test('finishLogin leaves ordinary addresses alone', async () => {
  const p = await page({ href: 'https://game.test/?room=ABCD' });
  assert.equal(await p.sp.finishLogin(), null);
  assert.equal(location.href, 'https://game.test/?room=ABCD');
});

test('finishLogin reports a cancelled, foreign or failed sign-in and still resumes', async () => {
  const back = async (query, routes) => {
    const p = await page({ signedIn: false, href: 'https://game.test/' + query, routes });
    p.saved.set(LOGIN_KEY, JSON.stringify({ state: 'S', verifier: 'V', resume: 7 }));
    const r = await p.sp.finishLogin();
    assert.equal(r.resume, 7); assert.equal(location.href, 'https://game.test/'); assert.equal(p.sp.isLoggedIn(), false);
    return { ...r, calls: p.calls };
  };
  assert.match((await back('?error=access_denied&state=S')).error, /cancelled/);
  const foreign = await back('?code=C&state=EVIL');
  assert.match(foreign.error, /did not start in this browser/); assert.equal(foreign.calls.length, 0);
  assert.match((await back('?code=C&state=S', { 'POST /api/token': reply(400) })).error, /failed.*added as a user/);
});

test('the second player signs in without touching the first login', async () => {
  const p = await page({ href: 'https://game.test/?code=C&state=S', routes: {
    'POST /api/token': { access_token: 'SECOND', refresh_token: 'R2' }, 'GET /me/top/tracks': { items: [song('a'), song('b')] } } });
  const before = p.saved.get(TOKENS);
  await p.sp.login({ y: 1 }, { slot: 'second' });
  assert.equal(new URL(location.went).searchParams.get('show_dialog'), 'true');
  p.saved.set(LOGIN_KEY, JSON.stringify({ ...p.read(LOGIN_KEY), state: 'S' }));
  const r = await p.sp.finishLogin();
  assert.deepEqual(r.resume, { y: 1 }); assert.deepEqual(ids(r.secondTracks), ['a', 'b']);
  assert.ok(p.to('/me/top/tracks').every(c => c.token === 'SECOND'));
  assert.equal(p.saved.get(TOKENS), before);
  assert.ok(![...p.saved.values()].join().includes('SECOND'));

  location.href = 'https://game.test/?code=C&state=S';
  p.saved.set(LOGIN_KEY, JSON.stringify({ state: 'S', verifier: 'V', slot: 'second', resume: 2 }));
  p.routes['GET /me/top/tracks'] = reply(403);
  assert.match((await p.sp.finishLogin()).error, /added as a user/);
  assert.equal(p.saved.get(TOKENS), before);
});

// ---- tokens and errors ----
test('an expired token is refreshed once for many requests, and the new refresh token is kept', async () => {
  const p = await page({ routes: { 'POST /api/token': { access_token: 'A2', refresh_token: 'R2', expires_in: 3600 }, 'GET /me/player/devices': { devices: [] } } });
  p.setTokens({ expires: Date.now() + 1000 });
  await Promise.all([p.sp.listDevices(), p.sp.listDevices(), p.sp.listDevices()]);
  assert.equal(p.to('/api/token').length, 1);
  assert.deepEqual(p.to('/api/token')[0].body, { client_id: 'client', grant_type: 'refresh_token', refresh_token: 'R1' });
  assert.ok(p.to('/me/player/devices').every(c => c.token === 'A2'));
  assert.equal(p.read(TOKENS).refresh, 'R2');
});

test('401: one refresh and one retry; the old refresh token stays if none is sent', async () => {
  const p = await page({ routes: { 'POST /api/token': { access_token: 'A2' }, 'GET /me/player/devices': c => c.token === 'A2' ? { devices: [] } : reply(401) } });
  await Promise.all([p.sp.listDevices(), p.sp.listDevices()]);
  assert.equal(p.to('/api/token').length, 1); assert.equal(p.read(TOKENS).refresh, 'R1');
  p.routes['GET /me/player/devices'] = reply(401);
  const before = p.calls.length;
  await assert.rejects(p.sp.listDevices(), /sign in/);
  assert.equal(p.calls.length - before, 3);
  assert.equal(p.sp.isLoggedIn(), false);
});

test('a refused refresh signs out, an outage does not, and another tab\'s newer token is used', async () => {
  const p = await page({ routes: { 'GET /me/player/devices': c => { assert.equal(c.token, 'TAB'); return { devices: [] }; }, 'POST /api/token': reply(503) } });
  p.setTokens({ expires: 0 });
  await assert.rejects(p.sp.listDevices(), /not answering/); assert.equal(p.sp.isLoggedIn(), true);
  p.routes['POST /api/token'] = () => { p.setTokens({ access: 'TAB', refresh: 'R9' }); return reply(400); };
  await p.sp.listDevices(); assert.equal(p.read(TOKENS).refresh, 'R9');
  p.setTokens({ expires: 0 }); p.routes['POST /api/token'] = reply(400);
  await assert.rejects(p.sp.listDevices(), /sign in/); assert.equal(p.sp.isLoggedIn(), false);
});

test('logging out during a refresh stays logged out', async () => {
  const gate = hold();
  const p = await page({ routes: { 'POST /api/token': async () => { await gate.wait; return { access_token: 'A2', refresh_token: 'R2' }; } } });
  p.setTokens({ expires: 0 });
  const asked = p.sp.listDevices();
  p.sp.logout(); gate.open();
  await assert.rejects(asked, /sign in/); assert.equal(p.sp.isLoggedIn(), false);
});

test('403, 404 and offline have clear messages', async () => {
  const p = await page({ routes: { 'GET /me/player/devices': reply(403) } });
  await assert.rejects(p.sp.listDevices(), /Spotify Premium, and the account must be added as a user/);
  p.routes['GET /me/player/devices'] = reply(404);
  await assert.rejects(p.sp.listDevices(), /cannot find that device/);
  p.routes['GET /me/player/devices'] = () => { throw new TypeError('Failed to fetch'); };
  await assert.rejects(p.sp.listDevices(), /Could not reach Spotify/);
});

test('429 waits for Retry-After, and gives up on long waits', async t => {
  const run = clock(t);
  let busy = 1;
  const p = await page({ routes: { 'GET /me/player/devices': () => busy-- > 0 ? reply(429, {}, { 'Retry-After': '3' }) : { devices: [] } } });
  const asked = p.sp.listDevices();
  await run(2900); assert.equal(p.calls.length, 1);
  await run(200); await asked; assert.equal(p.calls.length, 2);
  p.routes['GET /me/player/devices'] = reply(429, {}, { 'Retry-After': '600' });
  await assert.rejects(p.sp.listDevices(), /10 minutes/); assert.equal(p.calls.length, 3);
});

// ---- songs ----
test('playlists: both response shapes, old address as fallback, unusable entries skipped', async () => {
  const bad = [{ item: null }, { track: null }, null, { track: song('x', { is_local: true }) }, { track: { ...song('x'), uri: 'spotify:local:x' } },
    { item: { type: 'episode', uri: 'spotify:episode:1', name: 'Podcast' } }, { track: song('x', { date: null }) }, { track: song('x', { date: '0000' }) }, { track: song('x', { is_playable: false }) }];
  const p = await page({ routes: { 'GET /playlists/P/items': { total: 12, items: [{ item: song('a') }, { item: { ...song('b'), track: true } }, ...bad] } } });
  const got = await p.sp.loadTracks({ type: 'playlist', id: 'P' }, 10);
  assert.deepEqual(ids(got), ['a', 'b']);
  assert.deepEqual(got.find(t => t.title === 'Song a'), { title: 'Song a', artists: ['Artist'], year: 1999, cover: 'https://i.scdn.co/image/mid', clip: { kind: 'spotify', uri: uri('a') } });
  for (const status of [403, 404]) {
    p.routes['GET /playlists/P/items'] = reply(status); p.routes['GET /playlists/P/tracks'] = { total: 1, items: [{ track: song('c') }] };
    assert.deepEqual(ids(await p.sp.loadTracks({ type: 'playlist', id: 'P' }, 10)), ['c']);
  }
  p.routes['GET /playlists/P/tracks'] = reply(403);
  await assert.rejects(p.sp.loadTracks({ type: 'playlist', id: 'P' }, 10), /one you made or collaborate on/);
  p.routes['GET /playlists/P/items'] = { total: 1, items: bad };
  await assert.rejects(p.sp.loadTracks({ type: 'playlist', id: 'P' }, 10), /No playable songs/);
});

test('paging: all of a short list, a random sample of a long one, and a lost page is survivable', async () => {
  let total = 120;
  const p = await page({ routes: { 'GET /me/tracks': c => {
    const from = Number(c.q.get('offset'));
    if (from === 50) return reply(500);
    return { total, items: Array.from({ length: Math.min(50, total - from) }, (_, i) => ({ track: song(`n${from + i}`) })) };
  } } });
  assert.equal((await p.sp.loadTracks({ type: 'liked' }, 500)).length, 70);
  assert.deepEqual(p.calls.map(c => c.q.get('offset')).sort(), ['0', '100', '50']);
  total = 5000; p.calls.length = 0;
  assert.equal((await p.sp.loadTracks({ type: 'liked' }, 15)).length, 15);
  const offsets = p.calls.map(c => Number(c.q.get('offset')));
  assert.equal(offsets.length, 6); assert.equal(new Set(offsets).size, 6);
  assert.ok(offsets.every(o => o % 50 === 0 && o < 5000)); assert.ok(p.calls.every(c => c.q.get('limit') === '50'));
});

test('dedupe keeps the oldest release; recently played songs come last', async () => {
  const p = await page({ routes: { 'GET /me/tracks': { total: 5, items: [
    { track: song('new', { name: 'Yellow - Remastered 2011', artist: 'Coldplay', date: '2011' }) }, { track: song('old', { name: 'Yellow', artist: 'Coldplay', date: '2000-07-10' }) },
    { track: song('other', { name: 'Yellow', artist: 'Someone' }) }, { track: song('r1') }, { track: song('r2') }] } } });
  assert.deepEqual(ids(await p.sp.loadTracks({ type: 'liked' }, 10)), ['old', 'other', 'r1', 'r2']);
  p.saved.set(RECENT, JSON.stringify([uri('r1'), uri('r2')]));
  for (let i = 0; i < 8; i++) {
    assert.deepEqual(ids(await p.sp.loadTracks({ type: 'liked' }, 2)), ['old', 'other']);
    assert.deepEqual(ids(await p.sp.loadTracks({ type: 'liked' }, 3)), ['old', 'other', 'r1']);
  }
});

test('a player\'s own songs: the most played from three ranges, then liked songs', async () => {
  const p = await page({ routes: {
    'GET /me/top/tracks': c => ({ items: Array.from({ length: 50 }, (_, i) => song(c.q.get('time_range') === 'long_term' ? `l${i}` : `m${i}`)) }),
    'GET /me/tracks': c => ({ total: 200, items: Array.from({ length: 50 }, (_, i) => ({ track: song(i < 5 ? `l${i}` : `k${Number(c.q.get('offset')) + i}`) })) }) } });
  const taste = await p.sp.myTaste(), top = taste.filter(t => t.top);
  assert.deepEqual(p.calls.filter(c => c.q.get('time_range')).map(c => c.q.get('time_range')), ['long_term', 'medium_term', 'short_term']);
  assert.equal(top.length, 60); assert.equal(taste.length, 150); assert.equal(new Set(ids(taste)).size, 150);
  assert.ok(ids(taste.slice(60)).every(id => id.startsWith('k')), 'a liked song that is also a top song comes once');
  assert.equal((await p.sp.loadTracks({ type: 'top' }, 200)).length, 100);
  p.routes['GET /me/top/tracks'] = { items: [] };
  assert.equal((await p.sp.myTaste()).length, 90, 'liked songs are enough');
  p.routes['GET /me/tracks'] = { total: 0, items: [] };
  await assert.rejects(p.sp.myTaste(), /does not know/);
  p.routes['GET /me/top/tracks'] = p.routes['GET /me/tracks'] = reply(403);
  await assert.rejects(p.sp.myTaste(), e => e.status === 403);
});

test('playlist list and playlist links', async () => {
  const p = await page({ routes: { 'GET /me/playlists': c => c.q.get('offset') === '0'
    ? { total: 53, items: [{ id: '1', name: 'New', items: { total: 9 }, images: [{ url: 'i' }] }, { id: '2', name: 'Old', tracks: { total: 8 }, images: null }, null, { id: '3', name: '' }] }
    : { total: 53, items: [{ id: '4', name: 'Last', tracks: { total: 1 } }] } } });
  assert.deepEqual(await p.sp.listPlaylists(), [{ id: '1', name: 'New', count: 9, image: 'i' }, { id: '2', name: 'Old', count: 8, image: null },
    { id: '3', name: 'Untitled playlist', count: null, image: null }, { id: '4', name: 'Last', count: 1, image: null }]);
  const id = '37i9dQZF1DXcBWIGoYBM5M';
  for (const s of [id, ` ${id} `, `spotify:playlist:${id}`, `https://open.spotify.com/playlist/${id}?si=abc`, `https://open.spotify.com/intl-pl/playlist/${id}`]) assert.equal(p.sp.parsePlaylistId(s), id);
  for (const s of ['', null, 'hello', `https://open.spotify.com/track/${id}`, `spotify:album:${id}`, id + 'x', `playlist/${id}x`]) assert.equal(p.sp.parsePlaylistId(s), null);
});

test('resolveSongs picks the plain version, keeps our facts, and uses spares', async () => {
  const seen = [];
  const p = await page({ routes: { 'GET /search': c => {
    const q = c.q.get('q'); seen.push(q);
    if (q.includes('Bohemian')) return { tracks: { items: [
      song('live', { name: 'Bohemian Rhapsody - Live Aid', artist: 'Queen' }), song('kar', { name: 'Bohemian Rhapsody', artist: 'Karaoke Stars' }),
      song('good', { name: 'Bohemian Rhapsody - Remastered 2011', artist: 'Queen', date: null })] } };
    if (q.includes('Live and Let Die')) return { tracks: { items: [song('wings', { name: 'Live and Let Die - Remastered', artist: 'Wings' }), song('no', { name: 'Jet', artist: 'Wings' })] } };
    return { tracks: { items: [song('zzz', { name: 'Something Else' }), null] } };
  } } });
  const list = [{ title: 'Nowhere', artists: ['Nobody'], year: 1960 }, { title: 'Bohemian Rhapsody', artists: ['Queen'], year: 1975, hits: true }, { title: 'Live and Let Die', artists: ['Wings'], year: 1973 }, { title: 'Spare', artists: ['X'], year: 1980 }];
  const got = await p.sp.resolveSongs(list, 2);
  assert.deepEqual(got, [
    { title: 'Bohemian Rhapsody', artists: ['Queen'], year: 1975, cover: 'https://i.scdn.co/image/mid', clip: { kind: 'spotify', uri: uri('good') }, fixedYear: true },
    { title: 'Live and Let Die', artists: ['Wings'], year: 1973, cover: 'https://i.scdn.co/image/mid', clip: { kind: 'spotify', uri: uri('wings') }, fixedYear: true }]);
  assert.ok(!seen.some(q => q.includes('Spare')), 'spares are only used when needed');
  assert.ok(p.calls.every(c => c.q.get('limit') === '5' && c.q.get('type') === 'track'));
  await assert.rejects(p.sp.resolveSongs([list[0]], 1), /could be found/);
  p.routes['GET /search'] = reply(403);
  await assert.rejects(p.sp.resolveSongs(list, 2), /Premium/);
});

test('resolveSongs never plays a namesake, a tribute act or another part of the song', async () => {
  let items;
  const p = await page({ routes: { 'GET /search': () => ({ tracks: { items } }) } });
  const get = async (ours, ...found) => {
    items = found.map(([id, name, artist]) => song(id, { name, artist }));
    return p.sp.resolveSongs([{ title: ours[0], artists: [ours[1]], year: 1980 }], 1).then(r => r[0].clip.uri.split(':')[2], () => null);
  };
  const wall = ['Another Brick in the Wall, Pt. 2', 'Pink Floyd'];
  assert.equal(await get(wall, ['p1', 'Another Brick in the Wall, Pt. 1', 'Pink Floyd'], ['p2', 'Another Brick in the Wall, Part 2 - 2011 Remastered Version', 'Pink Floyd']), 'p2');
  assert.equal(await get(wall, ['p3', 'Another Brick in the Wall, Pt. 3', 'Pink Floyd'], ['live', 'Another Brick in the Wall, Pt. 2 - Live', 'Pink Floyd']), 'live');
  assert.equal(await get(['Purple Rain', 'Prince'], ['no', 'Purple Rain', 'Princess'], ['yes', 'Purple Rain', 'Prince']), 'yes');
  assert.equal(await get(["Sweet Child O' Mine", "Guns N' Roses"], ['no', "Sweet Child O' Mine", 'Guns 2 Roses']), null);
  assert.equal(await get(['Blue Monday', 'New Order'], ['no', "Blue Monday '88", 'New Order']), null);
  assert.equal(await get(['Rock Around the Clock', 'Bill Haley'], ['yes', 'Rock Around The Clock', 'Bill Haley & His Comets']), 'yes');
  assert.equal(await get(["Stayin' Alive", 'Bee Gees'], ['yes', 'Staying Alive', 'Bee Gees']), 'yes');
});

test('resolveSongs finds an anime song under its Japanese or its Latin name, but not the short TV cut', async () => {
  let items; const seen = [], ours = { title: 'Gurenge', alts: ['紅蓮華'], artists: ['LiSA'], artistAlts: [], anime: ['Demon Slayer', 'Kimetsu no Yaiba'], year: 2019 };
  const p = await page({ routes: { 'GET /search': c => { seen.push(c.q.get('q')); return { tracks: { items } }; } } });
  const get = async (...found) => { items = found.map(([id, name, artist]) => song(id, { name, artist })); return p.sp.resolveSongs([ours], 1).then(r => r[0], () => null); };
  const got = await get(['no', '紅蓮華', 'Piano Covers'], ['yes', '紅蓮華', 'LiSA']);
  assert.deepEqual([got.clip.uri, got.title, got.year, got.anime, got.alts], [uri('yes'), 'Gurenge', 2019, ours.anime, ours.alts]);
  assert.equal((await get(['tv', 'Gurenge - TV Size', 'LiSA'], ['full', 'Gurenge', 'LiSA'])).clip.uri, uri('full'));
  seen.length = 0; assert.equal(await get(['no', 'Homura', 'LiSA']), null); assert.ok(seen.includes('紅蓮華 LiSA'));
});

// ---- release years ----
test('originalYear finds the first release, one polite request at a time', async t => {
  const run = clock(t);
  const rec = (title, artist, date) => ({ title, 'artist-credit': [{ name: artist }], 'first-release-date': date });
  const p = await page({ routes: { 'GET /ws/2/recording': { recordings: [rec('Heroes', 'David Bowie', '1977-09-23'), rec('Heroes', 'David Bowie', '1899'), rec('Heroes', 'David Bowie', ''),
    rec('Heroes', 'Somebody Else', '1950'), rec('Changes', 'David Bowie', '1971')] } } });
  const track = (title, year = 2017) => ({ title, artists: ['David Bowie'], year });
  const first = p.sp.originalYear(track('"Heroes" (Live?) - 2017 Remaster')), second = p.sp.originalYear(track('Heroes!', 1970));
  await run(1000); assert.equal(await first, 1977); assert.equal(p.calls.length, 1);
  assert.equal(p.calls[0].q.get('query'), 'recording:"\\"Heroes\\"" AND artist:"David Bowie"');
  assert.deepEqual([p.calls[0].url.host, p.calls[0].q.get('fmt'), p.calls[0].q.get('limit'), p.calls[0].opts.headers], ['musicbrainz.org', 'json', '50', undefined]);
  await run(200); assert.equal(await second, 1970, 'never later than what Spotify says');
  assert.equal(await p.sp.originalYear({ ...track('Heroes'), fixedYear: true }), null);

  const count = p.calls.length;
  p.routes['GET /ws/2/recording'] = () => new Promise(() => {});
  const slow = p.sp.originalYear(track('Ashes to Ashes'));
  await run(7500); assert.equal(await slow, null);
  p.routes['GET /ws/2/recording'] = reply(503);
  const down = p.sp.originalYear(track('Ashes to Ashes')); await run(1200); assert.equal(await down, null);
  assert.equal(p.calls.length, count + 2);
});

// ---- playing ----
// A pretend Spotify Connect device: the song starts `lag` ms after the play command arrives.
function fakeSpeaker({ lag = 200 } = {}) {
  const me = { uri: null, since: null, held: 0, plays: 0, pauses: 0, heard: [], lag, dead: false };
  let wake;
  const position = () => me.since === null ? me.held : me.held + Date.now() - me.since;
  me.pause = () => { me.pauses++; me.held = position(); if (me.since !== null) me.heard.push(me.held); me.since = null; };
  me.play = (next, from = 0) => {
    me.plays++; clearTimeout(wake);
    if (!me.dead) wake = setTimeout(() => { me.uri = next; me.held = from; me.since = Date.now(); }, me.lag);
  };
  me.playing = () => me.since !== null;
  me.position = position;
  return me;
}
const log = () => { const seen = []; return { seen, on: { onstart: () => seen.push('start'), onend: () => seen.push('end') } }; };
const clipOf = id => ({ kind: 'spotify', uri: uri(id) });

async function device(options) {
  const box = fakeSpeaker(options);
  const p = await page({ routes: {
    'PUT /me/player/play': c => { box.play(c.body.uris[0], c.body.position_ms); return reply(204); },
    'PUT /me/player/pause': () => { if (!box.playing()) return reply(403); box.pause(); return reply(200, 'odd text'); },
    'GET /me/player': () => box.uri ? { is_playing: box.playing(), progress_ms: box.position(), item: { uri: box.uri }, device: { id: 'D' } } : reply(204),
  } });
  return { ...p, box, player: p.sp.devicePlayer('D') };
}

test('device: a longer clip carries on from where the last one stopped', async t => {
  const run = clock(t), { player, box, to } = await device(), l = log();
  await player.prepare();
  let on = player.play(clipOf('a'), 2, l.on); await run(700); await on; await run(2500);
  on = player.play(clipOf('a'), 3, { ...l.on, from: 2 }); await run(700); await on; await run(3500);
  assert.deepEqual(l.seen, ['start', 'end', 'start', 'end']);
  assert.equal(to('/me/player/play')[1].body.position_ms, 2000);
  assert.ok(Math.abs(box.heard[1] - 5000) <= 200, `stopped at ${box.heard[1]} ms`);
});

test('device: plays from the start for the asked time, then pauses', async t => {
  const run = clock(t), { player, box, to, read } = await device(), l = log();
  await player.prepare();
  const started = player.play(clipOf('a'), 2, l.on);
  await run(700); await started; assert.deepEqual(l.seen, ['start']);
  await run(2500); assert.deepEqual(l.seen, ['start', 'end']); assert.equal(box.playing(), false);
  assert.ok(Math.abs(box.heard[0] - 2000) <= 200, `heard ${box.heard[0]} ms`);
  const cmd = to('/me/player/play')[0];
  assert.deepEqual([cmd.q.get('device_id'), cmd.body], ['D', { uris: [uri('a')], position_ms: 0 }]);
  assert.deepEqual(read(RECENT), [uri('a')]);
  const again = player.play(clipOf('a'), 1, l.on);
  await run(3000); await again;
  assert.deepEqual(l.seen, ['start', 'end', 'start', 'end'], 'the same song can be replayed');
  assert.ok(Math.abs(box.heard[1] - 1000) <= 200, `heard ${box.heard[1]} ms`);
});

test('device: a clip left running by a reload can be stopped by the new page', async t => {
  const run = clock(t), d = await device();
  d.player.play(clipOf('a'), 30); await run(1000); assert.equal(d.box.playing(), true);
  const { devicePlayer } = await import('../public/spotify.js?copy=reloaded').then(sp => { sp.init('client'); return sp; });
  await Promise.all([devicePlayer('other').stop(), run(200)]); assert.equal(d.box.playing(), true, 'a different device is left alone');
  const stopped = devicePlayer('D').stop(); await run(1500); await stopped;
  assert.equal(d.box.playing(), false); assert.equal(d.saved.has('needle-drop:loud'), false);
  const pauses = d.box.pauses; await Promise.all([devicePlayer('D').stop(), run(500)]);
  assert.equal(d.box.pauses, pauses, 'nothing to stop, so nothing is sent');
});

test('device: stop while starting silences a song that begins late', async t => {
  const run = clock(t), { player, box } = await device({ lag: 1500 }), l = log();
  const started = player.play(clipOf('a'), 5, l.on);
  await run(300); const stopped = player.stop();
  await run(100); await stopped;       // stop() itself is quick
  await run(8000); await started;
  assert.deepEqual(l.seen, []); assert.equal(box.playing(), false); assert.ok(box.heard[0] <= 400);
});

test('device: stop while the play command is still on its way', async t => {
  const run = clock(t), d = await device(), gate = hold(), l = log();
  d.routes['PUT /me/player/play'] = async c => { await gate.wait; d.box.play(c.body.uris[0], c.body.position_ms); return reply(204); };
  d.player.play(clipOf('a'), 5, l.on);
  await run(200); d.player.stop(); await run(200); gate.open(); await run(6000);
  assert.deepEqual(l.seen, []); assert.equal(d.box.playing(), false);
});

test('a play stopped before its command is sent never sends it', async t => {
  const run = clock(t), gate = hold(), d = await device(), l = log();
  d.setTokens({ expires: 0 });
  d.routes['POST /api/token'] = async () => { await gate.wait; return { access_token: 'A2' }; };
  const p = d.player.play(clipOf('a'), 5, l.on);
  await run(100); await d.player.stop(); gate.open(); await run(3000); await p;
  assert.equal(d.box.plays, 0); assert.deepEqual(l.seen, []);
});

test('device: a command told to wait (429) is dropped after stop', async t => {
  const run = clock(t), d = await device(), l = log();
  d.routes['PUT /me/player/play'] = reply(429, {}, { 'Retry-After': '1' });
  d.player.play(clipOf('a'), 5, l.on); await run(300); d.player.stop();
  d.routes['PUT /me/player/play'] = c => { d.box.play(c.body.uris[0], c.body.position_ms); return reply(204); };
  await run(5000); assert.equal(d.box.plays, 0); assert.deepEqual(l.seen, []);
});

test('device: play right after stop, and two plays at once: the last wins', async t => {
  const run = clock(t), { player, box } = await device(), one = log(), two = log(), three = log();
  player.play(clipOf('a'), 5, one.on); await run(1000); assert.deepEqual(one.seen, ['start']);
  player.stop(); player.play(clipOf('b'), 2, two.on); player.play(clipOf('c'), 2, three.on);
  await run(1500);
  assert.equal(box.uri, uri('c')); assert.equal(box.playing(), true);
  await run(3000);
  assert.deepEqual([one.seen, two.seen, three.seen], [['start'], [], ['start', 'end']]); assert.equal(box.playing(), false);
});

test('device: stop during the final pause gives no onend', async t => {
  const run = clock(t), d = await device(), gate = hold(), l = log();
  d.routes['PUT /me/player/pause'] = async () => { await gate.wait; d.box.pause(); return reply(204); };
  d.player.play(clipOf('a'), 1, l.on); await run(1300);
  assert.equal(d.calls.at(-1).path, '/me/player/pause');
  d.player.stop(); gate.open(); await run(2000);
  assert.deepEqual(l.seen, ['start']); assert.equal(d.box.playing(), false);
});

test('device: errors are friendly and nothing keeps playing', async t => {
  const run = clock(t), d = await device();
  d.routes['PUT /me/player/play'] = reply(404);
  await assert.rejects(d.player.play(clipOf('a'), 2), /cannot find that device/);
  d.box.dead = true; d.routes['PUT /me/player/play'] = c => { d.box.play(c.body.uris[0], c.body.position_ms); return reply(204); };
  const l = log(), dead = assert.rejects(d.player.play(clipOf('a'), 2, l.on), /did not start on that device/);
  await run(11_000); await dead; assert.deepEqual(l.seen, []);
});

test('device list hides devices that cannot be controlled', async () => {
  const p = await page({ routes: { 'GET /me/player/devices': { devices: [{ id: '1', name: 'Phone', type: 'Smartphone', is_active: true }, { id: null, name: 'x' }, { id: '2', name: 'TV', is_restricted: true }] } } });
  assert.deepEqual(await p.sp.listDevices(), [{ id: '1', name: 'Phone', type: 'Smartphone', active: true }]);
});

// A pretend Web Playback SDK on top of the same speaker.
async function browser({ lag, scriptFails = 0, full = false } = {}) {
  const box = fakeSpeaker({ lag }), sdk = { made: [], ids: 0, order: [], resumes: 0, autoReady: true, scripts: 0 };
  class Player {
    constructor(options) { this.options = options; this.on = {}; sdk.made.push(this); }
    addListener(name, fn) { this.on[name] = fn; }
    async connect() { if (sdk.autoReady) setTimeout(() => this.on.ready({ device_id: `web${++sdk.ids}` }), 50); return true; }
    disconnect() { this.gone = true; }
    async pause() { if (box.playing()) box.pause(); }
    async resume() { sdk.resumes++; sdk.onResume?.(); }
    activateElement() { sdk.order.push('activate'); return Promise.resolve(); }
    async getCurrentState() { return box.uri ? { paused: !box.playing(), loading: false, position: box.position(), track_window: { current_track: { uri: sdk.swap?.[box.uri] ?? box.uri } } } : null; }
  }
  // The real player can also seek and change its volume. `full` notes what a listener hears.
  if (full) {
    sdk.volume = 1; sdk.audible = [];
    Object.assign(Player.prototype, {
      async seek(ms) { box.held = ms; if (box.since !== null) box.since = Date.now(); },
      async setVolume(v) { sdk.volume = v; },
      async resume() { sdk.resumes++; if (box.since === null && box.uri) { box.since = Date.now(); sdk.audible.push({ from: box.held, volume: sdk.volume }); } },
    });
  }
  delete globalThis.Spotify;
  globalThis.document = {
    createElement: () => ({ remove() {} }),
    head: { append(el) {
      sdk.scripts++; assert.equal(el.src, 'https://sdk.scdn.co/spotify-player.js');
      if (scriptFails-- > 0) return setTimeout(() => el.onerror(), 10);
      setTimeout(() => { globalThis.Spotify = { Player }; globalThis.onSpotifyWebPlaybackSDKReady(); }, 10);
    } },
  };
  const p = await page({ routes: { 'PUT /me/player/play': c => { sdk.order.push('put'); box.play(c.body.uris[0], c.body.position_ms); return reply(204); } } });
  return { ...p, box, sdk, player: p.sp.browserPlayer() };
}

test('browser: connects once, wakes audio inside the tap, plays for the asked time', async t => {
  const run = clock(t), { player, box, sdk, to } = await browser(), l = log();
  const ready = Promise.all([player.prepare(), player.prepare()]);
  await run(200); await ready; assert.deepEqual([sdk.made.length, sdk.scripts], [1, 1]);
  sdk.made[0].options.getOAuthToken(token => sdk.order.push(token)); await run(50); assert.ok(sdk.order.includes('A1'));
  sdk.order.length = 0;
  player.play(clipOf('a'), 2, l.on);
  assert.deepEqual(sdk.order, ['activate'], 'before play() returns');
  await run(500); assert.deepEqual(l.seen, ['start']);
  await run(2000); assert.deepEqual(l.seen, ['start', 'end']);
  assert.ok(Math.abs(box.heard[0] - 2000) <= 150, `heard ${box.heard[0]} ms`);
  assert.equal(to('/me/player/play')[0].q.get('device_id'), 'web1');
  sdk.made[0].on.ready({ device_id: 'web9' });
  player.play(clipOf('b'), 1, l.on); await run(2000);
  assert.equal(to('/me/player/play')[1].q.get('device_id'), 'web9', 'follows a new device id');
});

test('browser: a new song runs in unheard, then starts cleanly from the right spot', async t => {
  const run = clock(t), { player, box, sdk } = await browser({ full: true }), l = log();
  player.play(clipOf('a'), 2, l.on); await run(600); assert.equal(sdk.volume, 0 + (sdk.audible.length ? 1 : 0));
  await run(4000);
  assert.deepEqual([l.seen, sdk.audible, sdk.volume], [['start', 'end'], [{ from: 0, volume: 1 }], 1]);
  assert.ok(Math.abs(box.heard.at(-1) - 2000) <= 150, `heard ${box.heard.at(-1)} ms`);
  player.play(clipOf('a'), 3, { ...l.on, from: 2 }); await run(4500);
  assert.equal(sdk.audible.length, 1, 'a song that is loaded just carries on'); assert.ok(Math.abs(box.heard.at(-1) - 5000) <= 150);
  player.play(clipOf('b'), 2, l.on); await run(420); player.stop(); await run(6000);
  assert.deepEqual([box.playing(), sdk.volume], [false, 1], 'stopped while running in: silent, and not muted for the next song');
});

test('browser: a clip that stalls gets the missing time back', async t => {
  const run = clock(t), { player, box } = await browser({ full: true }), l = log();
  player.play(clipOf('a'), 2, l.on); await run(1200); assert.deepEqual(l.seen, ['start']);
  box.since += 900; await run(900); assert.deepEqual(l.seen, ['start']); await run(1500);
  assert.deepEqual(l.seen, ['start', 'end']); assert.ok(Math.abs(box.heard.at(-1) - 2000) <= 150, `heard ${box.heard.at(-1)} ms`);
});

test('browser: a swapped release of the song still counts, also when replayed', async t => {
  const run = clock(t), { player, sdk } = await browser(), l = log();
  sdk.swap = { [uri('a')]: uri('other') };
  player.play(clipOf('a'), 1, l.on); await run(2500);
  player.play(clipOf('a'), 1, l.on); await run(2500);
  assert.deepEqual(l.seen, ['start', 'end', 'start', 'end']);
});

test('browser: stop while starting, then play again', async t => {
  const run = clock(t), { player, box } = await browser({ lag: 1200 }), one = log(), two = log();
  await Promise.all([player.prepare(), run(200)]);
  player.play(clipOf('a'), 5, one.on); await run(300); player.stop(); await run(6000);
  assert.deepEqual(one.seen, []); assert.equal(box.playing(), false); assert.ok(box.heard[0] <= 200);
  player.play(clipOf('a'), 5, one.on); await run(300); player.stop(); player.play(clipOf('b'), 1, two.on); await run(5000);
  assert.deepEqual([one.seen, two.seen], [[], ['start', 'end']]); assert.equal(box.playing(), false);
});

test('browser: replay over a running clip restarts it; stop mid-clip gives no onend', async t => {
  const run = clock(t), { player, box } = await browser(), one = log(), two = log();
  player.play(clipOf('a'), 9, one.on); await run(2000); assert.deepEqual(one.seen, ['start']);
  let from = null;
  player.play(clipOf('a'), 3, { ...two.on, onstart() { two.on.onstart(); from = box.position(); } });
  await run(1000); assert.deepEqual(two.seen, ['start']); assert.ok(from < 300, 'the old clip is not mistaken for the new one');
  player.stop(); await run(100); assert.equal(box.playing(), false); await run(9000);
  assert.deepEqual([one.seen, two.seen], [['start'], ['start']]);
});

test('browser: tries resume at 2.5 s, and gives up at 7 s with advice', async t => {
  const run = clock(t), { player, box, sdk } = await browser(), l = log();
  await Promise.all([player.prepare(), run(200)]);
  box.dead = true;
  let failed = null;
  player.play(clipOf('a'), 2, l.on).catch(err => { failed = err; });
  await run(2300); assert.equal(sdk.resumes, 0); await run(500); assert.equal(sdk.resumes, 1);
  await run(3900); assert.equal(failed, null); await run(700); assert.match(failed.message, /Spotify app/); assert.equal(sdk.resumes, 1);
  sdk.onResume = () => { box.uri = uri('b'); box.held = 0; box.since = Date.now(); };
  player.play(clipOf('b'), 1, l.on); await run(4500);
  assert.deepEqual(l.seen, ['start', 'end']);
});

test('browser: a hanging play command also fails at 7 s', async t => {
  const run = clock(t), b = await browser();
  await Promise.all([b.player.prepare(), run(200)]);
  b.routes['PUT /me/player/play'] = () => new Promise(() => {});
  let failed = null; b.player.play(clipOf('a'), 2).catch(err => { failed = err; });
  await run(6800); assert.equal(failed, null); await run(400); assert.match(failed.message, /did not start in this browser/);
});

test('browser: a device Spotify does not know yet gets one retry', async t => {
  const run = clock(t), b = await browser(), l = log(), works = b.routes['PUT /me/player/play'];
  let tries = 0; b.routes['PUT /me/player/play'] = c => ++tries === 1 ? reply(404) : works(c);
  b.player.play(clipOf('a'), 1, l.on); await run(3500);
  assert.equal(tries, 2); assert.deepEqual(l.seen, ['start', 'end']);
});

test('browser: connection problems are explained and can be retried', async t => {
  const run = clock(t), { player, sdk } = await browser({ scriptFails: 1 });
  const expectFail = async (what, wait) => { const x = assert.rejects(player.prepare(), what); await run(wait); await x; };
  await expectFail(/could not be loaded/, 100);
  sdk.autoReady = false;
  await expectFail(/too long/, 12_500);
  const noPremium = assert.rejects(player.prepare(), /Premium/);
  await run(100); sdk.made.at(-1).on.account_error({ message: 'x' }); await noPremium;
  sdk.autoReady = true;
  await Promise.all([player.prepare(), run(200)]);
  assert.ok(sdk.made.slice(0, -1).every(m => m.gone)); assert.ok(!sdk.made.at(-1).gone);
});
