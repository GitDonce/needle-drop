// node test/dj.e2e.cjs [width] [height] [screenshot folder]
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const [w = 390, h = 844, shots] = process.argv.slice(2), root = path.join(__dirname, '../dj');
const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
const srv = http.createServer((q, r) => { const f = path.join(root, q.url === '/' ? 'index.html' : q.url); fs.existsSync(f) ? r.writeHead(200, { 'content-type': T[path.extname(f)] }).end(fs.readFileSync(f)) : r.writeHead(404).end(); });
const die = e => { console.error('FAIL', e.message); process.exit(1); };
process.on('unhandledRejection', die); setTimeout(() => die(Error('time limit')), 45000).unref();
srv.listen(0, async () => {
  const b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: +w, height: +h }, hasTouch: true, isMobile: true })).newPage(), errs = [];
  p.setDefaultTimeout(5000); p.on('pageerror', e => errs.push(e.message));
  const seen = new Set(), snap = async n => {
    const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth); assert(over <= 0, `${n} is ${over}px too wide`);
    if (shots && !seen.has(n)) { seen.add(n); await p.waitForTimeout(500); await p.screenshot({ path: `${shots}/${w}-${n}.png` }); } };
  const go = async a => { await p.waitForTimeout(360); await p.click(`[data-do=${a}]`); };
  const game = () => p.evaluate(() => JSON.parse(localStorage['dj.game']));
  const hidden = async g => { const t = await p.innerText('#app'); assert(!t.includes(g.song.title) || g.now.title, 'title leaked'); assert(!t.includes(g.song.artists[0]) || g.now.artist, 'artist leaked'); };
  await p.goto('http://127.0.0.1:' + srv.address().port); await p.fill('#n0', 'Donce'); await p.fill('#n1', '<b>Ema</b>'); await p.click('[data-set=each][data-v="3"]'); await snap('home');
  await p.click('#setup .btn:not([data-do])'); const first = (await game()).song.title;
  for (let t = 0; t < 6; t++) {
    await snap('secret'); await hidden(await game()); await go('show');
    if (t === 0) { await go('swap'); assert.notEqual((await game()).song.title, first); }
    let g = await game(); assert.equal(g.g, t % 2 ? 0 : 1);
    assert((await p.getAttribute('#open', 'href')).startsWith('https://open.spotify.com/search/')); await snap('play');
    await p.reload(); assert((await p.innerText('.card')).includes(g.song.title), 'survives a reload');
    await go('played'); await snap('pass'); await hidden(g); await go('ready'); await snap('guess'); await hidden(g);
    if (t % 3 === 0) { // title with a typo, artist on the longer clip
      const s = g.song.title; await p.fill('#gt', s.length > 6 ? s.slice(0, 3) + s.slice(4) : s); await p.click('#guess .btn'); await snap('again'); await hidden(await game());
      await go('longer'); await go('played'); await go('ready'); await snap('guess2'); await p.fill('#ga', g.song.artists[0].toLowerCase()); await p.click('#guess .btn');
      g = await game(); assert.deepEqual([g.now.title, g.now.artist], [100, 60]);
    } else { await p.fill('#gt', 'zzzz'); await p.click('#guess .btn'); await go('giveup'); }
    await snap('year'); if (t === 0) { await p.evaluate(y => { const r = document.querySelector('#dial'); r.value = y; r.dispatchEvent(new Event('input', { bubbles: true })); }, g.song.year - 1); await p.click('[data-turn="1"]'); }
    await go('lock'); await snap('reveal'); g = await game(); if (t === 0) assert.equal(g.now.yearPts, 60);
    if (t === 1) { await p.click('[data-count=title]'); assert.equal((await game()).now.title, 30); }
    await go('next');
  }
  await snap('over'); const g = await game(); assert.equal(g.step, 'over'); assert.equal(g.log.length, 6); assert.equal(new Set(g.log.map(l => l.t)).size, 6); assert.equal(await p.locator('h1 b, .card b b').count(), 0);
  await go('home'); await p.click('[data-v=years]'); await p.click('[data-decade="1980"]'); await p.click('[data-decade="1990"]'); await snap('years'); await p.click('#setup .btn:not([data-do])');
  for (const s of (await game()).songs) assert(s.year >= 1980 && s.year <= 1999);
  await p.waitForTimeout(360); await p.click('#quit'); await go('quit'); await p.click('[data-v=own]'); await p.click('#setup .btn:not([data-do])'); await go('show');
  await p.fill('#ot', 'Mano Žvaigždė'); await p.fill('#oa', 'Šarūnas'); await p.fill('#oy', '2015'); await snap('own'); await p.click('#ownform .btn'); await go('played'); await go('ready');
  await p.fill('#gt', 'mano zvaigzde'); await p.fill('#ga', 'sarunas'); await p.click('#guess .btn'); const o = await game(); assert.equal(o.now.title + o.now.artist, 200);
  assert.deepEqual(errs, []); console.log(`ok ${w}x${h}`); await b.close(); process.exit(0);
});
