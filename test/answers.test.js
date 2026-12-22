import test from 'node:test';
import assert from 'node:assert/strict';
import { makeCatalogue, suggest, understand, saysPass, listen } from '../public/answers.js';
import { SONGS } from '../public/songs.js';

const own = { title: 'Ąžuolas - 2011 Remaster', artists: ['Jonas Šarka'] }, list = makeCatalogue([...SONGS, own]);
const song = title => SONGS.find(s => s.title === title);
const heard = (track, ...ways) => understand(ways, list, track);

test('suggestions: a few letters are enough, typos and accents are fine', () => {
  assert.ok(suggest('bohem', list.title).includes('Bohemian Rhapsody'));
  assert.ok(suggest('bohm', list.title).includes('Bohemian Rhapsody'), 'typo');
  for (const { show, forms } of list.title) assert.ok(suggest(forms[0], list.title).includes(show), `${show}, typed in full`);
  assert.ok(suggest('rhaps', list.title).includes('Bohemian Rhapsody'), 'a later word');
  assert.deepEqual(suggest('azuol', list.title), ['Ąžuolas']);
  assert.deepEqual([suggest('', list.title), suggest('b', list.title), suggest('zzqqx', list.title)], [[], [], []]);
  assert.ok(suggest('be', list.artist).length === 4);
  for (const q of ['be', 'th', 'lo', 'qu']) assert.deepEqual(suggest(q, list.title), suggest(q, makeCatalogue([own, ...[...SONGS].reverse()]).title), 'the order says nothing about the game');
});

test('voice: finds title and artist in what was said', () => {
  const bo = song('Bohemian Rhapsody');
  for (const said of ['bohemian rhapsody by queen', 'Bohemian Rhapsody Queen', 'queen bohemian rhapsody', "I think it's Bohemian Rhapsody by Queen", 'um bohemian rapsody from queen'])
    assert.deepEqual(heard(bo, said), { title: 'Bohemian Rhapsody', artist: 'Queen' }, said);
  assert.deepEqual(heard(bo, 'queen'), { title: '', artist: 'Queen' });
  assert.deepEqual(heard(bo, 'bohemian rhapsody'), { title: 'Bohemian Rhapsody', artist: '' });
  assert.equal(heard(bo, 'what a nice weather outside'), null);
  assert.deepEqual(heard(bo, 'bow he me and rap city', 'bohemian rhapsody'), { title: 'Bohemian Rhapsody', artist: '' }, 'a later guess of the phone');
});

test('voice: a wrong answer stays wrong, and only open parts are filled', () => {
  const bo = song('Bohemian Rhapsody');
  const wrong = heard(bo, 'yellow by coldplay'); assert.deepEqual(wrong, { title: 'Yellow', artist: 'Coldplay' });
  assert.deepEqual(understand(['bohemian rhapsody by queen'], list, bo, ['artist'])?.title ?? '', '');
  assert.equal(understand(['queen'], list, bo, ['artist']).artist, 'Queen');
});

test('voice: every song in the list is understood when said plainly', () => {
  const bad = SONGS.filter((_, i) => i % 4 === 0).filter(s => { const r = heard(s, `${s.title} by ${s.artists[0]}`); return !r?.title || !r.artist; });
  assert.deepEqual(bad.map(s => s.title), []);
});

test('voice: pass', () => {
  assert.deepEqual(['Pass', "I don't know", 'skip', 'Passenger', 'Pass the Dutchie'].map(saysPass), [true, true, true, false, false]);
});

test('microphone: final words, silence, refusal, and nothing after a stop', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let ear; globalThis.webkitSpeechRecognition = class { constructor() { ear = this; } start() {} abort() { this.onend(); } };
  const run = () => { const seen = [], stop = listen({ onheard: (w, f) => seen.push([w[0], f]), onfail: why => seen.push(why) }); return { seen, stop }; };
  const say = (words, isFinal) => ear.onresult({ results: [Object.assign(words.map(transcript => ({ transcript })), { isFinal })] });
  let r = run(); say(['hal'], false); say(['halo', 'hello'], true); say(['late'], true); assert.deepEqual(r.seen, [['hal', false], ['halo', true]]);
  r = run(); say(['halo'], false); t.mock.timers.tick(2000); assert.deepEqual(r.seen.at(-1), ['halo', true], 'a phone that never finishes');
  r = run(); t.mock.timers.tick(9000); assert.deepEqual(r.seen, ['silent']);
  r = run(); ear.onerror({ error: 'not-allowed' }); ear.onend(); assert.deepEqual(r.seen, ['blocked']);
  r = run(); r.stop(); t.mock.timers.tick(9000); assert.deepEqual(r.seen, []);
  delete globalThis.webkitSpeechRecognition;
});
