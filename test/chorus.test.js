import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { chorusIn, guessChorus, randomSpot, findChorus } from '../public/chorus.js';

const lrc = rows => rows.map(([at, words]) => `[${String(Math.floor(at / 60)).padStart(2, '0')}:${(at % 60).toFixed(2).padStart(5, '0')}] ${words}`).join('\n');
const verse = (at, n) => [0, 1, 2, 3].map(i => [at + i * 5, ['a', 'b', 'c'].map(w => `${w}${n}${i}`).join(' ')]);
const block = (at, ...words) => words.map((w, i) => [at + i * 4, w]);

test('chorus: the block of lines that comes back', () => {
  const chorus = at => block(at, 'Up we go', 'and around', 'Green river', 'here it comes');
  assert.equal(chorusIn(lrc([...verse(10, 1), ...chorus(45), ...verse(70, 2), ...chorus(105), ...chorus(150)]), 'Green River'), 44.2);
  // A short line that returns often does not beat the chorus.
  assert.equal(chorusIn(lrc([[8, 'oh yeah'], ...verse(10, 1), [32, 'oh yeah'], ...chorus(45), [66, 'oh yeah'], ...verse(70, 2), ...chorus(105), [140, 'oh yeah']]), 'Green River'), 44.2);
  // The first chorus, although the last one is longer and the words change a little. A verse that comes back is not it.
  assert.equal(chorusIn(lrc([...verse(5, 1), ...chorus(45), ...verse(70, 1), ...block(105, 'Up we all go', 'and around', 'Green river', 'here it comes'), ...chorus(170), ...chorus(190), ...chorus(210)]), 'Green River', 240), 44.2);
  assert.equal(chorusIn(lrc([...verse(10, 1), ...verse(50, 2)]), 'X'), null);
  assert.equal(chorusIn('[01:05.50][02:05.50] first words\n[01:09.50][02:09.50] second words', 'X'), 64.7, 'one line with two times');
  assert.deepEqual([chorusIn(null, 'X'), chorusIn('no times here', 'X')], [null, null]);
});

test('chorus: a guess, and random spots, stay inside the song', () => {
  assert.deepEqual([guessChorus(200), guessChorus(undefined), guessChorus(600), guessChorus(60)], [52, 45, 75, 20]);
  for (const length of [40, 70, 200, 600, undefined]) for (const r of [0, .5, .999]) { const at = randomSpot(length, r); assert.ok(at >= 0 && at <= (length ?? 180) * .8, `${at} of ${length}`); }
  assert.deepEqual([randomSpot(200, 0), randomSpot(200, 1)], [20, 155]);
});

test('chorus: takes lyrics of the same recording only, and never throws', async () => {
  const good = lrc([...block(60, 'one more', 'two more'), ...block(120, 'one more', 'two more')]), song = { title: 'Song - 2011 Remaster', artists: ['Band'], clip: { length: 200 } };
  const answer = rows => { globalThis.fetch = async url => { assert.match(url, /track_name=Song&artist_name=Band$/); return { ok: true, json: async () => rows }; }; };
  const row = extra => ({ trackName: 'Song', artistName: 'Band', duration: 201, syncedLyrics: good, ...extra });
  answer([row({ duration: 260 }), row({ artistName: 'Tribute Kings' }), row({ syncedLyrics: null })]); assert.equal(await findChorus(song), null);
  answer([row({ duration: 260 }), row({})]); assert.equal(await findChorus(song), 59.2);
  globalThis.fetch = async () => { throw new TypeError('offline'); }; assert.equal(await findChorus(song), null);
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ odd: 1 }) }); assert.equal(await findChorus(song), null);
});

test('pages: every file carries the version, and the config keeps its client ID', () => {
  const to = mkdtempSync(`${tmpdir()}/pages-`); writeFileSync(`${to}/config.json`, '{"clientId":"abc","static":true}');
  const version = execFileSync('node', [new URL('../scripts/pages.mjs', import.meta.url).pathname, to], { encoding: 'utf8' }).trim();
  const read = f => readFileSync(`${to}/${f}`, 'utf8');
  assert.deepEqual(JSON.parse(read('config.json')), { clientId: 'abc', static: true, version });
  assert.ok(read('index.html').includes(`src="app.js?v=${version}"`) && read('index.html').includes(`href="style.css?v=${version}"`) && read('index.html').includes(`content="${version}"`));
  for (const f of ['app.js', 'spotify.js', 'engine.js']) for (const [, path] of read(f).matchAll(/from '(\.[^']+)'/g)) assert.ok(path.endsWith(`.js?v=${version}`), path);
});
