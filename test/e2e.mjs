// Plays whole games in Chromium against the real server. Run with: npm run test:e2e
// Needs Playwright with Chromium, here or installed globally. Everything outside this computer (Spotify,
// its Web Playback SDK, MusicBrainz, album covers, fonts) is faked below, so this proves nothing about the real services.
// SHOTS=folder saves screenshots. ONLY=text runs the tests whose name contains it.
import assert from 'node:assert/strict';
import http from 'node:http';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { mkdirSync, readdirSync } from 'node:fs';
import { PeerServer } from 'peer';
import { createServer, lanAddress } from '../server.js';
import { SONGS, ANIME, GENRES, songKey } from '../public/songs.js';
import { norm, titleOk, artistOk, showTitle } from '../public/match.js';
import { GAMES } from '../public/modes/index.js';

const require = createRequire(import.meta.url);
function loadPlaywright() {
  try { return require('playwright'); } catch { /* try the global one */ }
  try { return require(execSync('npm root -g').toString().trim() + '/playwright'); } catch { /* explained below */ }
  console.error('Playwright is missing. Install it with: npm install -g playwright && npx playwright install chromium');
  process.exit(1);
}
const { chromium } = loadPlaywright();
const { SHOTS, ONLY = '' } = process.env;
const PHONE = { viewport: { width: 360, height: 640 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 };
const TALL = { ...PHONE, viewport: { width: 390, height: 844 } };
const COMPUTER = { viewport: { width: 1280, height: 800 } };
const CLIENT_ID = 'e2e-client-id';

/* ---------- a stand-in for Spotify and MusicBrainz ---------- */

const uriOf = i => `spotify:track:${String(i).padStart(22, 'T')}`;
// Everything the fake Spotify has. It lists anime songs under their Japanese titles.
const listed = new Set(SONGS.map(songKey));
const RECORDS = [...SONGS, ...ANIME, ...GENRES.flatMap(g => g.songs).filter(s => !listed.has(songKey(s)) && listed.add(songKey(s)))];
const songOfUri = uri => RECORDS[Number(uri.replace(/\D/g, ''))];
// Every release here is a reissue ten years late, so the original year has to come from elsewhere.
const release = (song, extra = {}) => ({
  name: song.anime ? song.alts[0] ?? song.title : `${song.title} - Remastered`, uri: uriOf(RECORDS.indexOf(song)), duration_ms: 200_000, is_local: false, is_playable: true,
  artists: song.artists.map(name => ({ name })),
  album: { name: 'Reissue', release_date: `${Math.min(song.year + 10, 2026)}-03-01`, images: [{ url: 'https://i.scdn.co/image/big' }, { url: 'https://i.scdn.co/image/cover1' }] }, ...extra,
});
const some = (from, n) => SONGS.slice(from, from + n);
const ACCOUNTS = {
  ann: { top: some(40, 30), liked: some(100, 120), member: true },
  bo: { top: [...some(60, 10), ...some(230, 20)], liked: some(300, 10), member: true },   // shares ten songs with ann
  newbie: { top: [], liked: [], member: true },
  stranger: { top: some(0, 10), liked: [], member: false },
};
const PLAYLISTS = { AAAAAAAAAAAAAAAAAAAAAA: some(230, 12), BBBBBBBBBBBBBBBBBBBBBB: some(250, 12) };

const FAKE_SDK = `
  window.__sdk = { uri: null, paused: true, since: 0, at: 0, log: [], taps: [] };
  const s = window.__sdk, position = () => s.paused ? s.at : performance.now() - s.since;
  window.__start = (uri, from) => setTimeout(() => { Object.assign(s, { uri, paused: false, since: performance.now() - from }); s.log.push({ start: uri, from }); }, 250);
  window.Spotify = { Player: class {
    constructor(options) { this.options = options; this.on = {}; }
    addListener(name, fn) { this.on[name] = fn; return true; }
    async connect() { this.options.getOAuthToken(token => setTimeout(() => this.on.ready({ device_id: 'web-' + token.split('-')[1] }), 80)); return true; }
    disconnect() { s.paused = true; }
    async activateElement() { s.taps.push(navigator.userActivation.isActive); }
    async resume() { if (s.paused && s.uri && !s.dead) { s.since = performance.now() - s.at; s.paused = false; } }
    async pause() { if (!s.paused) { s.at = position(); s.paused = true; s.log.push({ pausedAt: s.at }); } }
    async getCurrentState() { return s.uri && { paused: s.paused, loading: false, position: position(), track_window: { current_track: { uri: s.uri } } }; }
  } };
  window.onSpotifyWebPlaybackSDKReady();`;

class FakeSpotify {
  constructor(...folders) {
    this.redirects = folders; this.devices = true; this.broken = new Set(); this.starts = []; this.codes = new Map(); this.tokens = new Map(); this.count = 0;
    this.logins = []; this.searches = []; this.unexpected = []; this.app = { uri: null, playing: false, since: 0, at: 0, log: [] };
  }
  issue(who) { const access = `access-${who}-${++this.count}`; this.tokens.set(access, who); return access; }
  expire(who) { for (const [token, owner] of this.tokens) if (owner === who) this.tokens.delete(token); }

  async handle(route) {
    const req = route.request(), url = new URL(req.url()), cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
    const json = (body, status = 200) => route.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(body) });
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    switch (url.hostname) {
      case 'fonts.googleapis.com': case 'fonts.gstatic.com': return route.fulfill({ contentType: 'text/css', body: '' });
      case 'i.scdn.co': return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="300" height="300" fill="#7a2f8f"/></svg>' });
      case 'sdk.scdn.co': return route.fulfill({ contentType: 'text/javascript', body: FAKE_SDK });
      case 'accounts.spotify.com': return url.pathname === '/authorize' ? this.authorize(route, url.searchParams) : this.token(new URLSearchParams(req.postData()), json);
      case 'lrclib.net': return this.lyrics(url.searchParams, json);
      case 'musicbrainz.org': return this.musicbrainz(url.searchParams.get('query'), json);
      case 'api.spotify.com': {
        const who = this.tokens.get(req.headers().authorization?.replace('Bearer ', ''));
        if (!who) return json({ error: { status: 401 } }, 401);
        if (!ACCOUNTS[who].member) return json({ error: { status: 403 } }, 403);
        return this.api(who, req, url, json, route);
      }
    }
    this.unexpected.push(req.url());
    return route.abort();
  }
  authorize(route, q) {
    this.logins.push({ dialog: q.get('show_dialog') === 'true' });
    const wrong = q.get('client_id') !== CLIENT_ID ? 'client_id' : !this.redirects.includes(q.get('redirect_uri')) ? 'redirect_uri'
      : q.get('response_type') !== 'code' || q.get('code_challenge_method') !== 'S256' || !q.get('state') ? 'request' : '';
    if (wrong) return route.fulfill({ contentType: 'text/html', body: `INVALID ${wrong}` });
    const back = extra => `${q.get('redirect_uri')}?${new URLSearchParams({ ...extra, state: q.get('state') })}`;
    const links = Object.keys(ACCOUNTS).map(who => {
      const code = `code-${++this.count}`;
      this.codes.set(code, { who, challenge: q.get('code_challenge'), redirect: q.get('redirect_uri') });
      return `<p><a id="${who}" href="${back({ code })}">Agree as ${who}</a></p>`;
    });
    return route.fulfill({ contentType: 'text/html', body: `<h1>Fake Spotify</h1>${links.join('')}<p><a id="cancel" href="${back({ error: 'access_denied' })}">Cancel</a></p>` });
  }
  token(form, json) {
    if (form.get('grant_type') === 'refresh_token') {
      const who = form.get('refresh_token')?.split('-')[1];
      return ACCOUNTS[who] ? json({ access_token: this.issue(who), refresh_token: `refresh-${who}-${this.count}`, expires_in: 3600 }) : json({ error: 'invalid_grant' }, 400);
    }
    const grant = this.codes.get(form.get('code'));
    this.codes.delete(form.get('code'));
    const proof = createHash('sha256').update(form.get('code_verifier') ?? '').digest('base64url');
    if (!grant || grant.challenge !== proof || grant.redirect !== form.get('redirect_uri') || form.get('client_id') !== CLIENT_ID) return json({ error: 'invalid_grant' }, 400);
    return json({ access_token: this.issue(grant.who), refresh_token: `refresh-${grant.who}-${this.count}`, expires_in: 3600, token_type: 'Bearer' });
  }
  async api(who, req, url, json, route) {
    const path = url.pathname.replace('/v1', ''), offset = Number(url.searchParams.get('offset') ?? 0), limit = Number(url.searchParams.get('limit') ?? 20);
    const page = (list, wrap) => json({ total: list.length, items: list.slice(offset, offset + limit).map(wrap) });
    const list = path.match(/^\/playlists\/(\w+)\/(items|tracks)$/);
    if (path === '/me/top/tracks') return page(ACCOUNTS[who].top, s => release(s));
    if (path === '/me/tracks') return page(ACCOUNTS[who].liked, s => ({ track: release(s) }));
    if (path === '/me/playlists') return json({ total: 2, items: [{ id: 'AAAAAAAAAAAAAAAAAAAAAA', name: 'Road <trip>', images: null, items: { total: 12 } }, { id: 'CCCCCCCCCCCCCCCCCCCCCC', name: 'No count', images: [] }] });
    if (list && !PLAYLISTS[list[1]]) return json({}, 404);
    if (list) return list[2] === 'items' && list[1].startsWith('B') ? json({}, 403) : page(PLAYLISTS[list[1]], s => list[2] === 'items' ? { item: release(s) } : { track: release(s) });
    if (path === '/search' && this.slow) await new Promise(done => setTimeout(done, this.slow));
    if (path === '/search') return this.search(url.searchParams.get('q'), json);
    if (path === '/me/player/devices') return json({ devices: !this.devices ? [] : [{ id: 'app-1', name: "Ann's phone", type: 'Smartphone', is_active: true, is_restricted: false }] });
    const app = this.app, device = url.searchParams.get('device_id'), at = () => app.playing ? Date.now() - app.since : app.at;
    if (path === '/me/player/play') {
      const { uris, position_ms } = req.postDataJSON();
      this.starts.push(position_ms);
      if (this.broken.has(uris[0])) return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });   // accepted, but silent
      if (device === `web-${who}`) { await req.frame().page().evaluate(([uri, from]) => window.__start(uri, from), [uris[0], position_ms]); return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } }); }
      if (device !== 'app-1') return json({}, 404);
      setTimeout(() => { Object.assign(app, { uri: uris[0], playing: true, since: Date.now() - position_ms }); app.log.push({ start: uris[0], from: position_ms }); }, 200);
      return route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
    }
    if (path === '/me/player/pause') { if (app.playing) { app.at = at(); app.playing = false; app.log.push({ pausedAt: app.at }); } return json({}); }
    if (path === '/me/player') return app.uri ? json({ device: { id: 'app-1' }, is_playing: app.playing, progress_ms: at(), item: { uri: app.uri } }) : route.fulfill({ status: 204, headers: { 'access-control-allow-origin': '*' } });
    this.unexpected.push(`${req.method()} ${path}`);
    return json({}, 404);
  }
  // Like the real search: other versions and other artists mixed in, and now and then nothing useful.
  search(q, json) {
    this.searches.push(q);
    const text = norm(q.replace(/\b(track|artist):/g, ' '));
    const song = RECORDS.filter(s => text.includes(norm(s.title.replace(/["():]/g, ' '))) && text.includes(norm(s.artists[0]))).sort((a, b) => b.title.length - a.title.length)[0];
    const other = { ...release(SONGS[0]), name: 'Something Else', uri: uriOf(9999), artists: [{ name: 'Nobody Known' }] };
    if (!song || RECORDS.indexOf(song) % 40 === 3) return json({ tracks: { items: [other] } });
    return json({ tracks: { items: [other, release(song, { name: `${song.title} - Live at Wembley`, uri: uriOf(9998) }), release(song)] } });
  }
  // Every song has its chorus at 1:05 and 2:05. Now and then the service knows nothing.
  lyrics(q, json) {
    this.lyricsAsked = (this.lyricsAsked ?? 0) + 1;
    if (this.noLyrics) return json([]);
    const at = (m, s, words) => `[0${m}:${String(s).padStart(2, '0')}.00] ${words}`, verse = n => [0, 1, 2, 3].map(i => at(n, 20 + i * 5, `a${n}${i} b${n}${i} c${n}${i}`));
    const chorus = m => ['up we go', 'and around', 'here it comes again'].map((w, i) => at(m, 5 + i * 4, w));
    return json([{ trackName: q.get('track_name'), artistName: q.get('artist_name'), duration: 201, syncedLyrics: [...verse(0), ...chorus(1), ...verse(1), ...chorus(2)].join('\n') }]);
  }
  musicbrainz(query, json) {
    const [, title, artist] = query.match(/^recording:"(.*)" AND artist:"(.*)"$/).map(s => s.replace(/\\(.)/g, '$1'));
    const song = SONGS.find(s => titleOk(title, s.title) && norm(s.artists[0]) === norm(artist));
    return json({ recordings: song ? [{ title: song.title, 'artist-credit': [{ name: artist }], 'first-release-date': `${song.year + 4}` },
      { title: song.title, 'artist-credit': [{ name: artist }], 'first-release-date': `${song.year}-05` }, { title: 'Another Song', 'artist-credit': [{ name: artist }], 'first-release-date': '1901' }] : [] });
  }
}

/* ---------- people ---------- */

let browser, shots = 0;
class Person {
  static async open(world, device, { auto = false } = {}) {
    const me = new Person();
    me.touch = !!device.hasTouch; me.errors = world.errors;
    me.context = await browser.newContext({ ...device, permissions: ['clipboard-write'] });
    world.contexts.push(me.context);
    await me.context.route(url => !world.isLocal(url), route => world.spotify.handle(route).catch(e => world.errors.push(`fake Spotify: ${e.stack}`)));
    // Most tests press every button themselves. The ones about auto play switch it on.
    await me.context.addInitScript(auto => { try { if (!auto) localStorage.setItem('nd-auto', 'false'); } catch { /* sandboxed */ } }, auto);
    me.page = await me.context.newPage();
    me.page.setDefaultTimeout(8000);
    me.page.on('pageerror', e => world.errors.push(`page error: ${e.stack}`));
    me.page.on('console', m => { if (/Ignored a message|Uncaught/.test(m.text())) world.errors.push(`console: ${m.text()}`); });
    return me;
  }
  press(selector) { const el = this.page.locator(selector).first(); return this.touch ? el.tap() : el.click(); }
  see(selector) { return this.page.waitForSelector(selector); }
  gone(selector) { return this.page.waitForSelector(selector, { state: 'detached' }); }
  text(selector) { return this.page.locator(selector).first().textContent(); }
  type(selector, value) { return this.page.fill(selector, value); }
  has(selector) { return this.page.locator(selector).count().then(n => n > 0); }
  async twice(selector, gap = 200) {
    const { x, y, width, height } = await this.page.locator(selector).first().boundingBox();
    for (const ms of [gap, 0]) { await this.page.touchscreen.tap(x + width / 2, y + height / 2); await this.wait(ms); }
  }
  wait(ms) { return this.page.waitForTimeout(ms); }
  state() { return this.page.evaluate(() => JSON.parse(sessionStorage.getItem('nd-session'))?.S); }
  // The saved state of a game other than Classic.
  game() { return this.page.evaluate(() => JSON.parse(sessionStorage.getItem('nd-session'))?.G?.S); }
  until(check, arg) { return this.page.waitForFunction(check, arg); }
  // Nothing sticks out sideways, and everything that can be tapped is big enough for a thumb.
  async look(name) {
    if (await this.has('.answer')) await this.wait(400);      // it slides in
    const bad = await this.page.evaluate(() => {
      const out = [];
      if (document.documentElement.scrollWidth > innerWidth) out.push(`page is ${document.documentElement.scrollWidth}px wide in ${innerWidth}px`);
      for (const el of document.querySelectorAll('button, input, summary')) {
        if (el.closest('.swaps.strip')) continue;                // a row to swipe through
        const r = el.getBoundingClientRect(), what = (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 30) || el.id;
        if (!r.width) continue;
        if (r.left < -1 || r.right > innerWidth + 1) out.push(`"${what}" sticks out sideways`);
        if (Math.min(el.offsetWidth / (el.matches('.key') ? .68 : 1), el.offsetHeight / (el.matches('.key') ? .85 : 1)) < 44) out.push(`"${what}" is only ${el.offsetWidth}x${el.offsetHeight}`);
        if (el.closest('.table, .answer') && (r.top < -1 || r.bottom > innerHeight + 1)) out.push(`"${what}" is cut off`);
      }
      return out;
    });
    if (SHOTS) { await this.wait(700); await this.page.screenshot({ path: `${SHOTS}/${String(++shots).padStart(2, '0')}-${name}.png` }); }
    assert.deepEqual(bad, [], `layout of ${name}`);
  }
}

// Swaps two letters in longer words, so every right answer is typed with a typo.
function typo(value) {
  const s = norm(value), i = [...s].findIndex((c, k) => k > 0 && /[a-z]/.test(c) && /[a-z]/.test(s[k + 1] ?? '') && c !== s[k + 1]);
  return s.length < 6 || i < 0 ? s : s.slice(0, i) + s[i + 1] + s[i] + s.slice(i + 2);
}

async function setYear(person, p, year) {
  for (let i = 0; i < 60; i++) {
    const off = year - Number(await person.text(`[data-key="dial${p}"] .dial-year`));
    if (!off) return;
    const n = [50, 10, 1].find(step => Math.abs(off) >= step), button = `[data-key="dial${p}"] [data-n="${Math.sign(off) * n}"]`;
    await person.press(await person.has(button) ? button : `[data-key="dial${p}"] [data-n="${Math.sign(off) * 10}"]`);
  }
  assert.fail(`the dial never reached ${year}`);
}

const scores = async person => { const v = await person.page.$$eval('.final b', els => els.map(e => Number(e.textContent))); return v; };

// One song on a shared phone: `who` buzzes at the first clip and names both, then both set a year.
async function sharedRound(phone, who, off = [0, 2]) {
  await phone.press('.record');
  await phone.see('.half.live');
  await phone.press(`[data-act="buzz"][data-p="${who}"]`);
  await phone.see('#g-title'); await phone.wait(400);
  const S = await phone.state(), t = S.tracks[S.round];
  await phone.type('#g-title', typo(showTitle(t.title))); await phone.type('#g-artist', typo(t.artists[0]));
  await phone.press('.lock');
  await sharedYears(phone, off);
  return t;
}
async function sharedYears(phone, off) {
  await phone.see('.years .dial');
  const S = await phone.state(), { year } = S.tracks[S.round];
  for (const p of [0, 1]) {
    await setYear(phone, p, Math.min(S.yearMax, year + off[p]));
    await phone.press(`[data-act="year"][data-p="${p}"]`);
  }
  await phone.see('.reveal');
}
async function next(person) { await person.press('[data-act="next"]'); await person.gone('.reveal'); }

// One song on two devices. The host names both, the guest only the artist, then both set a year.
async function duelRound(host, guest) {
  await host.press('.record');
  await host.until(() => JSON.parse(sessionStorage.getItem('nd-session')).S.r.heard);
  const S = await host.state(), t = S.tracks[S.round];
  await host.type('#g-title', typo(showTitle(t.title))); await host.type('#g-artist', typo(t.artists[0]));
  await host.press('[data-key="go"]');
  await host.see('.waiting-card');
  await guest.type('#g-artist', typo(t.artists.at(-1)));
  await guest.press('[data-key="go"]');
  while (!await guest.has('.dial')) {                     // the guest still lacks the title, so longer clips follow
    await guest.see('[data-act="pass"], .dial');
    if (!await guest.has('.dial')) {
      const stage = (await host.state()).r.stage;
      await guest.press('[data-act="pass"]');
      await host.until(n => { const { S } = JSON.parse(sessionStorage.getItem('nd-session')); return S.phase === 'year' || S.r.stage > n; }, stage);
      await guest.wait(60);
    }
  }
  const { year } = (await host.state()).tracks[S.round];
  await setYear(host, 0, year); await host.press('[data-act="year"]');
  await guest.see('.rival:has-text("has locked a year")');
  await setYear(guest, 1, Math.min(S.yearMax, year + 1)); await guest.press('[data-act="year"]');
  await host.see('.reveal'); await guest.see('.reveal');
  assert.equal(await guest.text('.answer-text h1'), showTitle(t.title));
  return t;
}

// Signs in through the fake Spotify page.
async function signIn(person, button, who) {
  await person.press(button);
  await person.page.waitForURL(/accounts\.spotify\.com/);
  await person.press(`#${who}`);
  await person.page.waitForURL(url => url.hostname === '127.0.0.1' && !url.search);
}

async function joinWithCode(guest, code, name) {
  await guest.see('#name');
  if (await guest.has('.modes')) { await guest.type('#name', name); await guest.type('#code', code); await guest.press('.join .btn'); }
  else { await guest.type('#name', name); await guest.press('.sheet .btn.big'); }
  await guest.see('.lobby.guest');
}
async function openRoom(host) {
  await host.press('[data-act="open"]');
  await host.until(() => /^[A-Z]{4}$/.test(document.querySelector('.code')?.textContent ?? ''));
  return host.text('.code');
}
// Lets a clip end by itself, so that its length can be measured.
async function wholeClip(person) { await person.press('.record'); await person.see('.record.playing'); await person.see('.record:not(.playing):not(.starting)'); }
const heardClips = person => person.page.evaluate(() => window.__sdk.log);
function checkClips(log, uri, secs, from = 0) {
  const i = log.findIndex(e => e.start === uri && Math.abs(e.from / 1000 - from) < .3), stopped = log.slice(i + 1).find(e => e.pausedAt)?.pausedAt / 1000;
  assert.ok(i >= 0, `${uri} was played`);
  assert.ok(Math.abs(stopped - secs) < 0.45, `a ${secs}s clip stopped at ${stopped}s`);
}

/* ---------- the tests ---------- */

const tests = [];
const test = (name, options, fn) => tests.push({ name, clientId: CLIENT_ID, ...(fn ? options : {}), fn: fn ?? options });

test('one phone, demo tunes: typos, steal, longer clip, year, reload, play again', { clientId: '' }, async world => {
  const phone = await Person.open(world, PHONE);
  await phone.page.goto(world.origin); await phone.see('.modes'); await phone.look('home');
  await phone.type('#name', 'Ann'); await phone.press('[data-act="new"][data-mode="shared"]');
  await phone.type('#name1', '<b>Bo</b>'); await phone.press('.card.demo'); await phone.press('[data-act="rounds"][data-n="5"]'); await phone.press('[data-id="hard"]');
  await phone.look('setup');
  await phone.press('[data-act="start"]'); await phone.see('.table'); await phone.look('table');

  // Song 1: Ann has the title with a typo and the wrong artist, Bo steals the artist, both years count.
  let t = (await phone.state()).tracks[0];
  assert.ok(await phone.page.locator('[data-act="buzz"]').first().isDisabled(), 'no buzzing before the music');
  await phone.press('.record'); await phone.see('.half.live'); await phone.look('buzz');
  await phone.press('[data-act="buzz"][data-p="0"]'); await phone.see('.answer.p0'); await phone.wait(400); await phone.look('answer');
  await phone.type('#g-title', typo(t.title)); await phone.type('#g-artist', 'Zzz Top Hat'); await phone.press('.lock');
  await phone.see('.answer.p1');
  assert.equal(await phone.text('.answer h1'), '<b>Bo</b>', 'names are text, never markup');
  assert.ok(!await phone.has('#g-title') && await phone.has('.found.p0'), 'the found title cannot be guessed again');
  await phone.type('#g-artist', typo(t.artists[0])); await phone.press('.lock');
  assert.deepEqual((await phone.state()).scores, [100, 100]);
  await phone.see('.years .dial'); await phone.look('years');
  await sharedYears(phone, [0, 1]); await phone.wait(1300); await phone.look('reveal');
  assert.deepEqual((await phone.state()).scores, [160, 140]);
  assert.equal(await phone.text('.year-big'), String(t.year));

  // "Wrong year?" moves the year and the points with it.
  await phone.press('[data-act="fix"][data-n="1"]');
  assert.deepEqual((await phone.state()).scores, [140, 160]);
  await phone.press('[data-act="fix"][data-n="-1"]');
  await next(phone);

  // Song 2: both miss, then a longer clip is worth less. A reload in the middle keeps everything.
  t = (await phone.state()).tracks[1];
  await phone.press('.record'); await phone.see('.half.live'); await phone.press('[data-act="buzz"][data-p="1"]'); await phone.see('.answer.p1'); await phone.wait(400);
  await phone.type('#g-title', 'Totally Wrong'); await phone.press('.lock');
  await phone.see('.answer.p0'); await phone.press('[data-act="pass"]'); await phone.see('.table');
  assert.equal((await phone.state()).r.stage, 1);
  await phone.page.reload(); await phone.see('.table');
  assert.deepEqual((await phone.state()).scores, [160, 140]);
  await phone.press('.record'); await phone.see('.half.live'); await phone.press('[data-act="more"]'); await phone.see('.half.live');
  assert.equal((await phone.state()).r.stage, 2, '"More" moves on and plays by itself');
  await phone.press('[data-act="buzz"][data-p="1"]'); await phone.see('.answer.p1'); await phone.wait(400);
  await phone.type('#g-title', typo(t.title)); await phone.type('#g-artist', t.artists[0].split(' ').at(-1)); await phone.press('.lock');
  await sharedYears(phone, [2, 0]);
  assert.deepEqual((await phone.state()).scores, [180, 320]);
  await next(phone);
  for (let i = 2; i < 5; i++) { await sharedRound(phone, 0); if (i < 4) await next(phone); }
  await phone.press('[data-act="next"]'); await phone.see('.over'); await phone.wait(300); await phone.look('over');
  assert.deepEqual(await scores(phone), [180 + 3 * 260, 320 + 3 * 20]);
  assert.equal(await phone.page.locator('.log li').count(), 5);
  await phone.press('[data-act="start"]'); await phone.see('.table');
  assert.deepEqual((await phone.state()).scores, [0, 0]);
  await phone.press('[data-act="menu"]'); await phone.press('.dialog [data-act="leave"]'); await phone.see('.modes');
});

test('two phones, demo tunes: wrong code, guest reload, host reload, play again', { clientId: '' }, async world => {
  const host = await Person.open(world, PHONE), guest = await Person.open(world, TALL);
  await host.page.goto(world.origin); await host.type('#name', 'Ann'); await host.press('[data-mode="duel"]');
  await host.press('.card.demo'); await host.press('[data-act="rounds"][data-n="5"]'); await host.press('[data-id="hard"]');
  const code = await openRoom(host); await host.wait(600); await host.look('lobby');
  await guest.page.goto(world.origin); await guest.type('#code', code === 'ABCD' ? 'ABCE' : 'ABCD'); await guest.press('.join .btn');
  await guest.see('.problem:has-text("no room with that code")');
  await guest.page.goto(`${world.origin}/?room=${code}`); await guest.see('.room'); await guest.look('join');
  await joinWithCode(guest, code, 'Bo'); await guest.look('guest-lobby');
  await host.press('[data-act="start"]:not([disabled])'); await guest.see('.duel');
  assert.ok(!(await guest.page.content()).includes((await host.state()).tracks[0].title), 'the answer is not on the guest\'s page');

  await duelRound(host, guest); await guest.look('guest-reveal'); await host.look('host-reveal');
  assert.deepEqual((await host.state()).scores, [260, 140]);
  await guest.press('[data-act="next"]'); await host.see('.duel');           // either player may go on
  await host.press('.record'); await host.see('.record.playing'); await guest.see('.record.playing'); await guest.look('guest-playing');

  await guest.page.reload(); await guest.see('.duel');
  assert.equal(await guest.text('.scorebar .p1 b'), '140');
  await guest.type('#g-title', 'half typed');
  await host.page.reload(); await host.see('.duel'); await guest.gone('.net');
  assert.equal(await guest.page.inputValue('#g-title'), 'half typed', 'typed text survives the host\'s reload');
  assert.deepEqual((await host.state()).scores, [260, 140]);
  await guest.type('#g-title', '');
  for (let i = 1; i < 5; i++) { await duelRound(host, guest); await host.press('[data-act="next"]'); if (i < 4) await guest.see('.duel'); }
  await host.see('.over'); await guest.see('.over'); await guest.look('guest-over');
  assert.deepEqual(await scores(host), [1300, 700]); assert.deepEqual(await scores(guest), [1300, 700]);
  await host.press('[data-act="start"]'); await guest.see('.duel');
  await host.press('[data-act="menu"]'); await host.press('.dialog [data-act="leave"]');
  await guest.see('.problem:has-text("Ann closed the room")');
});

test('static preview without a server, also inside a sandboxed frame', async world => {
  const phone = await Person.open(world, PHONE);
  await phone.page.goto(world.preview);
  assert.match(await phone.text('.sheet'), /Preview with demo tunes\. Spotify and two phones work once you host it\./);
  assert.ok(!await phone.has('#code') && !await phone.has('[data-mode="duel"]'));
  await phone.look('preview');
  await phone.press('[data-mode="shared"]'); assert.equal(await phone.page.locator('.card').count(), 1);
  await phone.press('[data-act="rounds"][data-n="5"]'); await phone.press('[data-id="hard"]'); await phone.press('[data-act="start"]');
  for (let i = 0; i < 5; i++) { await sharedRound(phone, i % 2); await phone.press('[data-act="next"]'); }
  await phone.see('.over');

  await phone.page.goto(`${world.preview}/frame`);
  const frame = phone.page.frameLocator('iframe');
  await frame.locator('[data-mode="shared"]').tap(); await frame.locator('[data-act="start"]').tap();
  await frame.locator('.record').tap(); await frame.locator('.half.live').first().waitFor();
});

test('double taps count once, also on two phones', { clientId: '' }, async world => {
  const phone = await Person.open(world, PHONE);
  await phone.page.goto(world.origin); await phone.press('[data-mode="shared"]'); await phone.press('.card.demo'); await phone.press('[data-act="rounds"][data-n="5"]'); await phone.press('[data-id="hard"]');
  await phone.press('[data-act="start"]'); await phone.see('.table');
  await phone.press('.record'); await phone.see('.half.live'); await phone.twice('[data-act="more"]'); await phone.wait(300);
  assert.equal((await phone.state()).r.stage, 1, '"More" moves on by one clip');
  await phone.see('.half.live'); await phone.press('[data-act="buzz"][data-p="1"]'); await phone.see('.answer.p1'); await phone.wait(500);
  await phone.type('#g-title', 'Totally Wrong'); await phone.twice('.lock', 300); await phone.wait(300);
  let S = await phone.state();
  assert.deepEqual([S.phase, S.r.turn, S.r.tried], ['answer', 0, [1]], 'the opponent still has the steal');
  await phone.wait(900); await phone.type('#g-title', S.tracks[0].title); await phone.type('#g-artist', S.tracks[0].artists[0]); await phone.press('.lock');
  await phone.press('[data-act="year"][data-p="1"]'); await phone.twice('[data-act="year"][data-p="0"]'); await phone.wait(300);
  S = await phone.state(); assert.deepEqual([S.round, S.phase], [0, 'reveal'], 'the answer is not skipped');

  // The countdown runs out just before the tap lands.
  await next(phone); await phone.press('.record'); await phone.see('.half.live'); await phone.press('[data-act="buzz"][data-p="0"]'); await phone.see('.answer.p0'); await phone.type('#g-title', 'Totally Wrong');
  await phone.page.evaluate(() => { const now = Date.now; Date.now = () => now() + 12_300; });
  await phone.page.waitForFunction(() => document.querySelector('.answer.p1'));
  await phone.twice('.lock'); S = await phone.state(); assert.deepEqual([S.phase, S.r.turn], ['answer', 1]);

  const host = await Person.open(world, PHONE), guest = await Person.open(world, PHONE);
  await host.page.goto(world.origin); await host.type('#name', 'Ann'); await host.press('[data-mode="duel"]'); await host.press('.card.demo');
  const code = await openRoom(host);
  await guest.page.goto(world.origin); await joinWithCode(guest, code, 'Bo');
  await guest.press('[data-act="leave"]'); await host.see('.seat.empty');                  // a slip on the back arrow
  await joinWithCode(guest, code, 'Bo'); await host.press('[data-act="start"]:not([disabled])'); await guest.see('.duel');
  await guest.press('[data-act="pass"]'); await host.see('.rival:has-text("is done")'); await host.wait(500);
  await host.twice('[data-act="pass"]'); await host.wait(300);
  S = await host.state(); assert.deepEqual([S.r.stage, S.r.done], [1, [false, false]]);
  await guest.press('[data-act="menu"]'); await guest.press('.dialog [data-act="leave"]'); await host.see('.net:has-text("Bo left the game")');
  await joinWithCode(guest, code, 'Bo').catch(() => {}); await guest.see('.duel'); await host.gone('.net');
  assert.equal((await host.state()).r.stage, 1, 'the game goes on where it was');
});

test('one phone: clips carry on, and two passes lead to the year', async world => {
  const phone = await Person.open(world, PHONE), done = () => phone.see('.record:not(.playing):not(.starting)');
  await phone.page.goto(world.hosted); await phone.press('[data-mode="shared"]'); await signIn(phone, '.bar [data-act="signin"]', 'ann');
  await phone.press('[data-act="rounds"][data-n="5"]'); await phone.press('[data-act="start"]'); await phone.see('.table');
  await phone.see('.record:not(.starting)');
  let S = await phone.state(); const { uri } = S.tracks[0].clip, sdkLog = () => heardClips(phone);
  await wholeClip(phone); checkClips(await sdkLog(), uri, 2);
  await phone.look('pass-buttons');
  assert.match(await phone.text('.more'), /\+3s/);
  await phone.press('[data-act="more"]'); await phone.see('.record.playing'); await done(); checkClips(await sdkLog(), uri, 5, 2);
  const again = (await sdkLog()).length; await phone.press('.record'); await phone.see('.record.playing'); await phone.wait(400);
  assert.equal((await sdkLog()).slice(again).find(e => e.start).from, 0, 'a tap on the record hears it all again');

  await phone.press('[data-act="giveup"][data-p="0"]'); await phone.look('one-passed');
  assert.ok(await phone.has('.half.p0[disabled]') && await phone.has('.half.p1.live'), 'only the other side can still buzz');
  await phone.press('[data-act="giveup"][data-p="1"]'); await phone.see('.flash:has-text("On to the year")'); await phone.look('both-passed');
  S = await phone.state(); assert.deepEqual([S.round, S.phase, S.scores], [0, 'year', [0, 0]]);
  await phone.gone('.flash'); await sharedYears(phone, [0, 0]); await next(phone); S = await phone.state(); assert.equal(S.round, 1);

  // A buzz cuts the first clip short: the next one carries on from right there.
  await phone.gone('.flash'); const cut = S.tracks[1].clip.uri;
  await phone.press('.record'); await phone.see('.half.live'); await phone.wait(500); await phone.press('[data-act="buzz"][data-p="0"]'); await phone.see('.answer.p0'); await phone.wait(500);
  const stopped = (await sdkLog()).at(-1).pausedAt / 1000; assert.ok(stopped < 1.9, `cut at ${stopped}`);
  await phone.type('#g-title', 'Totally Wrong'); await phone.press('.lock'); await phone.see('.answer.p1'); await phone.gone('.flash');
  await phone.type('#g-title', 'Wrong as well'); await phone.press('.lock'); await phone.see('.table'); await phone.gone('.flash');
  await phone.look('play-on'); await wholeClip(phone); checkClips(await sdkLog(), cut, 5, stopped);
});

const FAKE_EAR = () => {
  window.__ears = [];
  window.SpeechRecognition = window.webkitSpeechRecognition = class {
    start() { setTimeout(() => { if (!window.__deaf) this.onstart?.(); }, 10); if (window.__deaf) return setTimeout(() => this.onerror({ error: 'not-allowed' }), 20); window.__ears.push(this); this.tapped = navigator.userActivation.isActive; }
    abort() { this.gone = true; setTimeout(() => this.onend?.(), 5); }
  };
  window.__say = (text, isFinal = true) => { const ear = window.__ears.findLast(e => !e.gone); ear.onresult({ results: [Object.assign([{ transcript: text }], { isFinal })] }); };
};
test('one phone: buzz and say it, songs start by themselves, the far player gets the screen turned', async world => {
  const phone = await Person.open(world, PHONE, { auto: true });
  await phone.context.addInitScript(FAKE_EAR);
  const say = (...a) => phone.page.evaluate(x => window.__say(...x), a), turned = () => phone.page.$eval('.answer', el => getComputedStyle(el).rotate);
  const tap = async word => { for (const c of word) await phone.press(c === ' ' ? '.key.space' : `.key[data-char="${c}"]`); };
  await phone.page.goto(world.hosted); await phone.press('[data-mode="shared"]'); await signIn(phone, '.bar [data-act="signin"]', 'ann');
  await phone.press('[data-act="rounds"][data-n="5"]'); await phone.press('[data-id="easy"]'); await phone.press('[data-act="start"]'); await phone.see('.table');

  // The far player buzzes, taps Speak and says both. The microphone stays off until that tap.
  await phone.press('.record'); await phone.see('.half.live'); await phone.press('[data-act="buzz"][data-p="1"]'); await phone.see('.answer.p1 .speak.ask'); await phone.wait(1500);
  assert.equal(await phone.page.evaluate(() => window.__ears?.length ?? 0), 0, 'nothing listens before the button'); await phone.look('before-speaking');
  await phone.press('.speak'); await phone.see('.answer.p1 .ear'); await phone.wait(400);
  assert.equal(await turned(), '180deg'); await phone.look('listening');
  assert.equal(await phone.page.evaluate(() => window.__ears[0].tapped), true, 'the microphone opens within the tap');
  let S = await phone.state(), t = S.tracks[0];
  await say(`${showTitle(t.title)}`, false); await phone.see('.status:has-text("Listening")');
  await say(`${showTitle(t.title)} by ${t.artists[0]}`); await phone.see('.lock.soon'); await phone.look('locking');
  await phone.see('.years .dial'); assert.deepEqual((await phone.state()).scores, [0, 200]);
  await sharedYears(phone, [0, 0]); await next(phone);

  // The next song starts by itself. The near player says only the artist, is asked for the song, and stays silent.
  await phone.see('.record.playing'); await phone.see('.half.live'); await phone.press('[data-act="buzz"][data-p="0"]'); await phone.see('.answer.p0'); await phone.press('.speak'); await phone.see('.answer.p0 .ear');
  assert.equal(await turned(), 'none');
  S = await phone.state(); t = S.tracks[1];
  await say(t.artists[0]); await phone.see('.status:has-text("And the song?")');
  await phone.page.evaluate(() => window.__ears.at(-1).onerror({ error: 'no-speech' })); await phone.see('.lock.soon');

  // The other one steals by typing a few letters on the turned keys. A key stops the listening.
  await phone.see('.answer.p1'); await phone.gone('.flash'); assert.ok(!await phone.has('.ear')); await phone.press('.speak'); await phone.see('.answer.p1 .ear');
  const word = norm(showTitle(t.title)).replace(/[^a-z ].*$/, '').slice(0, 7);
  await tap(word); assert.ok(!await phone.has('.ear')); assert.equal(await phone.page.inputValue('#g-title'), word);
  await phone.look('suggestions'); await phone.press('.key[data-char="del"]'); assert.equal(await phone.page.inputValue('#g-title'), word.slice(0, -1)); await tap(word.at(-1));
  await phone.press(`.pick[data-name="${showTitle(t.title).replace(/"/g, '\\"')}"]`);
  await phone.see('.years .dial'); S = await phone.state(); assert.equal(S.r.got[1].title, 100, 'picking the last open answer locks it in');
  await sharedYears(phone, [0, 0]); await next(phone);

  // Both buzz and take it back: the same clip carries on where the buzz cut it. Nothing is skipped.
  await phone.see('.half.live'); const { uri } = (await phone.state()).tracks[2].clip; let cutAt = 0;
  for (const p of [0, 1]) {
    await phone.wait(300); await phone.press(`[data-act="buzz"][data-p="${p}"]`); await phone.see(`.answer.p${p}`); await phone.press('.speak'); await phone.see('.ear'); await phone.wait(500);
    const at = (await heardClips(phone)).findLast(e => e.pausedAt).pausedAt / 1000; assert.ok(at > cutAt && at < 4.4, `cut at ${at}`); cutAt = at;
    if (p) await say('pass'); else await phone.press('.answer [data-act="pass"]:has-text("Cancel")');
    await phone.see('.half.live'); await phone.see('.record.playing');
    const from = (await heardClips(phone)).findLast(e => e.start === uri).from / 1000; assert.ok(Math.abs(from - cutAt) < .3, `went on at ${from}, cut at ${cutAt}`);
  }
  await phone.see('.more.soon'); checkClips((await heardClips(phone)).slice(-2), uri, 5, cutAt);
  S = await phone.state(); assert.deepEqual([S.round, S.r.stage, S.phase], [2, 0, 'listen']);
  await phone.press('[data-act="giveup"][data-p="0"]'); await phone.press('[data-act="giveup"][data-p="1"]'); await phone.see('.flash:has-text("On to the year")'); await phone.see('.years .dial');
  await phone.wait(1700); assert.ok(Math.abs((await heardClips(phone)).findLast(e => e.start === uri).from / 1000 - 64.2) < .3, 'the chorus plays while they guess the year');
  await sharedYears(phone, [0, 0]); await next(phone);
  await phone.see('.record.playing'); assert.equal((await phone.state()).round, 3);

  // Without a microphone the keys are there, and a typo still counts. A wrong pair plays on by itself.
  await phone.page.evaluate(() => { window.__deaf = true; });
  await phone.see('.half.live'); await phone.press('[data-act="buzz"][data-p="0"]'); await phone.see('.answer.p0'); await phone.press('.speak'); await phone.see('.status:has-text("microphone is off")'); await phone.look('no-microphone');
  await tap('zzz'); await phone.press('.lock'); await phone.see('.answer.p1'); await phone.gone('.flash'); await phone.press('[data-act="pass"]');
  await phone.see('.table'); await phone.see('.record.playing'); assert.equal((await phone.state()).r.stage, 1);
  await phone.press('[data-act="menu"]'); await phone.look('menu');
});

test('one phone: songs from a random spot, and the chorus until the next one', async world => {
  const phone = await Person.open(world, PHONE, { auto: true });
  await phone.page.goto(world.hosted); await phone.press('[data-mode="shared"]'); await phone.press('[data-act="game"][data-id="random"]'); await signIn(phone, '.bar [data-act="signin"]', 'ann');
  assert.equal(await phone.page.getAttribute('[data-act="game"][data-id="random"]', 'aria-pressed'), 'true', 'kept through the sign-in'); await phone.look('random-setup');
  await phone.press('[data-act="rounds"][data-n="5"]'); await phone.press('[data-act="start"]'); await phone.see('.table');
  let S = await phone.state(); const spots = S.tracks.map(t => t.clip.at), starts = async uri => (await heardClips(phone)).filter(e => e.start === uri).map(e => e.from / 1000);
  assert.ok(spots.every(at => at >= 20 && at <= 155) && new Set(spots).size > 1, `spots ${spots}`);

  // Two seconds from there, then three more. Nobody knows it in the end.
  const { uri } = S.tracks[0].clip; await phone.press('.record'); await phone.see('.half.live'); await phone.see('.record:not(.playing):not(.starting)'); checkClips(await heardClips(phone), uri, spots[0] + 2, spots[0]);
  await phone.press('[data-act="more"]'); await phone.see('.half.live'); await phone.wait(200);
  assert.ok(Math.abs((await starts(uri)).at(-1) - spots[0] - 2) < .3, 'carries on from there');
  // The part ends, and three seconds later the next one starts by itself, for fewer points.
  await phone.see('.more.soon'); const ended = Date.now(); assert.equal((await phone.state()).r.stage, 1); await phone.look('thinking');
  await phone.see('.record.playing'); assert.ok(Math.abs(Date.now() - ended - 3300) < 900, `waited ${Date.now() - ended} ms`); assert.equal((await phone.state()).r.stage, 2);
  // One player passes and stays out while the song goes on. The menu holds the game.
  await phone.press('[data-act="giveup"][data-p="1"]'); await phone.press('.more:has-text("+10s")'); await phone.see('.half.p1:has-text("Passed")'); await phone.press('[data-act="giveup"][data-p="1"]:has-text("Undo")');
  // The last part does not stop by itself.
  await phone.see('.half.p1.live'); await phone.press('.more:has-text("on")'); await phone.see('.half.live'); assert.equal(await phone.text('#left'), 'on'); await phone.look('plays-on');
  await phone.page.evaluate(() => { window.__sdk.since -= 60_000; }); await phone.wait(1500); assert.ok(await phone.has('.record.playing'), 'still playing after the old 30 seconds');
  for (const label of ['Year']) { await phone.press(`.more:has-text("${label}")`); if (label !== 'Year') { await phone.see('.half.live'); await phone.wait(500); } }

  // The chorus starts with the year and does not stop for the answer. It ends with the next song.
  await phone.see('.years .dial'); await phone.wait(1700); assert.ok(Math.abs((await starts(uri)).at(-1) - 64.2) < .3, `chorus at ${(await starts(uri)).at(-1)}`);
  const count = (await heardClips(phone)).length; await sharedYears(phone, [0, 0]); await phone.wait(600); await phone.look('chorus');
  assert.equal((await heardClips(phone)).length, count, 'one piece of music'); assert.equal(await phone.text('.tools [data-act="hush"]'), 'Stop');
  world.spotify.noLyrics = true; await next(phone); await phone.see('.record.playing');
  assert.equal(await phone.page.evaluate(() => window.__sdk.uri), S.tracks[1].clip.uri);

  // Named at once: the chorus follows too. Stop and start it by hand.
  await phone.see('.half.live'); await phone.press('[data-act="buzz"][data-p="0"]'); await phone.see('.answer.p0'); await phone.wait(500);
  await phone.type('#g-title', showTitle(S.tracks[1].title)); await phone.type('#g-artist', S.tracks[1].artists[0]); await phone.press('.lock');
  await sharedYears(phone, [0, 0]); await phone.see('[data-act="hush"]'); await phone.press('[data-act="hush"]'); await phone.press('[data-act="hear"]:has-text("Play chorus")'); await phone.see('[data-act="hush"]:has-text("Stop")');
  assert.ok(Math.abs((await starts(S.tracks[1].clip.uri)).at(-1) - 64.2) < .3);
});

test('an old copy of the page moves on to the newest version, once', async world => {
  const phone = await Person.open(world, PHONE); let pages = 0;
  await phone.page.route(/needle-drop\/(\?.*)?$/, async route => { const res = await route.fetch(); pages++; await route.fulfill({ response: res, body: (await res.text()).replace('content="dev"', `content="${/v=2026/.test(route.request().url()) ? '202612222000-abcdef' : '202612221900-aaaaaa'}"`) }); });
  await phone.page.route(/config\.json/, route => route.fulfill({ json: { clientId: CLIENT_ID, static: true, version: '202612222000-abcdef' } }));
  await phone.page.goto(world.hosted); await phone.see('.home:has-text("Version 22.12. 20:00")'); assert.deepEqual([pages, phone.page.url()], [2, world.hosted]);
  await phone.look('home-version');
});

test('static host in a subfolder: sign in and play a full game on one phone', async world => {
  const phone = await Person.open(world, PHONE), folder = world.hosted;
  await phone.page.goto(folder); await phone.see('.home'); await phone.look('static-home');
  assert.ok(await phone.has('#code') && await phone.has('[data-mode="duel"]') && !/Preview/.test(await phone.text('.sheet')));
  await phone.press('[data-mode="shared"]'); await phone.look('static-setup');
  assert.equal(await phone.text('.bar .btn.big'), 'Sign in to Spotify', 'the next step is in view');
  await signIn(phone, '.bar [data-act="signin"]', 'cancel'); await phone.see('.problem:has-text("cancelled")');
  await signIn(phone, '.bar [data-act="signin"]', 'ann');
  assert.equal(phone.page.url(), folder, 'back in the same folder, with a clean address');

  world.spotify.devices = false;
  await phone.press('.line:has-text("The Spotify app")'); await phone.see('.notice:has-text("play any song and pause it")'); await phone.look('no-devices');
  world.spotify.devices = true;
  await phone.press('[data-act="devices"]:has-text("Refresh")'); await phone.press('.line:has-text("Ann\'s phone")');
  await phone.page.reload(); await phone.see('.line[aria-pressed="true"]:has-text("Ann\'s phone")');       // the choice is remembered

  await phone.press('[data-act="rounds"][data-n="5"]'); await phone.press('[data-id="hard"]'); await phone.press('[data-act="start"]'); await phone.see('.table');
  const app = world.spotify.app;
  await wholeClip(phone); checkClips(app.log, (await phone.state()).tracks[0].clip.uri, 1);
  await sharedRound(phone, 0); await next(phone);

  // A reload in the middle of a clip must not leave the song running in the app.
  await phone.press('.record'); await phone.see('.half.live'); await phone.press('[data-act="more"]'); await phone.see('.half.live');
  await phone.page.reload(); await phone.see('.table'); await phone.wait(1200);
  assert.equal(app.playing, false, 'the app is silent after a reload');

  await phone.press('[data-act="menu"]'); await phone.press('.dialog .line:has-text("This browser")'); await phone.press('[data-act="closemenu"]');
  await sharedRound(phone, 1); await next(phone);
  await phone.page.reload(); await phone.see('.table');
  await sharedRound(phone, 0); assert.ok((await phone.page.evaluate(() => window.__sdk.taps)).at(-1), 'after a reload the first tap unlocks the sound');
  await next(phone);

  // A song that stays silent can be skipped.
  const S = await phone.state(), bad = S.tracks[S.round];
  world.spotify.broken.add(bad.clip.uri);
  await phone.press('.record'); await phone.page.waitForSelector('.trouble', { timeout: 12_000 }); await phone.look('trouble');
  await phone.press('[data-act="skip"]'); await phone.gone('.trouble');
  assert.equal((await phone.state()).round, 4);
  await sharedRound(phone, 1); await phone.press('[data-act="next"]'); await phone.see('.over');
  assert.match(await phone.text('.log'), /skipped/); assert.equal(await phone.page.locator('.log li').count(), 5);
  assert.deepEqual(await scores(phone), [200 + 200 + 4 * 60, 160 + 200 + 4 * 20]);
});

test('two phones without a server: the link, both guess, the clock, voice, reloads, a phone that was away', async world => {
  const host = await Person.open(world, PHONE, { auto: true }), guest = await Person.open(world, TALL, { auto: true });
  await guest.context.addInitScript(FAKE_EAR);
  await host.page.goto(world.hosted); await host.type('#name', 'Ann'); await host.press('[data-mode="duel"]'); await signIn(host, '.bar [data-act="signin"]', 'ann');
  await host.press('[data-act="rounds"][data-n="5"]'); await host.press('[data-id="hard"]'); const code = await openRoom(host); await host.wait(500); await host.look('direct-lobby');
  const link = await host.page.getAttribute('[data-act="copy"]', 'data-text'); assert.equal(link, `${world.hosted}?room=${code}`);

  // The host is still in the messenger that sent the link: the guest keeps looking.
  await host.page.goto('about:blank');
  await guest.page.goto(link); await guest.type('#name', 'Bo'); await guest.press('.sheet .btn.big'); await guest.see('.problem:has-text("Looking for room")'); await guest.look('direct-looking');
  await host.page.goto(world.hosted); await guest.see('.lobby.guest:has-text("Ann\'s room")'); await host.see('.seat.p1:has-text("Bo")');
  // A third phone finds the seat taken.
  const third = await Person.open(world, PHONE); await third.page.goto(link); await third.type('#name', 'Cy'); await third.press('.sheet .btn.big'); await third.see('.problem:has-text("already has two players")'); await third.page.close();

  await host.press('[data-act="start"]:not([disabled])'); await guest.see('.duel'); await host.see('.duel');
  let S = await host.state(), t = S.tracks[0];
  assert.ok(!(await guest.page.content()).includes(t.title) && !(await guest.page.evaluate(() => sessionStorage.getItem('nd-session'))).includes(t.title), 'the answer is not on the guest\'s phone');
  await host.press('.record'); await guest.see('.record.playing'); assert.ok(await guest.page.locator('.speak').isDisabled(), 'the microphone would hear the song'); await guest.look('direct-playing');
  await guest.see('.speak.ask:not([disabled])'); await guest.look('direct-guess');

  // Misheard: one tap clears it. Then it is right.
  await guest.press('.speak'); await guest.see('.lock.soon, .speak[disabled]'); await guest.wait(200);
  const say = (...a) => guest.page.evaluate(x => window.__say(...x), a);
  await say('blargh fnord'); await guest.see('.clear'); assert.equal(await guest.page.inputValue('#g-title'), 'blargh fnord'); await guest.look('direct-misheard');
  await guest.press('.clear'); assert.equal(await guest.page.inputValue('#g-title'), ''); await guest.see('.speak.ask'); assert.equal((await host.state()).r.done[1], false);
  await guest.press('.speak'); await guest.wait(200); await say(`${showTitle(t.title)} by ${t.artists[0]}`); await guest.see('.lock.soon');
  await guest.see('.waiting-card'); assert.deepEqual((await host.state()).scores, [0, 200]);

  // Now the other one has 13 seconds. The next clip starts by itself after that.
  await host.see('.rival.hurry #clock'); const seen = Number(await host.text('#clock')); assert.ok(seen >= 11 && seen <= 13, `${seen} seconds left`);
  const word = showTitle(t.title).slice(0, 4).toLowerCase(); await host.type('#g-title', word); await host.see('.ideas .pick'); await host.look('direct-suggestions');
  await host.press('.wipe'); assert.equal(await host.page.inputValue('#g-title'), ''); await host.type('#g-title', 'not this one'); await host.type('#g-artist', 'nobody at all'); await host.wait(7000);
  assert.equal(await host.page.inputValue('#g-title'), 'not this one', 'typing the artist keeps the title');
  await host.until(() => JSON.parse(sessionStorage.getItem('nd-session')).S.r.stage === 1); assert.deepEqual((await host.state()).scores, [0, 200]);
  await host.see('.record.playing'); await guest.see('.record.playing');

  // Both phones reload in the middle, and the game goes on.
  await guest.page.reload(); await guest.see('.duel'); assert.equal(await guest.text('.scorebar .p1 b'), '200');
  await host.page.reload(); await host.see('.duel'); await guest.see('.net'); await guest.gone('.net'); await host.gone('.net');
  for (let i = 0; i < 6 && !await host.has('.dial'); i++) {
    const { stage } = (await host.state()).r;
    if (!(await host.state()).r.heard) { await host.press('.record'); await host.see('.record.playing'); }
    if (await host.has('[data-act="pass"]')) await host.press('[data-act="pass"]');
    await host.until(n => { const { S } = JSON.parse(sessionStorage.getItem('nd-session')); return S.phase === 'year' || S.r.stage > n; }, stage);
  }
  await guest.see('.dial'); await host.look('direct-year'); await host.press('[data-act="year"]'); await guest.press('[data-act="year"]');
  await host.see('.reveal'); await guest.see('.reveal'); await host.see('.sleeve.playing'); await guest.wait(900); await guest.look('direct-reveal'); await host.look('direct-reveal-host');
  await guest.press('[data-act="next"]'); await host.see('.duel'); await host.see('.record.playing'); assert.equal((await host.state()).round, 1);     // by itself

  await host.press('[data-act="menu"]'); await host.press('.dialog [data-act="leave"]'); await guest.see('.problem:has-text("Ann closed the room")');
});

test('static host without a client ID: the folder to register is shown', { clientId: '' }, async world => {
  const phone = await Person.open(world, PHONE);
  await phone.page.goto(world.hosted); await phone.press('[data-mode="shared"]'); await phone.press('.card.hits');
  assert.match(await phone.text('.panel'), /config\.json/); assert.equal(await phone.text('.uri'), world.hosted); await phone.look('static-no-id');
});

test('a phone that lies sideways is asked to turn', { clientId: '' }, async world => {
  const phone = await Person.open(world, PHONE);
  await phone.page.goto(world.origin); await phone.press('[data-mode="shared"]'); await phone.press('.card.demo'); await phone.press('[data-act="start"]'); await phone.see('.table');
  assert.ok(!await phone.page.isVisible('.upright'));
  await phone.page.setViewportSize({ width: 800, height: 340 }); assert.ok(await phone.page.isVisible('.upright'));
  await phone.page.setViewportSize({ width: 360, height: 640 }); assert.ok(!await phone.page.isVisible('.upright'));
});

test('no client ID yet: Spotify cards explain what to do', { clientId: '' }, async world => {
  const phone = await Person.open(world, PHONE);
  await phone.page.goto(world.origin); await phone.press('[data-mode="shared"]'); await phone.press('.card.hits');
  assert.match(await phone.text('.panel'), /SPOTIFY_CLIENT_ID/); assert.equal(await phone.text('.uri'), `${world.origin}/`);
  assert.ok(await phone.page.locator('[data-act="start"]').isDisabled()); await phone.look('no-client-id');
  await phone.page.goto(world.origin.replace('127.0.0.1', 'localhost') + '/?room=ABCD');
  await phone.page.waitForURL(`${world.origin}/?room=ABCD`);
});

test('computer and a phone on the Wi-Fi address: Big hits, full game', async world => {
  const host = await Person.open(world, COMPUTER), guest = await Person.open(world, PHONE);
  await host.page.goto(world.origin); await host.look('computer-home'); await host.type('#name', 'Ann'); await host.press('[data-mode="duel"]');
  await host.press('.card.hits'); await host.look('computer-setup');
  assert.ok(!await host.has('[data-act="open"]'), 'needs a sign-in');
  await signIn(host, '[data-act="signin"]', 'cancel'); await host.see('.problem:has-text("cancelled")');
  await signIn(host, '[data-act="signin"]', 'ann'); await host.see('.setup');
  assert.equal(await host.page.inputValue('#name'), 'Ann');
  await host.press('[data-act="rounds"][data-n="5"]'); await host.press('[data-id="hard"]');
  const code = await openRoom(host), address = await host.text('.address b');
  assert.equal(address, world.wifi); assert.match(await host.text('.address'), /same Wi-Fi/); await host.look('computer-lobby');
  await host.press('.poster [data-act="copy"]'); await host.see('text=Link copied');

  await guest.page.goto(address);
  assert.equal(await guest.page.evaluate(() => isSecureContext), false, 'plain http, as at home');
  await joinWithCode(guest, code.toLowerCase(), 'Bo');
  assert.ok(!await guest.has('[data-act="signin"]') && !await guest.has('[data-id="own"]'), 'the friend needs no Spotify'); await guest.look('wifi-guest');
  await host.press('[data-act="start"]:not([disabled])'); await host.see('.duel');
  const { tracks } = await host.state();
  assert.equal(tracks.length, 5);
  for (const t of tracks) {
    const song = songOfUri(t.clip.uri);
    assert.ok(song?.hits && song.title === t.title && song.year === t.year, `${t.title} is a hit, in its studio version, with our year`);
  }
  await host.look('computer-game');
  // A real keyboard: Enter submits.
  await host.press('.record'); await host.see('.record.playing');
  await host.type('#g-title', typo(tracks[0].title)); await host.page.press('#g-title', 'Enter'); await host.see('.waiting-card');
  assert.equal((await host.state()).scores[0], 100);
  await guest.press('[data-act="pass"]'); await host.see('#g-artist'); await guest.see('#g-title');
  world.spotify.expire('ann');                                                // the token must renew by itself
  await duelRoundFrom(host, guest);
  await host.look('computer-reveal');
  for (let i = 1; i < 5; i++) { await host.press('[data-act="next"]'); await guest.see('.duel'); if (i === 1) await wholeClip(host); await duelRound(host, guest); }
  await guest.press('[data-act="next"]'); await host.see('.over'); await guest.see('.over'); await host.look('computer-over');
  assert.deepEqual(await scores(host), await scores(guest));
  const log = await heardClips(host);
  checkClips(log, tracks[1].clip.uri, 1);
  assert.ok((await host.page.evaluate(() => window.__sdk.taps)).slice(-3).every(Boolean), 'sound is unlocked inside the tap');
  assert.ok(!await guest.page.evaluate(() => 'Spotify' in window), 'no Spotify on the friend\'s phone');
});
// Finishes a song in which the host already has the title.
async function duelRoundFrom(host, guest) {
  await host.press('.record'); await host.see('.record.playing');
  const S = await host.state(), t = S.tracks[S.round];
  await host.type('#g-artist', typo(t.artists[0])); await host.press('[data-key="go"]'); await host.see('.waiting-card');
  await guest.type('#g-title', typo(showTitle(t.title))); await guest.type('#g-artist', typo(t.artists[0])); await guest.press('[data-key="go"]');
  await host.see('.dial'); await guest.see('.dial'); await guest.look('guest-year');
  await host.press('[data-act="year"]'); await guest.press('[data-act="year"]');
  await host.see('.reveal'); await guest.see('.reveal');
}

test('computer and a phone on the Wi-Fi address: Both of you, friend signs in on the computer', async world => {
  const host = await Person.open(world, COMPUTER), guest = await Person.open(world, PHONE);
  await host.page.goto(world.origin); await host.type('#name', 'Ann'); await host.press('[data-mode="duel"]'); await host.press('.card.both');
  await signIn(host, '[data-act="signin"]', 'ann'); await host.press('[data-act="rounds"][data-n="5"]'); await host.press('[data-id="hard"]');
  const code = await openRoom(host);
  await guest.page.goto(world.wifi); await joinWithCode(guest, code, 'Bo');
  assert.match(await guest.text('.sheet'), /on Ann's screen/); await guest.look('wifi-guest-both');
  assert.ok(await host.page.locator('[data-act="start"]').isDisabled()); await host.look('computer-both');

  await signIn(host, '[data-slot="second"]', 'stranger'); await host.see('.problem:has-text("added as a user")');
  await signIn(host, '[data-slot="second"]', 'ann'); await host.press('[data-act="start"]:not([disabled])');
  await host.see('.problem:has-text("same Spotify account")');
  await signIn(host, '[data-slot="second"]', 'bo'); await guest.see('.ok');
  assert.equal(await host.text('.code'), code, 'the room is still the same');
  assert.ok(world.spotify.logins.slice(1).every(l => l.dialog), 'Spotify is asked to offer another account');
  await host.press('[data-act="start"]:not([disabled])'); await host.see('.duel');
  const { tracks } = await host.state();
  assert.ok(tracks.every(t => t.from === 'both'), 'songs both play come first');
  for (let i = 0; i < 5; i++) {
    await duelRound(host, guest);
    assert.equal(await guest.text('.from'), 'You both like this');
    await host.press('[data-act="next"]'); if (i < 4) await guest.see('.duel');
  }
  await guest.see('.over'); assert.equal((await scores(guest))[0] > 0, true);
});

test('two phones, Both of you: the guest signs in on their own phone and plays sound there too', async world => {
  const host = await Person.open(world, PHONE), guest = await Person.open(world, TALL);
  await host.page.goto(world.origin); await host.type('#name', 'Ann'); await host.press('[data-mode="duel"]'); await host.press('.card.both');
  await signIn(host, '[data-act="signin"]', 'ann'); await host.press('[data-act="rounds"][data-n="15"]'); await host.press('[data-id="hard"]');
  const code = await openRoom(host);
  await guest.page.goto(`${world.origin}/?room=${code}`); await joinWithCode(guest, code, 'Bo'); await guest.look('guest-both');
  await signIn(guest, '[data-act="signin"][data-pool]', 'bo'); await guest.see('.ok'); await host.see('text=Bo\'s songs: added'); await host.look('host-both-ready');
  await guest.press('[data-id="own"]');
  await host.press('[data-act="start"]:not([disabled])'); await guest.see('.duel');
  const S = await host.state(), count = from => S.tracks.filter(t => t.from === from).length;
  assert.deepEqual([S.tracks.length, count('both')], [15, 10]); assert.ok(Math.abs(count(0) - count(1)) <= 1, 'the rest is shared fairly');
  await guest.press('.record'); await guest.see('.record.playing');
  assert.equal((await heardClips(guest))[0].start, S.tracks[0].clip.uri);
  const labels = { both: 'You both like this', 0: "From Ann's songs", 1: "From Bo's songs" };
  for (let i = 0; i < 15; i++) {
    const t = await duelRound(host, guest);
    assert.equal(await host.text('.from'), labels[t.from]);
    await host.press('[data-act="next"]'); if (i < 14) await guest.see('.duel');
  }
  await guest.see('.over'); await host.see('.over');
  assert.deepEqual(await scores(host), await scores(guest));
});

test('two phones without a server, Both of you: refused first, then top and liked songs from the other phone', async world => {
  const host = await Person.open(world, PHONE), guest = await Person.open(world, TALL);
  await host.page.goto(world.hosted); await host.type('#name', 'Ann'); await host.press('[data-mode="duel"]'); await host.press('.card.both');
  await signIn(host, '.bar [data-act="signin"]', 'ann'); await host.look('taste-setup'); await host.press('[data-act="rounds"][data-n="15"]');
  const code = await openRoom(host), link = `${world.hosted}?room=${code}`;
  await guest.page.goto(link); await guest.type('#name', 'Bo'); await guest.press('.sheet .btn.big'); await guest.see('.lobby.guest [data-pool]'); await guest.look('taste-guest');
  // Spotify does not know this account: both phones say what to do.
  await signIn(guest, '.sheet [data-act="signin"][data-pool]', 'stranger'); await guest.see('text=Spotify does not know you here yet'); await guest.look('taste-refused');
  await host.see('text=Spotify refused Bo\'s account'); await host.look('taste-host-refused');
  await signIn(guest, '.sheet [data-act="signin"][data-slot="other"]', 'bo'); await guest.see('.ok:has-text("top and liked")'); await host.see('text=Bo\'s songs: added'); await host.gone('text=Spotify refused');
  const pool = await host.page.evaluate(() => JSON.parse(sessionStorage.getItem('nd-session')).guestPool), has = list => list.filter(s => pool.some(t => songKey0(t) === s.title)).length, songKey0 = t => showTitle(t.title);
  assert.equal(has(ACCOUNTS.bo.top), ACCOUNTS.bo.top.length); assert.equal(has(ACCOUNTS.bo.liked), ACCOUNTS.bo.liked.length); assert.equal(pool.filter(t => t.top).length, ACCOUNTS.bo.top.length);
  await host.press('[data-act="start"]:not([disabled])'); await guest.see('.duel'); const S = await host.state(), from = k => S.tracks.filter(t => t.from === k).length;
  assert.equal(S.tracks.length, 15); assert.ok(from('both') >= 10, 'songs you both have come first');
  await host.press('.record'); await guest.see('.record.playing');
});

test('two phones, an account Spotify does not know: let in from the room, and the songs come by themselves', async world => {
  const host = await Person.open(world, PHONE), guest = await Person.open(world, TALL);
  await host.page.goto(world.hosted); await host.type('#name', 'Ann'); await host.press('[data-mode="duel"]'); await host.press('.card.both'); await signIn(host, '.bar [data-act="signin"]', 'ann');
  const code = await openRoom(host);
  await guest.page.goto(`${world.hosted}?room=${code}`); await guest.type('#name', 'Bo'); await guest.press('.sheet .btn.big'); await signIn(guest, '.sheet [data-act="signin"][data-pool]', 'stranger');
  await host.see('[data-act="askagain"]'); assert.ok(!await host.has('[data-slot="second"]'), 'signing in here would be refused too'); await host.page.evaluate(() => document.querySelector('[data-key="pools"]').scrollIntoView()); await host.look('let-in');
  assert.match(await host.page.getAttribute('[data-key="pools"] a', 'href'), /^https:\/\/developer\.spotify\.com\/dashboard\/[\w-]+\/users$/);
  await host.press('[data-act="askagain"]'); await host.see('[data-act="askagain"]');      // not on the list yet: refused again
  ACCOUNTS.stranger.member = true;
  try { await host.press('[data-act="askagain"]'); await host.see('text=Bo\'s songs: added'); await guest.see('.ok:has-text("top and liked")'); } finally { ACCOUNTS.stranger.member = false; }
  await host.press('[data-act="start"]:not([disabled])'); await guest.see('.duel');
});

test('one player passes: the other has five seconds, then it is the year', async world => {
  const phone = await Person.open(world, PHONE);
  await phone.page.goto(world.hosted); await phone.press('[data-mode="shared"]'); await signIn(phone, '.bar [data-act="signin"]', 'ann'); await phone.press('[data-act="rounds"][data-n="5"]'); await phone.press('[data-act="start"]'); await phone.see('.table');
  await phone.press('.record'); await phone.see('.half.live');
  await phone.press('[data-act="giveup"][data-p="0"]'); let from = Date.now(); await phone.see('.half.p1.live .hurry-left'); await phone.see('.half.p0 .hurry-left'); await phone.look('hurry');
  // The menu stops the clock, and a buzz too.
  await phone.press('[data-act="menu"]'); await phone.wait(5500); assert.equal((await phone.state()).phase, 'listen'); await phone.press('[data-act="closemenu"]');
  await phone.press('[data-act="buzz"][data-p="1"]'); await phone.see('.answer.p1'); await phone.wait(2500); await phone.press('.answer [data-act="pass"]'); from = Date.now();
  await phone.see('.half.p1.live .hurry-left'); await phone.see('.years .dial'); const took = Date.now() - from; assert.ok(took > 4000 && took < 6500, `the year came after ${took} ms`);
  await phone.gone('.flash'); await sharedYears(phone, [0, 0]); await phone.press('[data-act="next"]');
  // A pass and a wrong answer: at once. A pass that is taken back: no clock.
  await phone.press('.record'); await phone.see('.half.live'); await phone.press('[data-act="giveup"][data-p="1"]'); await phone.wait(300); await phone.press('[data-act="giveup"][data-p="1"]'); await phone.gone('.hurry-left'); await phone.wait(5300); assert.equal((await phone.state()).phase, 'listen');
  await phone.press('[data-act="giveup"][data-p="1"]'); await phone.press('[data-act="buzz"][data-p="0"]'); await phone.see('.answer.p0'); await phone.type('#g-title', 'Totally Wrong'); await phone.press('.lock'); await phone.see('.years .dial'); assert.equal((await phone.state()).r.stage, 0);
});

test('the last part keeps playing: after wrong answers, and from the start when the song is over', async world => {
  const phone = await Person.open(world, PHONE, { auto: true });
  await phone.page.goto(world.hosted); await phone.press('[data-mode="shared"]'); await signIn(phone, '.bar [data-act="signin"]', 'ann'); await phone.press('[data-id="hard"]'); await phone.press('[data-act="rounds"][data-n="5"]'); await phone.press('[data-act="start"]'); await phone.see('.table');
  await phone.press('.record'); for (let i = 0; i < 4; i++) { await phone.see('.half.live'); await phone.press('.more'); }
  await phone.see('.half.live'); await phone.see('.record.playing'); assert.equal(await phone.text('#left'), 'on');
  const { uri } = (await phone.state()).tracks[0].clip, starts = async () => (await heardClips(phone)).filter(e => e.start === uri).map(e => e.from / 1000);
  for (let i = 0; i < 2; i++) {
    const before = (await starts()).length; await phone.wait(600); await phone.press('[data-act="buzz"][data-p="0"]');
    for (const p of [0, 1]) { await phone.see(`.answer.p${p}`); await phone.gone('.flash'); await phone.type('#g-title', 'Totally Wrong'); await phone.press('.lock'); }
    await phone.see('.table .record.playing'); const S = await phone.state(); assert.deepEqual([S.phase, S.r.stage], ['listen', 4]);
    const all = await starts(); assert.ok(all.length > before && all.at(-1) >= all[before - 1], 'it goes on where it was'); assert.ok(all.at(-1) > 1);
  }
  // The whole song is over: the wait for its end is cut to two seconds.
  await phone.page.evaluate(() => { const real = window.setTimeout; window.setTimeout = (fn, ms, ...rest) => { if (ms < 20_000) return real(fn, ms, ...rest); window.setTimeout = real; return real(fn, 2000, ...rest); }; });
  await phone.press('.record'); await phone.see('.record.playing'); const before = (await starts()).length;
  await phone.page.evaluate(() => { window.__sdk.since -= 600_000; });
  await phone.gone('.record.playing'); await phone.wait(2000); assert.equal((await phone.state()).phase, 'listen'); await phone.see('.record.playing');
  assert.equal((await starts()).length, before + 1); assert.equal((await starts()).at(-1), 0, 'from the start again');
  await phone.see('.half.live'); await phone.press('[data-act="giveup"][data-p="0"]'); await phone.press('[data-act="giveup"][data-p="1"]'); await phone.see('.years .dial');
});

test('non-stop, skip and give up on one phone', async world => {
  const phone = await Person.open(world, PHONE, { auto: true });
  await phone.page.goto(world.hosted); await phone.press('[data-mode="shared"]'); await signIn(phone, '.bar [data-act="signin"]', 'ann');
  await phone.press('.game[data-id="nonstop"]'); assert.ok(!await phone.has('[data-act="ladder"]'), 'nothing to choose about parts'); await phone.look('nonstop-setup');
  await phone.press('[data-act="rounds"][data-n="5"]'); await phone.press('[data-act="start"]'); await phone.see('.table'); await phone.press('.record'); await phone.see('.half.live');
  let S = await phone.state(); assert.equal(await phone.text('#left'), 'on'); assert.ok(!await phone.has('.more')); await phone.look('nonstop');
  await phone.press('[data-act="buzz"][data-p="1"]'); await phone.see('.answer.p1'); await phone.look('give-up'); await phone.type('#g-title', 'Totally Wrong'); await phone.press('.lock');
  await phone.see('.table .record.playing'); await phone.gone('.flash');
  await phone.press('[data-act="buzz"][data-p="0"]'); await phone.see('.answer.p0'); await phone.type('#g-title', S.tracks[0].title); await phone.press('.lock'); await phone.see('.reveal'); await phone.gone('.flash');
  S = await phone.state(); assert.deepEqual([S.phase, S.scores], ['reveal', [100, 0]]); await phone.look('nonstop-reveal');
  // Skip: the next song sounds at once.
  await phone.press('[data-act="next"]'); await phone.see('.half.live'); await phone.press('[data-act="drop"][data-p="1"]'); await phone.see('.toast:has-text("Skipped")'); await phone.see('.half.live'); await phone.look('skipped');
  S = await phone.state(); assert.deepEqual([S.round, S.phase, S.scores], [2, 'listen', [100, 0]]); assert.equal((await heardClips(phone)).findLast(e => e.start).start, S.tracks[2].clip.uri);
  // Give up after a buzz: the other one answers, and after both it is over.
  await phone.press('[data-act="buzz"][data-p="0"]'); await phone.see('.answer.p0'); await phone.wait(500); await phone.press('.answer [data-act="giveup"]'); await phone.see('.answer.p1'); await phone.gone('.flash');
  await phone.press('.answer [data-act="pass"]'); await phone.see('.reveal'); assert.deepEqual((await phone.state()).scores, [100, 0]);
  // Another game: the skip is in the menu as well.
  await phone.press('[data-act="menu"]'); await phone.press('.swap[data-id="quick"]'); await phone.see('.table.quick'); await phone.press('.record'); await phone.see('.quick-opt'); const round = (await phone.game()).round;
  await phone.press('[data-act="menu"]'); await phone.press('.dialog [data-act="drop"]'); await phone.see('.toast:has-text("Skipped")'); await phone.see('.quick-opt'); assert.deepEqual([(await phone.game()).round, (await phone.game()).phase], [round + 1, 'pick']);
});

test('main page: both players connect Spotify there, and player 2 can be removed', async world => {
  const phone = await Person.open(world, PHONE);
  await phone.page.goto(world.hosted); await phone.see('.accounts'); await phone.look('home-accounts');
  await signIn(phone, '.accounts .p0 [data-act="signin"]', 'ann'); await phone.see('.accounts .p0 .tick');
  await signIn(phone, '.accounts .p1 [data-act="signin"]', 'bo'); await phone.see('.accounts .p1 .tick'); await phone.look('home-connected');
  await phone.page.reload(); await phone.see('.accounts .p1 .tick'); await phone.press('[data-mode="shared"]'); assert.ok(await phone.has('.card.both[aria-pressed="true"]')); assert.ok(await phone.has('[data-act="start"]:not([disabled])'), 'ready to start');
  await phone.press('[data-act="home"]'); await phone.press('.accounts .p1 [data-act="forget"]'); await phone.gone('.accounts .p1 .tick'); await phone.page.reload(); await phone.see('.accounts'); assert.ok(!await phone.has('.accounts .p1 .tick'));
});

test('non-stop on two phones: wrong answers, a give up, the microphone, a skip by the guest', async world => {
  const host = await Person.open(world, PHONE, { auto: true }), guest = await Person.open(world, PHONE, { auto: true });
  await host.page.goto(world.hosted); await host.type('#name', 'Ann'); await host.press('[data-mode="duel"]'); await signIn(host, '.bar [data-act="signin"]', 'ann'); await host.press('.game[data-id="nonstop"]'); await host.press('[data-act="rounds"][data-n="5"]'); await host.press('[data-act="open"]'); await host.see('h1.code');
  const link = await host.page.getAttribute('[data-act="copy"]', 'data-text'); await guest.page.goto(link); await guest.see('.who-slot'); await guest.look('join-spotify'); await guest.type('#name', 'Bo'); await guest.press('.sheet .btn.big');
  await host.press('[data-act="start"]:not([disabled])'); await guest.see('.duel'); await host.press('.record'); await guest.see('.record.playing'); let S = await host.state();
  await host.type('#g-title', 'Totally Wrong'); await host.press('.lock'); await host.gone('.flash'); assert.equal(await host.page.inputValue('#g-title'), '', 'empty for another try'); assert.ok(await host.has('.record.playing')); await host.look('nonstop-duel');
  await guest.type('#g-title', S.tracks[0].title); await guest.press('.lock'); await guest.see('.reveal'); await host.see('.reveal'); assert.deepEqual((await host.state()).scores, [0, 100]);
  await guest.press('[data-act="next"]'); await guest.see('.duel .record.playing'); await host.gone('.flash'); await host.press('[data-act="giveup"]'); await host.see('.waiting-card:has-text("You gave up")'); await guest.see('.rival:has-text("gave up")'); assert.ok(!await guest.has('#clock'), 'no hurry for the one who goes on alone'); await guest.look('nonstop-alone');
  await guest.press('[data-act="drop"]'); await host.see('.toast:has-text("Skipped")'); await guest.see('.duel .fields'); S = await host.state(); assert.deepEqual([S.round, S.phase, S.scores], [2, 'listen', [0, 100]]); await host.see('.record.playing');
});

test('switch game, one phone: from the menu, from the end screen, cancelled, and the names stay', async world => {
  const phone = await Person.open(world, PHONE);
  await phone.page.goto(world.hosted); await phone.press('[data-mode="shared"]'); await phone.type('#name0', 'Ann'); await phone.type('#name1', 'Bo'); await signIn(phone, '.bar [data-act="signin"]', 'ann');
  await phone.press('[data-act="rounds"][data-n="5"]'); await phone.press('[data-act="start"]'); await phone.see('.table');
  await phone.press('.record'); await phone.see('.record.playing');
  await phone.press('[data-act="menu"]'); assert.equal(await phone.page.locator('.dialog .swap').count(), GAMES.length); assert.ok(await phone.has('.swap[data-id="classic"][aria-pressed="true"]')); await phone.look('swap-menu');
  await phone.press('.swap[data-id="bomb"]'); await phone.see('.table.bomb'); assert.ok(!await phone.has('.dialog')); assert.deepEqual((await phone.game()).names, ['Ann', 'Bo']);
  assert.equal(await phone.page.evaluate(() => JSON.parse(sessionStorage.getItem('nd-session')).S ?? null), null);
  // A cancelled switch leaves the game as it was, and that is still the game after a reload.
  const was = await phone.game(); await phone.press('[data-act="menu"]'); assert.ok(await phone.has('.swap[data-id="bomb"][aria-pressed="true"]'));
  world.spotify.slow = 1500; await phone.press('.swap[data-id="timeline"]'); await phone.press('.busy [data-act="cancel"]'); await phone.see('.table.bomb'); await phone.wait(1800); world.spotify.slow = 0;
  assert.deepEqual((await phone.game()).tracks.map(t => t.title), was.tracks.map(t => t.title)); assert.equal(await phone.page.evaluate(() => JSON.parse(sessionStorage.getItem('nd-session')).draft.game), 'bomb');
  await phone.press('[data-act="menu"]'); await phone.press('.swap[data-id="random"]'); await phone.see('.table:not(.bomb)'); let S = await phone.state();
  assert.deepEqual([S.names, S.game, S.tracks.length], [['Ann', 'Bo'], 'random', 5]); assert.ok(S.tracks.some(t => t.clip.at > 0), 'starts somewhere in the song');
  for (let i = 0; i < 5; i++) { await sharedRound(phone, i % 2); await phone.press('[data-act="next"]'); }
  await phone.see('.over'); await phone.look('swap-over'); await phone.press('.over [data-act="games"]'); await phone.see('.swaps.all'); await phone.look('swap-end');
  await phone.press('[data-act="closemenu"]'); await phone.gone('.dialog'); await phone.press('.over [data-act="games"]'); await phone.press('.swap[data-id="team"]'); await phone.see('.table.team');
});

test('switch game, two phones: the host and the guest can both do it, and play again', async world => {
  const host = await Person.open(world, PHONE), guest = await Person.open(world, TALL);
  await host.page.goto(world.hosted); await host.type('#name', 'Ann'); await host.press('[data-mode="duel"]'); await signIn(host, '.bar [data-act="signin"]', 'ann'); await host.press('[data-act="rounds"][data-n="5"]'); await host.press('[data-id="hard"]');
  const code = await openRoom(host); await guest.page.goto(`${world.hosted}?room=${code}`); await guest.type('#name', 'Bo'); await guest.press('.sheet .btn.big'); await guest.see('.lobby.guest');
  await host.press('[data-act="start"]:not([disabled])'); await guest.see('.duel'); await host.see('.duel');
  const titles = async () => (await host.state()).tracks.map(t => t.title).join(), other = async old => { await host.page.waitForFunction(o => { const s = JSON.parse(sessionStorage.getItem('nd-session')).S; return s && s.tracks.map(t => t.title).join() !== o; }, old, { timeout: 15_000 }); return host.state(); };
  // The host switches in the middle of the first song, while it plays.
  let old = await titles(); await host.press('.record'); await guest.see('.record.playing');
  await host.press('[data-act="menu"]'); assert.deepEqual(await host.page.$$eval('.dialog .swap', els => els.map(e => e.dataset.id)), ['classic', 'random', 'nonstop']); await host.look('swap-duel-menu');
  await host.press('.swap[data-id="random"]'); let S = await other(old); assert.deepEqual([S.game, S.round, S.names], ['random', 0, ['Ann', 'Bo']]);
  await guest.see('.duel'); await guest.gone('.record.playing'); await duelRound(host, guest); assert.ok((await host.state()).scores.every(n => n > 0));
  // The guest switches back.
  old = await titles(); await guest.press('[data-act="menu"]'); assert.ok(await guest.has('.swap[data-id="random"][aria-pressed="true"]')); await guest.look('swap-duel-guest'); await guest.press('.swap[data-id="classic"]');
  S = await other(old); assert.deepEqual([S.game, S.round, S.scores], ['classic', 0, [0, 0]]); await guest.see('.duel'); assert.ok(!await guest.has('.dialog'));
  for (let i = 0; i < 5; i++) { await duelRound(host, guest); await host.press('[data-act="next"]'); if (i < 4) await guest.see('.duel'); }
  await guest.see('.over'); await guest.look('swap-duel-over'); old = await titles(); await guest.press('.over [data-act="swap"]'); S = await other(old); assert.equal(S.game, 'classic'); await guest.see('.duel'); await host.see('.duel');
});

test('one phone, by genre: only those songs', async world => {
  const phone = await Person.open(world, PHONE, { auto: true });
  await phone.page.goto(world.hosted); await phone.press('[data-mode="shared"]'); await signIn(phone, '.bar [data-act="signin"]', 'ann');
  await phone.press('.card.genre'); await phone.see('.genres'); for (const id of ['rock', 'pop']) await phone.press(`.genres [data-id="${id}"]`);
  await phone.see('.hint:has-text("Pick a genre first")'); for (const id of ['kpop', 'metal']) await phone.press(`.genres [data-id="${id}"]`); await phone.look('genres');
  await phone.press('[data-act="rounds"][data-n="10"]'); await phone.press('[data-act="start"]'); await phone.see('.table');
  let S = await phone.state(); const of = id => new Set(GENRES.find(g => g.id === id).songs.map(songKey));
  assert.equal(S.tracks.length, 10); assert.ok(S.tracks.every(t => of('kpop').has(songKey(t)) || of('metal').has(songKey(t)))); assert.ok(S.tracks.some(t => of('kpop').has(songKey(t))) && S.tracks.some(t => of('metal').has(songKey(t))));
});

test('one phone, anime: the show counts instead of the artist, in a look of its own', async world => {
  const phone = await Person.open(world, PHONE, { auto: true });
  await phone.page.goto(world.hosted); await phone.press('[data-mode="shared"]'); await signIn(phone, '.bar [data-act="signin"]', 'ann');
  await phone.press('.card.anime'); assert.equal(await phone.page.getAttribute('[data-act="animeset"][data-id="top"]', 'aria-pressed'), 'true'); await phone.press('[data-act="animeset"][data-id="all"]'); await phone.see('[data-act="animeset"][data-id="all"][aria-pressed="true"]'); await phone.press('[data-act="animeset"][data-id="top"]'); await phone.look('anime-setup'); await phone.press('[data-act="rounds"][data-n="5"]'); await phone.press('[data-act="start"]'); await phone.see('.table');
  assert.equal(await phone.page.evaluate(() => document.documentElement.dataset.look), 'anime');
  const S = await phone.state(), t = S.tracks[0]; assert.ok(S.tracks.every(x => x.anime && ANIME.find(s => s.anime[0] === x.anime[0]).best), 'top 250 to begin with');
  await phone.press('.record'); await phone.see('.half.live'); await phone.press('[data-act="buzz"][data-p="0"]'); await phone.see('.answer.p0');
  assert.equal(await phone.text('.answer .slot .field span'), 'Anime'); await phone.look('anime-answer');
  for (const c of norm(t.anime[0]).slice(0, 5)) await phone.press(c === ' ' ? '.key.space' : /\d/.test(c) ? '.key.wide' : `.key[data-char="${c}"]`);
  await phone.see('.pick'); await phone.look('anime-suggestions'); await phone.type('#g-artist', typo(t.anime[0])); await phone.type('#g-title', typo(t.title)); await phone.press('.lock');
  await phone.see('.years .dial'); assert.deepEqual((await phone.state()).scores, [200, 0]);
  await phone.gone('.flash'); for (const p of [0, 1]) await phone.press(`[data-act="year"][data-p="${p}"]`);
  await phone.see('.reveal'); assert.equal(await phone.text('.answer-text .show'), t.anime[0]); await phone.look('anime-reveal');
});

test('one phone, Through the years: decade range', async world => {
  const phone = await Person.open(world, PHONE);
  await phone.page.goto(world.origin); await phone.press('[data-mode="shared"]'); await phone.type('#name0', 'Ann'); await phone.type('#name1', 'Bo'); await phone.press('.card.years');
  await signIn(phone, '[data-act="signin"]', 'ann');
  await phone.press('[data-y="1970"]'); await phone.press('[data-y="1990"]');
  assert.equal(await phone.text('.range'), '1970s to 1990s'); await phone.look('decades');
  await phone.press('[data-act="rounds"][data-n="10"]'); await phone.press('[data-id="hard"]'); await phone.press('[data-act="start"]'); await phone.see('.table');
  const { tracks } = await phone.state(), decades = [1970, 1980, 1990].map(d => tracks.filter(t => t.year >= d && t.year < d + 10).length);
  assert.equal(tracks.length, 10); assert.equal(decades[0] + decades[1] + decades[2], 10, 'nothing outside the range');
  assert.ok(Math.min(...decades) >= 2, `spread over the decades: ${decades}`);   // 3, 3 and 4, unless Spotify lacks a song
  for (let i = 0; i < 10; i++) { await sharedRound(phone, i % 2); if (!i) { await phone.wait(1300); await phone.look('spotify-reveal'); } await phone.press('[data-act="next"]'); }
  await phone.see('.over'); assert.deepEqual(await scores(phone), [5 * 200 + 10 * 60, 5 * 200 + 10 * 20]);
  const again = tracks.map(t => t.title);
  await phone.press('[data-act="start"]'); await phone.see('.table');
  assert.ok((await phone.state()).tracks.every(t => !again.includes(t.title)), 'Play again brings new songs');
});

test('one phone, My music: liked, top, playlist, pasted link, and the Spotify app as the speaker', async world => {
  const phone = await Person.open(world, PHONE), full = async rounds => {
    for (let i = 0; i < rounds; i++) {
      // Spotify's year is ten years late; the lookup must have repaired it before the reveal.
      const { round, tracks } = await phone.state(), song = songOfUri(tracks[round].clip.uri);
      await phone.until(([n, y]) => JSON.parse(sessionStorage.getItem('nd-session')).S.tracks[n].year === y, [round, song.year]);
      await sharedRound(phone, i % 2);
      assert.equal(await phone.text('.year-big'), String(song.year)); assert.equal(await phone.text('.answer-text h1'), song.title);
      await phone.press('[data-act="next"]');
    }
    await phone.see('.over');
  };
  const from = async (list, note) => assert.ok((await phone.state()).tracks.every(t => list.includes(songOfUri(t.clip.uri))), note);
  await phone.page.goto(world.origin); await phone.press('[data-mode="shared"]'); await phone.press('.card.mine');
  await signIn(phone, '[data-act="signin"]', 'ann');
  await phone.see('.line:has-text("Road <trip>")'); assert.ok(!(await phone.text('.panel')).includes('null')); await phone.look('my-music');
  await phone.press('[data-act="rounds"][data-n="5"]'); await phone.press('[data-id="hard"]');
  await phone.press('[data-type="liked"]'); await phone.press('[data-act="start"]'); await phone.see('.table'); await from(ACCOUNTS.ann.liked, 'liked songs');
  await full(5);

  await phone.press('[data-act="tosetup"]'); await phone.press('[data-type="top"]'); await phone.press('[data-act="start"]'); await phone.see('.table'); await from(ACCOUNTS.ann.top, 'top songs');
  await phone.press('[data-act="menu"]'); await phone.press('[data-act="devices"]'); await phone.press('.line:has-text("Ann\'s phone")'); await phone.look('sound-menu'); await phone.press('[data-act="closemenu"]');
  await wholeClip(phone);
  checkClips(world.spotify.app.log, (await phone.state()).tracks[0].clip.uri, 1);
  await full(5);

  await phone.press('[data-act="tosetup"]'); await phone.press('[data-type="playlist"]:has-text("Road")'); await phone.press('[data-act="start"]'); await phone.see('.table');
  await from(PLAYLISTS.AAAAAAAAAAAAAAAAAAAAAA, 'playlist');
  await phone.press('[data-act="menu"]'); await phone.press('.dialog [data-act="leave"]');
  await phone.press('[data-mode="shared"]'); await phone.type('#paste', 'not a link'); await phone.see('.bad');
  await phone.type('#paste', 'https://open.spotify.com/playlist/BBBBBBBBBBBBBBBBBBBBBB?si=1'); await phone.press('[data-act="start"]'); await phone.see('.table');
  await from(PLAYLISTS.BBBBBBBBBBBBBBBBBBBBBB, 'pasted playlist');
});

test('one phone, Both of you: second sign-in', async world => {
  const phone = await Person.open(world, PHONE);
  await phone.page.goto(world.origin); await phone.press('[data-mode="shared"]'); await phone.type('#name0', 'Ann'); await phone.type('#name1', 'Bo'); await phone.press('.card.both');
  await phone.look('both-none');
  await signIn(phone, '.who-slot.p1 [data-act="signin"]', 'bo');             // in either order
  assert.equal(await phone.text('.bar .btn.big'), 'Sign in as Ann');
  await signIn(phone, '.who-slot.p0 [data-act="signin"]', 'bo');             // Spotify still had Bo's account open
  await phone.press('[data-act="start"]'); await phone.see('.problem:has-text("same Spotify account")'); await phone.look('both-same');
  await signIn(phone, '.who-slot.p0 [data-act="signin"]:has-text("Change")', 'ann'); await phone.look('both-added');
  assert.ok(world.spotify.logins.every(l => l.dialog), 'Spotify always asks who is signing in');
  assert.equal(await phone.page.locator('.who-slot .tick').count(), 2);
  assert.ok(!JSON.stringify(await phone.page.evaluate(() => ({ ...localStorage, ...sessionStorage }))).includes('access-bo'), 'the second sign-in is not kept');
  await phone.press('[data-act="rounds"][data-n="15"]'); await phone.press('[data-id="hard"]'); await phone.press('[data-act="start"]'); await phone.see('.table');
  const { tracks } = await phone.state(), count = from => tracks.filter(t => t.from === from).length;
  assert.equal(count('both'), 10); assert.ok(Math.abs(count(0) - count(1)) <= 1);
  const labels = { both: 'You both like this', 0: "From Ann's songs", 1: "From Bo's songs" };
  for (let i = 0; i < 15; i++) {
    const t = await sharedRound(phone, i % 2);
    assert.equal(await phone.text('.from'), labels[t.from]); assert.ok(artistOk(await phone.text('.answer-text p'), [t.artists.join(', ')]));
    await phone.press('[data-act="next"]');
  }
  await phone.see('.over'); assert.equal(await phone.page.locator('.log li').count(), 15);
});

test('one phone, Both of you: one player has no top songs yet', async world => {
  const phone = await Person.open(world, PHONE);
  await phone.page.goto(world.hosted); await phone.press('[data-mode="shared"]'); await phone.type('#name0', 'Ann'); await phone.type('#name1', 'Bo'); await phone.press('.card.both');
  await signIn(phone, '.bar [data-act="signin"]', 'newbie'); await signIn(phone, '.bar [data-act="signin"]', 'bo');
  await phone.press('[data-act="start"]'); await phone.see('.table'); await phone.see('.toast:has-text("all from Bo")');
  assert.ok((await phone.state()).tracks.every(t => t.from === 1));
});

/* ---------- running them ---------- */

/* ---------- the other games ---------- */

// Opens a phone, picks a game and starts it with demo tunes, or with Big hits when the world has a client ID.
async function startMode(world, id, { device = PHONE, names = ['Ann', 'Bo'], options = {} } = {}) {
  const phone = await Person.open(world, device);
  await phone.page.goto(world.origin); await phone.see('.modes');
  await phone.type('#name', names[0]); await phone.press('[data-act="new"][data-mode="shared"]');
  await phone.type('#name1', names[1]);
  await phone.press(`.game[data-id="${id}"]`); await phone.see(`.game[data-id="${id}"][aria-pressed="true"]`);
  for (const [key, value] of Object.entries(options)) await phone.press(`[data-act="opt"][data-opt="${key}"][data-value="${value}"]`);
  if (await phone.has('[data-act="signin"]')) await signIn(phone, '[data-act="signin"]', 'ann'); else if (!await phone.has('.card.hits')) await phone.press('.card.demo');
  await phone.press('[data-act="start"]'); await phone.gone('.busy'); await phone.gone('.setup');
  return phone;
}
const stubGame = async (phone, id) => (await phone.page.locator(`main.table.${id} .${id}-know, main.table.${id} .record`).count()) > 0;

test('games: the picker, a game with its own choice, reload, play again, and back to Classic', { clientId: '' }, async world => {
  const phone = await Person.open(world, PHONE);
  await phone.page.goto(world.origin); await phone.see('.modes');
  await phone.type('#name', 'Ann'); await phone.press('[data-act="new"][data-mode="shared"]');
  assert.deepEqual(await phone.page.$$eval('.game b', els => els.map(e => e.textContent)), ['Classic', 'Random spot', 'Non-stop', 'Bomb', 'Bluff', 'Blurry cover', 'Together', 'Timeline', 'Bid', 'Quick pick', 'Older or newer']);
  assert.equal(await phone.page.getAttribute('.game[data-id="classic"]', 'aria-pressed'), 'true', 'Classic is the first choice');
  assert.ok(await phone.has('[data-key="rounds"]') && await phone.has('[data-key="level"]'), 'Classic has its own two choices');
  await phone.look('game picker');
  await phone.press('.game[data-id="quick"]'); await phone.see('.game[data-id="quick"][aria-pressed="true"]');
  await phone.gone('[data-key="rounds"]'); assert.ok(!await phone.has('[data-key="level"]'), 'no clip lengths for a game that has none');
  if (await phone.has('[data-act="opt"]')) await phone.look('game choices');
  // The rules of the picked game stand under the picker, where the game is chosen. Classic's are on the home page.
  assert.match(await phone.text('.setup .rules'), /third song in a row you pull double/);
  // The choice is remembered on this phone, also after the page is closed.
  await phone.page.reload(); await phone.see('.game[data-id="quick"][aria-pressed="true"]');
  assert.equal(await phone.page.evaluate(() => JSON.parse(localStorage.getItem('nd-game'))), 'quick');
  await phone.press('.card.demo'); await phone.press('[data-act="start"]'); await phone.gone('.setup'); await phone.see('main:not(.wait)');
  const S = await phone.game();
  assert.ok(Array.isArray(S.tracks) && S.tracks.length >= 2 && Number.isInteger(S.round) && typeof S.phase === 'string', 'the saved game has tracks, round and phase');
  assert.equal(await phone.state(), null, 'no Classic game beside it');
  // A reload brings the same game back, with the same songs.
  await phone.page.reload(); await phone.see('main:not(.wait):not(.home):not(.setup)');
  assert.deepEqual((await phone.game()).tracks.map(t => t.title), S.tracks.map(t => t.title));
  // The menu leaves it, and Classic still plays.
  if (await phone.has('[data-act="menu"]')) {
    await phone.press('[data-act="menu"]'); await phone.see('.dialog'); await phone.look('game menu');
    assert.equal(await phone.text('#menu-title'), 'Quick pick');
    // The rules can be read in the middle of a game, without leaving it.
    assert.ok(!await phone.page.locator('.dialog .rules p').isVisible(), 'folded away at first');
    await phone.press('.dialog .rules summary'); await phone.until(() => document.querySelector('.dialog .rules p')?.offsetHeight > 0);
    assert.match(await phone.text('.dialog .rules p'), /wrong tap locks you out/); await phone.look('game menu with the rules');
    await phone.press('[data-act="leave"]'); await phone.see('.home');
    assert.equal(await phone.page.evaluate(() => sessionStorage.getItem('nd-session')), null);
    await phone.press('[data-act="new"][data-mode="shared"]');
  } else { await phone.page.evaluate(() => sessionStorage.clear()); await phone.page.reload(); await phone.press('[data-act="new"][data-mode="shared"]'); }
  await phone.press('.game[data-id="classic"]'); await phone.see('[data-key="rounds"]');
  await phone.type('#name1', 'Bo'); await phone.press('.card.demo'); await phone.press('[data-act="rounds"][data-n="5"]'); await phone.press('[data-act="start"]');
  await phone.see('.table'); await sharedRound(phone, 0); await next(phone);
  assert.equal((await phone.state()).round, 1);
});

test('games: a game whose file is missing says so and leaves Classic alone', { clientId: '' }, async world => {
  const phone = await Person.open(world, PHONE);
  await phone.context.route(/modes\/older\.js/, route => route.fulfill({ status: 404, body: 'gone' }));
  await phone.page.goto(world.origin); await phone.see('.modes');
  await phone.press('[data-act="new"][data-mode="shared"]'); await phone.press('.game[data-id="older"]');
  await phone.see('.problem'); assert.match(await phone.text('.problem'), /Older or newer could not be loaded/);
  await phone.press('.card.demo'); await phone.press('[data-act="start"]'); await phone.see('.problem');
  assert.ok(await phone.has('.setup'), 'still on the setup screen');
  // The same after a reload in the middle of that game.
  await phone.page.evaluate(() => { const s = JSON.parse(sessionStorage.getItem('nd-session')); s.screen = 'play'; s.G = { id: 'older', names: ['A', 'B'], S: { tracks: [], round: 0, phase: 'x' }, local: {}, reserve: [] }; sessionStorage.setItem('nd-session', JSON.stringify(s)); });
  await phone.page.reload(); await phone.see('.setup .problem');
  await phone.press('.game[data-id="classic"]'); await phone.gone('.problem');
  await phone.press('.card.demo'); await phone.press('[data-act="rounds"][data-n="5"]'); await phone.press('[data-act="start"]');
  await phone.see('.table'); await sharedRound(phone, 1);
});

test('games: Spotify songs are topped up, never repeat, and get their first release year', async world => {
  const sameStart = (later, first) => assert.deepEqual(later.tracks.slice(0, first.tracks.length).map(t => t.clip.uri), first.tracks.map(t => t.clip.uri), 'the songs that were there keep their places');
  const noRepeats = S => { const keys = S.tracks.map(t => `${norm(t.title)}|${norm(t.artists[0])}`); assert.equal(new Set(keys).size, keys.length, 'no song comes twice'); };
  // Jumps ahead in the saved game: after the reload few songs are left, so more are fetched without a tap.
  const jump = async phone => {
    const before = await phone.game();
    await phone.page.evaluate(() => { const s = JSON.parse(sessionStorage.getItem('nd-session')); s.G.S.round = s.G.S.tracks.length - 1; sessionStorage.setItem('nd-session', JSON.stringify(s)); });
    await phone.page.reload();
    await phone.until(n => JSON.parse(sessionStorage.getItem('nd-session')).G?.S.tracks.length > n, before.tracks.length);
    const after = await phone.game();
    sameStart(after, before); noRepeats(after);
    return after;
  };
  // Big hits are searched for one by one, so more are searched for later.
  const phone = await startMode(world, 'timeline');
  await phone.see('main:not(.wait)');
  const hits = await phone.game(), searches = world.spotify.searches.length;
  assert.ok(hits.tracks.length >= 2 && hits.tracks.every(t => t.clip.kind === 'spotify' && t.fixedYear));
  const more = await jump(phone);
  assert.ok(world.spotify.searches.length > searches, 'the new songs were searched for');
  assert.ok(more.tracks.every(t => SONGS.some(s => s.hits && s.title === t.title)));
  // Liked songs are read once. Spotify dates them by a reissue, so every year is looked up.
  await phone.page.evaluate(() => sessionStorage.clear()); await phone.page.reload(); await phone.see('.modes');
  await phone.press('[data-act="new"][data-mode="shared"]'); await phone.see('.game[data-id="timeline"][aria-pressed="true"]');
  await phone.press('.card.mine'); await phone.press('[data-act="mine"][data-type="liked"]');
  await phone.press('[data-act="start"]'); await phone.gone('.setup'); await phone.see('main:not(.wait)');
  const liked = await phone.game();
  assert.ok(liked.tracks.every(t => !t.fixedYear));
  const all = await jump(phone);
  assert.ok(all.tracks.length > liked.tracks.length);
  await phone.page.waitForFunction(() => JSON.parse(sessionStorage.getItem('nd-session')).G.S.tracks.every(t => t.yearChecked), null, { timeout: 45_000 });
  for (const t of (await phone.game()).tracks) assert.equal(t.year, SONGS.find(s => t.title.startsWith(s.title) && s.artists[0] === t.artists[0]).year, `${t.title} has its first release year`);
});

/* ---------- every other game once on a static host in a subfolder, with Spotify songs ---------- */

// Opens the game as GitHub Pages serves it, signs in, picks a game and starts it with Big hits.
async function startHosted(world, id, options = {}) {
  const phone = await Person.open(world, PHONE), folder = world.hosted;
  phone.fetched = []; phone.refused = [];
  phone.page.on('response', res => { if (world.isLocal(new URL(res.url()))) { phone.fetched.push(res.url()); if (res.status() >= 400) phone.refused.push(`${res.status()} ${res.url()}`); } });
  await phone.page.goto(folder); await phone.see('.home'); await phone.press('[data-mode="shared"]');
  await phone.type('#name0', 'Ann'); await phone.type('#name1', 'Bo');
  await phone.press(`.game[data-id="${id}"]`); await phone.see(`.game[data-id="${id}"][aria-pressed="true"]`);
  for (const [key, value] of Object.entries(options)) await phone.press(`[data-act="opt"][data-opt="${key}"][data-value="${value}"]`);
  await signIn(phone, '.bar [data-act="signin"]', 'ann');
  await phone.see(`.game[data-id="${id}"][aria-pressed="true"]`);                    // the choice came back from Spotify's page
  for (const [key, value] of Object.entries(options)) await phone.see(`[data-act="opt"][data-opt="${key}"][data-value="${value}"][aria-pressed="true"]`);
  await phone.look(`hosted ${id} setup`);
  await phone.press('[data-act="start"]'); await phone.gone('.busy'); await phone.gone('.setup'); await phone.see('main:not(.wait)');
  const S = await phone.game();
  assert.ok(S.tracks.every(t => t.clip.kind === 'spotify' && t.fixedYear), 'Big hits from Spotify, with fixed years');
  return phone;
}
// The game's files came from the subfolder, and nothing was refused.
function fromFolder(world, phone, id) {
  for (const file of [`modes/${id}.js`, `modes/${id}.css`, 'modes/index.js', 'html.js']) assert.ok(phone.fetched.some(url => url.split('?')[0] === world.hosted + file), `${file} came from the subfolder`);
  assert.ok(phone.fetched.every(url => url.startsWith(world.hosted)), 'nothing was fetched from outside the folder');
  assert.deepEqual(phone.refused, []);
}
// Everything a player or a screen reader can get from the page: its texts and the values of its attributes. Drawings have no words.
const pageWords = phone => phone.page.evaluate(() => {
  const out = [document.title], walk = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    if (n.nodeType === 3) { if (!n.parentElement.closest('script, style')) out.push(n.data); continue; }
    for (const a of n.attributes) if (!(n instanceof SVGElement) || /^(aria-|data-|class$|href$|id$)/.test(a.name)) out.push(a.value);
  }
  return out.join('\n');
});
// Before the reveal the page must not name the song on the table: no title, artist, year or cover.
// `shown` lists what the game shows on purpose (Quick pick's four titles), `years` the years that lie open as cards.
async function secret(phone, { titles = true, years = [], strip = [] } = {}) {
  const S = await phone.game(), t = S.tracks[S.round];
  let page = await pageWords(phone);
  for (const text of strip) page = page.replaceAll(text, ' ');
  const whole = word => new RegExp(`(?<![\\p{L}\\p{N}])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'u');
  const at = word => { const i = page.search(whole(word)); return i < 0 ? '' : page.slice(Math.max(0, i - 40), i + 40).replace(/\s+/g, ' '); };
  if (titles) for (const word of [showTitle(t.title), t.title, ...t.artists]) assert.equal(at(word), '', `"${word}" is in the page before the reveal`);
  const open = [...years, ...S.tracks.slice(0, S.round).map(x => x.year)];          // an earlier song of the same year may still be on screen
  if (!open.includes(t.year)) assert.equal(at(String(t.year)), '', `the year ${t.year} is in the page before the reveal`);
  assert.ok(!page.includes('i.scdn.co') && !(t.cover && page.includes(t.cover)) && !await phone.has('main img'), 'no cover before the reveal');
  return S;
}
// No word on a button is cut off.
async function unclipped(phone, selector) {
  const cut = await phone.page.$$eval(selector, els => els.filter(el => el.offsetWidth && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)).map(el => el.textContent.trim()));
  assert.deepEqual(cut, [], 'text that is cut off');
}
// Makes the song on the table one that Spotify accepts but never plays.
async function silence(world, phone, ahead = 0) {
  const S = await phone.game(), t = S.tracks[S.round + ahead];
  world.spotify.broken.add(t.clip.uri);
  return t;
}
const trouble = async (phone, name) => { await phone.page.waitForSelector('.trouble', { timeout: 14_000 }); await phone.look(name); };
const played = async (phone, t) => assert.ok((await heardClips(phone)).some(e => e.start === t.clip.uri), `${t.title} was played`);
const calm = async phone => { await phone.gone('.flash'); await phone.gone('#app.settling'); };
const endScreen = async (phone, win, scores, songs) => {
  await phone.see(`.over.p${win}`); await phone.wait(400); await phone.look('hosted end screen');
  assert.deepEqual(await phone.page.$$eval('.final b', els => els.map(e => Number(e.textContent))), scores);
  assert.equal(await phone.page.locator('.log li').count(), songs);
  assert.match(await phone.text('.log'), /skipped/);
  assert.ok(await phone.has('[data-act="start"]') && await phone.has('[data-act="tosetup"]') && await phone.has('[data-act="leave"]'), 'Play again, Change game and Home');
};

test('hosted game timeline: a full game with Spotify songs, a reload, a song that will not play and double taps', async world => {
  const phone = await startHosted(world, 'timeline', { goal: 5 });
  const years = (S, p) => S.rows[p].map(i => S.tracks[i].year), cards = S => S.rows.flat().map(i => S.tracks[i].year);
  const fits = (S, p, g) => { const y = S.tracks[S.round].year, row = years(S, p); return (g === 0 || row[g - 1] <= y) && (g === row.length || y <= row[g]); };
  const gapFor = (S, p, right) => Array.from({ length: S.rows[p].length + 1 }, (_, g) => g).find(g => fits(S, p, g) === right) ?? -1;
  const facing = (phone, p) => phone.see(`.timeline-table.p${p} .timeline-seat${p ? '.far' : ':not(.far)'}`);
  const listen = phone => phone.see('.timeline-gap:not([disabled])');
  const hidden = async phone => secret(phone, { years: cards(await phone.game()) });
  const choose = async (phone, gap) => { await phone.press(`.timeline-gap[data-gap="${gap}"]`); await phone.see(`.timeline-gap.timeline-on[data-gap="${gap}"]`); };
  const reveal = async phone => { await phone.see('.timeline-reveal'); await calm(phone); };
  // The player whose turn it is puts the song in a right gap. A double tap locks it once.
  const place = async (phone, p) => { const S = await phone.game(); await choose(phone, gapFor(S, p, true)); await hidden(phone); await phone.twice('.timeline-lock'); await phone.see(`.flash.hit.p${p}`); await reveal(phone); };
  // Bo gets it wrong (or passes, when every gap would be right), and Ann steals it.
  const stolen = async phone => {
    const S = await phone.game(), wrong = gapFor(S, 1, false);
    if (wrong < 0) await phone.press('[data-m="pass"]'); else { await choose(phone, wrong); await phone.press('.timeline-lock'); }
    await facing(phone, 0); await calm(phone); assert.equal((await phone.game()).phase, 'steal'); await hidden(phone);
    return S;
  };
  await facing(phone, 0); await phone.look('hosted timeline first turn');
  let S = await hidden(phone);
  assert.deepEqual([S.rows, S.round, S.goal], [[[0], [1]], 2, 5]);

  // Song 1, Ann: she hears it, taps a gap twice and locks it with a double tap.
  await phone.press('.record'); await listen(phone); await phone.see('.record.playing'); await played(phone, S.tracks[2]); await hidden(phone);
  // Hearing it again fails: the box says so without covering her row or her buttons, and offers no free skip any more.
  world.spotify.broken.add(S.tracks[2].clip.uri); await phone.page.evaluate(() => { window.__sdk.dead = true; });
  await phone.wait(800); await phone.press('.record'); await phone.see('.record:not(.playing)'); await phone.press('.record');
  await trouble(phone, 'hosted timeline trouble after hearing'); await hidden(phone);
  assert.ok(!await phone.has('.trouble [data-m="skip"]'), 'a song that was heard is passed, not skipped');
  const free = await phone.page.evaluate(() => [...document.querySelectorAll('.timeline-gap, .timeline-foot .btn')].every(el => { const r = el.getBoundingClientRect(); return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); }));
  assert.ok(free, 'the gaps, Pass and Lock it in can be tapped beside the box');
  world.spotify.broken.delete(S.tracks[2].clip.uri); await phone.page.evaluate(() => { window.__sdk.dead = false; });
  await phone.press('.trouble [data-m="retry"]'); await phone.see('.record.playing'); await phone.gone('.trouble');
  await phone.twice(`.timeline-gap[data-gap="${gapFor(S, 0, true)}"]`); await phone.see('.timeline-gap.timeline-on');
  await place(phone, 0); S = await phone.game();
  assert.deepEqual([S.owner, S.rows[0].length, S.phase], [0, 2, 'reveal']);
  assert.equal(await phone.text('.answer-text h1'), showTitle(S.tracks[2].title)); await phone.look('hosted timeline reveal');

  // A double tap on Next starts one song, Bo's. A reload in the middle of it: silence, the same turn, and the record plays it again.
  await phone.twice('[data-m="next"]'); await facing(phone, 1); await listen(phone); S = await phone.game();
  assert.deepEqual([S.round, S.turn, S.phase], [3, 1, 'listen']);
  await phone.page.reload(); await facing(phone, 1); await phone.wait(600);
  assert.ok(!await phone.has('.record.playing'), 'silent after a reload'); await hidden(phone);
  await phone.press('.record'); await phone.see('.record.playing'); await played(phone, S.tracks[3]);
  await stolen(phone);
  await phone.page.reload(); await facing(phone, 0); S = await phone.game(); assert.equal(S.phase, 'steal'); await hidden(phone);
  await choose(phone, gapFor(S, 0, true)); await phone.twice('.timeline-lock'); await phone.see('.flash.hit.p0'); await reveal(phone);
  S = await phone.game(); assert.deepEqual([S.owner, S.rows.map(r => r.length)], [0, [3, 1]]);

  // The next song will not play: Skip song costs nobody a turn.
  const bad = await silence(world, phone, 1);
  await phone.press('[data-m="next"]'); await facing(phone, 0); await trouble(phone, 'hosted timeline trouble'); await hidden(phone);
  await phone.press('.trouble [data-m="skip"]'); await phone.see('.timeline-reveal');
  assert.match(await phone.text('.timeline-verdict'), /Skipped/); assert.equal(await phone.text('.answer-text h1'), showTitle(bad.title));
  await phone.press('[data-m="next"]'); await facing(phone, 0); await listen(phone); S = await phone.game();
  assert.deepEqual([S.round, S.turn, S.turns], [5, 0, [1, 1]]);

  // Ann places one more, steals Bo's next one, and her row of five is full after the same number of turns.
  await hidden(phone); await place(phone, 0);
  await phone.press('[data-m="next"]'); await facing(phone, 1); await listen(phone); await hidden(phone);
  S = await stolen(phone); S = await phone.game();
  await choose(phone, gapFor(S, 0, true)); await phone.press('.timeline-lock'); await reveal(phone);
  assert.equal(await phone.text('[data-m="next"]'), 'See who won');
  await phone.twice('[data-m="next"]');
  await endScreen(phone, 0, [5, 1], 7);
  fromFolder(world, phone, 'timeline');
});

test('hosted game bid: a full game with Spotify songs, a reload, a song that will not play and double taps', async world => {
  const phone = await startHosted(world, 'bid', { goal: 10 });
  const whole = secs => `.bid-rung[data-secs="${secs}"]`, rung = secs => `${whole(secs)} .bid-end:not(:disabled)`;   // the end of the player whose turn it is
  const hidden = async phone => { const S = await phone.game(); return secret(phone, { strip: S.decade === null ? [] : [`${S.decade}s`] }); };   // the decade is the clue
  const bid = async (phone, secs, tap = 'press') => { await calm(phone); await phone[tap](rung(secs)); await phone.see(`${whole(secs)}.is-bid`); };
  await phone.see('.table.bid .bid-clue b'); await phone.look('hosted bid open');
  let S = await hidden(phone);
  const first = S.turn, second = 1 - first, t0 = S.tracks[0];
  assert.equal(await phone.text('.bid-clue b'), `${Math.floor(t0.year / 10) * 10}s`); assert.match(await phone.text('.bid-clue'), /Big hits/);

  // Song 1: a double tap on a rung is one bid. The other player goes down to 1 second and has to prove it.
  await bid(phone, 3, 'twice'); S = await phone.game(); assert.deepEqual([S.bid, S.bidder, S.turn], [3, first, second]);
  await bid(phone, 1); S = await hidden(phone); assert.deepEqual([S.bid, S.bidder, S.turn], [1, second, first]);
  await calm(phone); await phone.twice(`.half.p${first} .bid-prove`); await phone.see('.bid-listen'); await hidden(phone);
  await phone.see('#g-any'); await hidden(phone); await phone.look('hosted bid typing');
  checkClips(await heardClips(phone), t0.clip.uri, 1);
  await phone.type('#g-any', typo(showTitle(t0.title))); await phone.press('.lock'); await phone.see('.bid-reveal'); await calm(phone);
  S = await phone.game();
  assert.deepEqual([S.last.kind, S.last.to, S.scores[second]], ['hit', second, 6]);
  assert.equal(await phone.text('.answer-text h1'), showTitle(t0.title)); await phone.look('hosted bid reveal');

  // Song 2 will not play: Skip song, and nobody scores.
  const bad = await silence(world, phone, 1);
  await phone.twice('[data-m="next"]'); await phone.see('.table.bid .bid-clue b'); S = await hidden(phone);
  assert.deepEqual([S.round, S.turn, S.bid], [1, second, null]);
  await bid(phone, 10); await calm(phone); await phone.press(`.half.p${first} .bid-prove`); await phone.see('.bid-listen');
  await trouble(phone, 'hosted bid trouble'); await hidden(phone);
  await phone.press('.trouble [data-m="skip"]'); await phone.see('.bid-reveal');
  assert.match(await phone.text('.bid-line'), /Skipped/); assert.equal(await phone.text('.answer-text h1'), showTitle(bad.title));
  assert.deepEqual((await phone.game()).scores[second], 6);

  // Song 3: a reload after the bid and one while typing. A wrong answer gives the points to the other player, who wins.
  await phone.press('[data-m="next"]'); await phone.see('.table.bid .bid-clue b'); S = await hidden(phone);
  assert.deepEqual([S.round, S.turn], [2, first]);
  await bid(phone, 2);
  await phone.page.reload(); await phone.see(`${whole(2)}.is-bid.p${first}`); S = await hidden(phone); assert.deepEqual([S.bid, S.bidder, S.turn], [2, first, second]);
  await phone.wait(800); await phone.press(`.half.p${second} .bid-prove`); await phone.see('#g-any'); await hidden(phone);
  checkClips(await heardClips(phone), S.tracks[2].clip.uri, 2);
  await phone.page.reload(); await phone.see('#g-any'); await hidden(phone);
  await phone.type('#g-any', 'no idea at all'); await phone.press('.lock'); await phone.see('.bid-reveal'); await calm(phone);
  S = await phone.game(); assert.deepEqual([S.last.kind, S.last.to, S.scores[second], S.scores[first]], ['miss', second, 11, 0]);
  assert.equal(await phone.text('[data-m="next"]'), 'See who won');
  await phone.twice('[data-m="next"]');
  await endScreen(phone, second, second ? [0, 11] : [11, 0], 3);
  fromFolder(world, phone, 'bid');
});

test('hosted game quick: a full game with Spotify songs, a reload, a song that will not play and double taps', async world => {
  const phone = await startHosted(world, 'quick', { goal: 4 });
  const opt = (p, i) => `.quick-opt[data-p="${p}"][data-i="${i}"]`;
  const live = phone => phone.see('#app:not(.settling) .quick-pick .quick-opt');
  // The four titles are shown on purpose, but nothing may tell which one is right, and no year or cover.
  const hidden = async phone => {
    const S = await secret(phone, { titles: false });
    const plain = await phone.page.evaluate(right => [0, 1].every(p => {
      const sign = el => [el.className, el.disabled, ...[...el.attributes].filter(a => !['data-i', 'data-key', 'class', 'disabled'].includes(a.name)).map(a => `${a.name}=${a.value}`)].join(' ');
      const all = [...document.querySelectorAll(`.quick-opt[data-p="${p}"]`)];
      return all.some((el, i) => i !== right && !el.classList.contains('quick-no') && sign(el) === sign(all[right]));
    }), S.right);
    assert.ok(plain, 'the right title looks like the wrong ones');
    return S;
  };
  await phone.see('.table.quick.quick-ready'); await phone.look('hosted quick ready');
  assert.ok(!await phone.has('.quick-opt'), 'no titles before the music');
  await secret(phone);                                                                 // nothing at all before the song starts

  // Song 1: the titles come up with the music. Bo double taps the right one: one pull.
  await phone.press('.quick-puck .record'); await live(phone); let S = await hidden(phone);
  await played(phone, S.tracks[0]); await phone.look('hosted quick titles'); await unclipped(phone, '.quick-opt b, .quick-opt small');
  assert.deepEqual(await phone.page.$$eval('.p0 .quick-opt b', els => els.map(e => e.textContent)), S.opts.map(o => o.title));
  assert.deepEqual(await phone.page.$$eval('.p1 .quick-opt b', els => els.map(e => e.textContent)), S.opts.map(o => o.title));
  const artists = new Set(S.tracks[0].artists.map(norm));
  assert.ok(S.opts.every((o, i) => i === S.right || !o.artist.split(', ').some(a => artists.has(norm(a)))), 'no wrong title is by the artist of the song');
  await phone.twice(opt(1, S.right), 120); await phone.see('.quick-reveal .quick-answer'); S = await phone.game();
  assert.deepEqual([S.result.by, S.rope, S.won, S.round], [1, 1, [0, 1], 0]);
  await calm(phone); await phone.wait(900); await phone.look('hosted quick reveal'); await unclipped(phone, '.quick-card b');

  // Song 2 will not play: Skip song, and the record stays where it is.
  const bad = await silence(world, phone, 1);
  await phone.twice('.p0 .quick-next', 120); await phone.see('.table.quick.quick-ready'); S = await phone.game(); assert.equal(S.round, 1);
  await trouble(phone, 'hosted quick trouble'); await secret(phone);
  assert.ok(!await phone.has('.quick-opt'), 'no titles for a song that did not start');
  await phone.press('.trouble [data-m="skip"]'); await phone.see('.quick-reveal .quick-answer'); S = await phone.game();
  assert.deepEqual([S.result.why, S.rope], ['skipped', 1]); assert.equal(await phone.text('.p0 .quick-card b'), showTitle(bad.title));

  // Song 3: a reload while the titles are up. Ann is wrong and out, Bo is right again: his second in a row, one more pull.
  await phone.press('.p1 .quick-next'); await live(phone); S = await hidden(phone); assert.equal(S.round, 2);
  await phone.page.reload(); await phone.see('.quick-pick .quick-opt'); await phone.wait(500);
  assert.deepEqual((await phone.game()).opts, S.opts, 'the same four titles after a reload'); await hidden(phone);
  assert.ok(!await phone.has('.record.playing'), 'silent after a reload');
  await phone.press('.quick-puck .record'); await phone.see('.record.playing'); await played(phone, S.tracks[2]);
  await phone.press(opt(0, [0, 1, 2, 3].find(i => i !== S.right))); await phone.see('.quick-half.p0.quick-out'); await hidden(phone);
  await phone.press(opt(1, S.right)); await phone.see('.quick-reveal .quick-answer'); S = await phone.game();
  assert.deepEqual([S.result.pull, S.rope, S.done], [1, 2, false]);
  await calm(phone); await phone.wait(900);

  // Song 4: Ann taps Next on her half, and Bo taps his own Next a moment later, where the new titles will be.
  // That tap must not answer the new song. Then Bo gets his third in a row: a double pull, all the way.
  const nextBo = await phone.page.locator('.p1 .quick-next').boundingBox(), spot = [nextBo.x + nextBo.width / 2, nextBo.y + nextBo.height / 2];
  const tapped = Date.now(); await phone.press('.p0 .quick-next');
  // About 0.5, 0.8, 1.1 and 1.35 s after Ann's tap. On a slow machine a tap that would come later than that is left out.
  for (const at of [500, 800, 1100, 1350]) { await phone.wait(Math.max(0, tapped + at - Date.now())); if (Date.now() - tapped < 1450) await phone.page.touchscreen.tap(...spot); }
  await live(phone); S = await hidden(phone);
  assert.deepEqual([S.round, S.phase, S.wrong, S.passed], [3, 'pick', [-1, -1], [false, false]], 'a late tap on Next picks no title');
  await played(phone, S.tracks[3]); await phone.see('.p1 .quick-roll');
  await phone.press(opt(1, S.right)); await phone.see('.quick-home1.quick-in'); S = await phone.game();
  assert.deepEqual([S.result.pull, S.rope, S.done], [2, 4, true]);
  await calm(phone); await phone.wait(900); assert.equal(await phone.text('.p0 .quick-next'), 'See who won');
  await phone.twice('.p0 .quick-next', 120);
  await endScreen(phone, 1, [0, 4], 4);
  fromFolder(world, phone, 'quick');
});

test('hosted game older: a full game with Spotify songs, a reload, a song that will not play and double taps', async world => {
  const phone = await startHosted(world, 'older');
  const pick = (phone, p, choice, tap = 'press') => phone[tap](`.older-pick.${choice}[data-p="${p}"]`, 120);
  const hidden = async phone => { const S = await phone.game(); return secret(phone, { years: [S.card] }); };
  const shown = async phone => { await phone.see('.older-card.new'); await phone.see('#app:not(.settling) .half.p0 [data-m="next"]'); await phone.wait(1600); };
  await phone.see('.table.older'); await phone.look('hosted older ready');
  let S = await hidden(phone);
  assert.deepEqual([S.round, S.lives], [0, [3, 3]]); assert.ok(!await phone.has('.older-pick'), 'no picking before the music');
  await phone.press('.record'); await phone.see('.older-pick'); await played(phone, S.tracks[0]);

  // Ann is right every time and Bo wrong, until Bo has no life left. Song 2 will not play and song 3 is reloaded half way.
  let songs = 0, expected = { lives: [3, 3], scores: [0, 0], streak: [0, 0] };
  for (; expected.lives[1] > 0; songs++) {
    assert.ok(songs < 9, 'the game ends');
    S = await hidden(phone);
    const t = S.tracks[S.round], rel = t.year < S.card ? 'older' : t.year > S.card ? 'newer' : 'same', right = rel === 'same' ? 'older' : rel, wrong = right === 'older' ? 'newer' : 'older';
    // Bo double taps his pick: locked once, not taken back, and his half does not say which way.
    await pick(phone, 1, wrong, 'twice'); await phone.see('.half.p1 .locked'); await phone.wait(300);
    assert.deepEqual((await phone.game()).picks, [null, wrong]);
    assert.ok(!/older|newer/i.test((await phone.page.locator('.half.p1').innerHTML()).replace(/older-[a-z]+/g, '')), 'a locked half does not say which');
    await hidden(phone);
    if (songs === 0) await phone.look('hosted older one locked');
    if (S.round === 2) {
      await phone.page.reload(); await phone.see('.half.p1 .locked'); await phone.see(`.older-pick[data-p="0"]`); await hidden(phone);
      assert.ok(!await phone.has('.record.playing'), 'silent after a reload');
    }
    await pick(phone, 0, right); await shown(phone);
    for (const p of [0, 1]) {
      const ok = rel === 'same' || p === 0;
      expected.scores[p] += ok ? Math.min(expected.streak[p] + 1, 5) : 0; expected.streak[p] = ok ? expected.streak[p] + 1 : 0; expected.lives[p] -= ok ? 0 : 1;
    }
    S = await phone.game();
    assert.deepEqual({ lives: S.lives, scores: S.scores, streak: S.streak }, expected);
    assert.equal(await phone.text('.half.p0 .older-name b'), showTitle(t.title)); assert.equal(await phone.text('.older-card.new b:last-child'), String(t.year));
    if (songs === 0) await phone.look('hosted older reveal');
    if (expected.lives[1] <= 0) break;
    if (S.round === 0) {
      const bad = await silence(world, phone, 1);
      await phone.twice('.half.p0 [data-m="next"]', 120); await phone.see('.table.older.listen'); assert.equal((await phone.game()).round, 1);
      await trouble(phone, 'hosted older trouble'); await hidden(phone);
      assert.ok(!await phone.has('.older-pick'), 'no picking for a song that did not start');
      await phone.press('.trouble [data-m="skip"]'); await phone.see('.older-stamp.skip'); S = await phone.game();
      assert.deepEqual([S.result.skipped, S.card, S.lives], [true, S.card, expected.lives]);
      assert.equal(await phone.text('.half.p0 .older-name b'), showTitle(bad.title));
      assert.equal(S.card, t.year, 'the card is still the song before');
      await phone.see('#app:not(.settling) .half.p1 [data-m="next"]'); await phone.press('.half.p1 [data-m="next"]');
    } else await phone.twice('.half.p0 [data-m="next"]', 120);
    await phone.see('.older-pick'); S = await phone.game();
    assert.equal(S.card, t.year, 'the last song that was judged is the card');
  }
  assert.equal(await phone.text('.half.p0 [data-m="next"]'), 'See who won');
  await phone.twice('.half.p1 [data-m="next"]', 120);
  await endScreen(phone, 0, expected.scores, songs + 2);
  assert.match(await phone.text('.older-why'), /Bo ran out of lives/);
  fromFolder(world, phone, 'older');
});

test('hosted game bomb: Spotify songs, a passed bomb, a song that will not play, a boom and the last life', async world => {
  const phone = await startHosted(world, 'bomb');
  const live = async () => { await phone.see('.bomb-live .bomb-opt'); return secret(phone, { titles: false }); };
  const tap = async (S, i) => { await phone.wait(500); await phone.page.locator(`.bomb-opt[data-i="${i}"]`).dispatchEvent('pointerdown'); return S; };       // the titles tremble near the end
  await phone.see('.table.bomb'); await secret(phone); assert.ok(!await phone.has('.bomb-opt'), 'no titles before the music');
  await phone.press('.bomb-seam ~ * [data-m="play"], .table.bomb [data-m="play"]');
  let S = await live(); await phone.look('hosted bomb titles'); await played(phone, S.tracks[0]);
  await silence(world, phone, 1);
  const holder = S.holder; await tap(S, S.right);
  await trouble(phone, 'hosted bomb trouble'); S = await phone.game(); assert.deepEqual([S.round, S.holder, S.passes[holder]], [1, 1 - holder, 1]);
  await phone.press('.trouble [data-m="skip"]'); await phone.see('.bomb-answer'); assert.deepEqual((await phone.game()).lives, S.lives, 'a song that will not play costs nothing');
  await phone.see('#app:not(.settling) .half.p0 [data-m="next"]'); await phone.press('.half.p0 [data-m="next"]');
  // The fuse is cut short, on the last life.
  await live(); await phone.page.evaluate(() => { const s = JSON.parse(sessionStorage.getItem('nd-session')); s.G.S.left = 900; s.G.S.lives = [1, 1]; sessionStorage.setItem('nd-session', JSON.stringify(s)); });
  await phone.page.reload(); await phone.see('.table.bomb'); await secret(phone); await phone.press('.table.bomb [data-m="play"]');
  await phone.see('.bomb-answer'); await calm(phone); S = await phone.game();
  assert.equal(S.lives[S.holder], 0); assert.equal(await phone.text('.half.p0 .bomb-card b'), showTitle(S.tracks[S.round].title)); await phone.look('hosted bomb boom');
  await phone.wait(600); await phone.press('.half.p0 [data-m="next"]'); await phone.see(`.over.p${1 - S.holder}`); await phone.wait(400); await phone.look('hosted bomb over');
  fromFolder(world, phone, 'bomb');
});

test('hosted game bluff: Spotify songs, a believed lie, a song that will not play and a caught lie', async world => {
  const phone = await startHosted(world, 'bluff');
  const claim = async truth => {
    await phone.see('#app:not(.settling) .bluff-hold'); await secret(phone); await phone.page.locator('.bluff-hold').dispatchEvent('click');            // like a keyboard: a switch
    await phone.see('.bluff-pick'); const S = await phone.game(), i = truth ? S.real : (S.real + 1) % 3;
    await phone.page.locator(`.bluff-pick[data-i="${i}"]`).dispatchEvent('pointerdown'); await phone.see('.bluff-ready'); if (!truth) await secret(phone);
    return phone.game();
  };
  const listen = async () => { await phone.see('#app:not(.settling) .bluff-rec .record'); await phone.press('.bluff-rec .record'); };
  const say = async (S, lie) => { await phone.see('.bluff-guess .bluff-say'); await calm(phone); await phone.press(`.bluff-say[data-p="${1 - S.liar}"][data-lie="${lie ? 1 : 0}"]`); };
  let S = await claim(false); await listen(); await say(S, false); await played(phone, S.tracks[0]); await phone.see('.bluff-reveal'); await calm(phone);
  assert.deepEqual((await phone.game()).scores, [3, 0]); await phone.look('hosted bluff fooled');
  await silence(world, phone, 1); await phone.wait(600); await phone.press('[data-m="next"]');
  S = await claim(true); assert.equal(S.liar, 1); await listen(); await trouble(phone, 'hosted bluff trouble'); await phone.press('.trouble [data-m="skip"]');
  await phone.see('.bluff-reveal'); await phone.wait(600); await phone.press('[data-m="next"]');
  S = await claim(false); assert.equal(S.liar, 1, 'the same player lies after a skip'); await listen(); await say(S, true);
  await phone.see('.bluff-bonus .bluff-opt'); await calm(phone); await phone.press(`.bluff-opt[data-i="${S.real}"]`); await phone.see('.bluff-reveal');
  assert.deepEqual((await phone.game()).scores, [6, 0]);
  fromFolder(world, phone, 'bluff');
});

test('hosted game cover: Spotify covers stay secret, a right and a wrong pick, and a song that will not play', async world => {
  const phone = await startHosted(world, 'cover');
  const look = async () => { await phone.see('#app:not(.settling) .cover-look:not(.cover-quiet)'); return secret(phone); };
  const slam = async p => { await phone.press(`.cover-buzz[data-p="${p}"]`); await phone.see(`#app:not(.settling) .cover-opt[data-p="${p}"]`); return secret(phone, { titles: false }); };
  await phone.see('.table.cover'); await secret(phone); await phone.press('.cover-rec .record');
  let S = await look(); await played(phone, S.tracks[S.round]); await phone.look('hosted cover blurry');
  S = await slam(0); await phone.look('hosted cover titles'); await phone.press(`.cover-opt[data-i="${S.right}"]`); await phone.see('.cover-reveal'); await calm(phone);
  S = await phone.game(); assert.ok(S.scores[0] >= 4 && S.scores[1] === 0); assert.ok(await phone.has('.cover-reveal img'), 'now the cover may be seen'); await phone.look('hosted cover reveal');
  await silence(world, phone, 1); await phone.wait(600); await phone.press('[data-m="next"]');
  await trouble(phone, 'hosted cover trouble'); await phone.press('.trouble [data-m="skip"]'); await phone.see('.cover-reveal'); assert.match(await phone.text('.cover-line'), /Skipped/);
  await phone.wait(600); await phone.press('[data-m="next"]'); await look();
  S = await slam(1); await phone.press(`.cover-opt[data-i="${(S.right + 1) % 4}"]`); await look(); assert.deepEqual((await phone.game()).out, [false, true]);
  S = await slam(0); await phone.press(`.cover-opt[data-i="${S.right}"]`); await phone.see('.cover-reveal'); assert.equal((await phone.game()).scores[1], 0);
  fromFolder(world, phone, 'cover');
});

test('hosted game team: Spotify songs, both right, both wrong, a song that will not play and the end', async world => {
  const phone = await startHosted(world, 'team');
  const ask = async () => { await phone.see('#app:not(.settling) .team-ask .team-opt'); return phone.game(); };
  const opt = (p, i) => `.team-opt[data-p="${p}"][data-i="${i}"]`;
  const rightOf = S => { const t = S.tracks[S.round], title = S.topts.findIndex(o => o.title === showTitle(t.title)), year = S.yopts.indexOf(t.year); return { title, year }; };
  await phone.see('.table.team'); await secret(phone); assert.ok(!await phone.has('.team-opt'), 'no questions before the music');
  const answer = async (S, off) => {
    const right = rightOf(S);
    for (const p of [0, 1]) { const years = await phone.has(`.half.p${p} .team-years`); await phone.press(opt(p, ((years ? right.year : right.title) + off) % 4)); }
    await phone.see('.team-reveal .team-answer'); await calm(phone); return phone.game();
  };
  await phone.press('.team-rec .record'); let S = await ask(); await played(phone, S.tracks[0]); await phone.look('hosted team questions');
  S = await answer(S, 0); assert.deepEqual([S.result.right, S.hearts], [[true, true], 3]); assert.ok(S.score > 200); await phone.look('hosted team both right');
  await silence(world, phone, 1); await phone.wait(1500); await phone.press('.half.p0 .team-next');
  await trouble(phone, 'hosted team trouble'); await phone.press('.trouble [data-m="skip"]'); await phone.see('.team-reveal .team-answer'); assert.equal((await phone.game()).hearts, 3);
  for (let left = 2; left >= 0; left--) {
    await phone.wait(1500); await phone.press('.half.p1 .team-next'); S = await answer(await ask(), 1); assert.deepEqual([S.result.right, S.hearts], [[false, false], left]);
  }
  await phone.wait(1500); assert.equal(await phone.text('.half.p0 .team-next'), 'See your score'); await phone.press('.half.p0 .team-next');
  await phone.see('.team-over'); await phone.wait(400); await phone.look('hosted team over'); assert.equal(await phone.text('.team-over h1 span'), String(S.score));
  fromFolder(world, phone, 'team');
});

// Each game brings its own browser tests: test/modes/<id>.e2e.mjs exports a function that gets these tools.
const PLAY = { cover: '.cover-rec .record', older: '.record', quick: '.quick-puck .record', timeline: '.record', bid: null };
for (const [id, record] of Object.entries(PLAY)) test(`one tap on Skip in another game: ${id}`, { clientId: '' }, async world => {
  for (const device of [PHONE, TALL]) {
    const phone = await startMode(world, id, { device }), now = () => phone.game(), playing = id === 'cover' ? '.cover-look:not(.cover-quiet)' : '.record.playing';
    await phone.see('.skip-now'); if (record) { await phone.press(record); await phone.see(playing); await phone.wait(700); }
    // Nothing lies on top of the button, and it lies on nothing else that can be tapped.
    const clash = await phone.page.evaluate(() => { const box = document.querySelector('.skip-now').getBoundingClientRect(), hit = (a, b) => a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1;
      return [...document.querySelectorAll('#app button, #app input')].filter(b => !b.matches('.skip-now, .record, .cover-buzz') && b.checkVisibility({ visibilityProperty: true }) && hit(box, b.getBoundingClientRect())).map(b => b.className + ' ' + b.textContent.trim()); });
    assert.deepEqual(clash, []); await phone.look(`skip ${id} ${device === PHONE ? 'small' : 'tall'}`);
    const S = await now(), had = [S.scores, S.lives, S.rope, S.rows?.map(r => r.length)];
    await phone.press('.skip-now'); await phone.until(r => JSON.parse(sessionStorage.getItem('nd-session')).G.S.round === r, S.round + 1);
    const T = await now(); assert.deepEqual([T.scores, T.lives, T.rope, T.rows?.map(r => r.length)], had, 'nobody wins or loses anything');
    await phone.see('.skip-now'); assert.ok(!['reveal', 'over'].includes(T.phase));
    if (record && id !== 'timeline') await phone.see(playing);
    await phone.press('.skip-now'); await phone.until(r => JSON.parse(sessionStorage.getItem('nd-session')).G.S.round === r, S.round + 2);      // and again, right away
  }
});

const kit = { test, assert, Person, PHONE, TALL, COMPUTER, SONGS, norm, titleOk, artistOk, showTitle, typo, signIn, startMode, sharedRound, next, heardClips, checkClips, wholeClip };
for (const file of readdirSync(new URL('./modes/', import.meta.url)).filter(f => f.endsWith('.e2e.mjs')).sort()) (await import(`./modes/${file}`)).default(kit);

async function makeWorld(clientId) {
  const listen = (server, ...at) => new Promise(done => server.listen(0, ...at, () => done(server.address().port)));
  const game = createServer({ clientId }), port = await listen(game);
  // The same files with no server behind them, as on a static host.
  const files = http.createServer(async (req, res) => {
    if (new URL(req.url, 'http://x').pathname === '/config.json') return res.writeHead(404, { 'access-control-allow-origin': '*' }).end();
    if (req.url === '/frame') return res.writeHead(200, { 'content-type': 'text/html' }).end('<iframe sandbox="allow-scripts" src="/" style="border:0;width:360px;height:600px"></iframe>');
    const file = await fetch(`http://127.0.0.1:${port}${req.url}`);
    res.writeHead(file.status, { 'content-type': file.headers.get('content-type'), 'access-control-allow-origin': '*' }).end(Buffer.from(await file.arrayBuffer()));
  });
  // GitHub Pages: static files in a subfolder, and a config.json with the client ID.
  // The meeting point for phones without a server of their own, as PeerJS runs it.
  let broker; const brokerPort = await new Promise(done => { PeerServer({ port: 0, host: '127.0.0.1', path: '/' }, server => { broker = server; done(server.address().port); }); });
  const pages = http.createServer(async (req, res) => {
    const { pathname } = new URL(req.url, 'http://x');
    if (!pathname.startsWith('/needle-drop/')) return res.writeHead(404).end('no such page');
    if (pathname === '/needle-drop/config.json') return res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ clientId, static: true, broker: { host: '127.0.0.1', port: brokerPort, path: '/', secure: false } }));
    const file = await fetch(`http://127.0.0.1:${port}${pathname.replace('/needle-drop', '')}`);
    res.writeHead(file.status, { 'content-type': file.headers.get('content-type') }).end(Buffer.from(await file.arrayBuffer()));
  });
  const hosted = `http://127.0.0.1:${await listen(pages, '127.0.0.1')}/needle-drop/`;
  const origin = `http://127.0.0.1:${port}`, lan = lanAddress(), errors = [];
  assert.ok(lan, 'this computer has no network address, so the friend\'s phone cannot be tested');
  return {
    origin, wifi: `http://${lan}:${port}`, preview: `http://127.0.0.1:${await listen(files, '127.0.0.1')}`,
    hosted, spotify: new FakeSpotify(`${origin}/`, hosted), contexts: [], errors, isLocal: url => ['127.0.0.1', 'localhost', lan].includes(url.hostname),
    async close() {
      for (const c of this.contexts) await c.close();
      for (const s of [game, files, pages, broker]) { s.closeAllConnections(); s.close(); }
    },
  };
}

if (SHOTS) mkdirSync(SHOTS, { recursive: true });
// No proxy and no Spotify: requests that a closing page sends cannot be faked, so they must not get out.
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(https?|all|no)_proxy$/i.test(name)));
browser = await chromium.launch({ env, args: ['--host-resolver-rules=MAP *.spotify.com ~NOTFOUND', '--disable-features=WebRtcHideLocalIpsWithMdns'] });
let failed = 0, ran = 0;
for (const { name, clientId, fn } of tests.filter(t => t.name.includes(ONLY))) {
  const world = await makeWorld(clientId), started = Date.now();
  ran++;
  try {
    await fn(world);
    assert.deepEqual(world.errors, []); assert.deepEqual(world.spotify.unexpected, [], 'requests nobody expected');
    console.log(`ok    ${name} (${((Date.now() - started) / 1000).toFixed(1)}s)`);
  } catch (e) {
    failed++;
    console.log(`FAIL  ${name}\n${e.stack}\n${world.errors.join('\n')}`);
    if (SHOTS) for (const [i, c] of world.contexts.entries()) await c.pages()[0]?.screenshot({ path: `${SHOTS}/fail-${ran}-${i}.png` }).catch(() => {});
  } finally { await world.close(); }
}
await browser.close();
console.log(`${ran - failed} passed, ${failed} failed`);
process.exit(failed || !ran ? 1 : 0);      // the broker keeps timers of its own
