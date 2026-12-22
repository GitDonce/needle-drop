// Rules of Bomb, without a browser. Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, apply, setYear, options, songs, winner, level, FUSE, WRONG, FLOOR } from '../public/modes/bomb.js';

const track = (title, artist, year) => ({ title, artists: [].concat(artist), year, cover: null, clip: { kind: 'spotify', uri: title } });
const tracks = n => Array.from({ length: n }, (_, i) => track(`Song ${i}`, `Artist ${i}`, 1960 + i * 3));
const start = (n = 16, lives = 3, rand = Math.random) => newGame({ names: ['Ann', 'Bo'], tracks: tracks(n), options: { lives }, now: 2026 }, rand);
const wrong = (S, n = 0) => [0, 1, 2, 3].filter(i => i !== S.right)[n];
const heard = S => assert.ok(apply(S, 0, { type: 'heard', round: S.round }));
// Burns the fuse down in the steps the page reports.
const burnOut = S => { for (let i = 0; i < 100 && S.phase === 'hot'; i++) apply(S, S.holder, { type: 'burn', ms: 500, round: S.round }); };

test('bomb: a hidden fuse of 20 to 45 seconds, four titles, and nothing counts before the music', () => {
  assert.deepEqual(songs, { first: 16, low: 8, more: 10, min: 8 });
  assert.deepEqual(options[0].choices.map(c => c.value), [2, 3, 5]);
  for (let i = 0; i < 50; i++) { const S = start(); assert.ok(S.left >= FUSE[0] && S.left <= FUSE[1] && Number.isInteger(S.left)); assert.ok(S.holder === 0 || S.holder === 1); }
  assert.equal(start(16, 3, () => 0).left, 20_000); assert.equal(start(16, 3, () => .999999).left, 45_000);
  const S = start();
  assert.equal(S.phase, 'cue'); assert.equal(S.opts.length, 4); assert.deepEqual(S.lives, [3, 3]);
  assert.deepEqual(S.opts[S.right], { title: 'Song 0', artist: 'Artist 0' });
  assert.ok(S.opts.every(o => Object.keys(o).join() === 'title,artist'), 'only what is shown is stored');
  const left = S.left;
  assert.equal(apply(S, S.holder, { type: 'pick', i: S.right }), false, 'not before the music');
  assert.equal(apply(S, S.holder, { type: 'burn', ms: 500 }), false, 'the fuse does not burn in silence');
  heard(S); assert.equal(S.phase, 'hot'); assert.equal(S.left, left);
  assert.equal(apply(S, 0, { type: 'heard', round: 0 }), false);
  assert.equal(apply(S, 2, { type: 'pick', i: S.right }), false, 'only two players');
  assert.equal(apply(S, S.holder, { type: 'pick', i: 7 }), false); assert.equal(apply(S, S.holder, { type: 'pick' }), false);
  assert.equal(apply(S, S.holder, { type: 'burn', ms: 0 }), false);
  assert.equal(JSON.stringify(S), JSON.stringify(structuredClone(S)), 'the state is plain data');
});

test('bomb: the right title passes the bomb with a new song, and only the holder can tap', () => {
  const S = start(), a = S.holder, left = S.left;
  heard(S);
  assert.equal(apply(S, 1 - a, { type: 'pick', i: S.right }), false, 'the other player has no titles');
  assert.ok(apply(S, a, { type: 'burn', ms: 500, round: 0 }));
  assert.ok(apply(S, a, { type: 'pick', i: S.right, ms: 200 }));
  assert.deepEqual([S.holder, S.round, S.phase, S.left], [1 - a, 1, 'cue', left - 700]);
  assert.equal(S.passes[a], 1); assert.deepEqual(S.gone, []);
  assert.deepEqual(S.opts[S.right], { title: 'Song 1', artist: 'Artist 1' });
  assert.deepEqual(S.log[0], { title: 'Song 0', artist: 'Artist 0', year: 1960, note: '', marks: [0, 1].map(q => q === a ? 1 : 0) });
  assert.equal(apply(S, a, { type: 'pick', i: S.right }), false, 'a second tap of the same finger hits nothing');
  assert.equal(apply(S, 1 - a, { type: 'pick', i: S.right }), false, 'the new song does not sound yet');
  assert.equal(apply(S, a, { type: 'burn', ms: 500, round: 0 }), false, 'a late timer of the song before');
});

test('bomb: a wrong title goes away and burns 3 seconds; one report cannot burn more than 2', () => {
  const S = start(16, 3, () => .5), a = S.holder, left = S.left;
  heard(S);
  const no = wrong(S);
  assert.ok(apply(S, a, { type: 'pick', i: no, ms: 100 }));
  assert.deepEqual([S.phase, S.holder, S.gone, S.left], ['hot', a, [no], left - WRONG - 100]);
  assert.equal(apply(S, a, { type: 'pick', i: no }), false, 'that title is gone: a double tap counts once');
  assert.ok(apply(S, a, { type: 'burn', ms: 999_999 })); assert.equal(S.left, left - WRONG - 100 - 2000);
  assert.ok(apply(S, a, { type: 'pick', i: wrong(S, 1) })); assert.ok(apply(S, a, { type: 'pick', i: wrong(S, 2) }));
  assert.equal(S.gone.length, 3); assert.equal(S.phase, 'hot');
  assert.ok(apply(S, a, { type: 'pick', i: S.right })); assert.equal(S.holder, 1 - a);
});

test('bomb: it blows up on the holder, who loses a life and holds the next bomb first', () => {
  const S = start(), a = S.holder;
  heard(S); burnOut(S);
  assert.deepEqual([S.phase, S.result, S.left], ['reveal', { why: 'boom', by: a }, 0]);
  assert.equal(S.lives[a], 2); assert.equal(S.lives[1 - a], 3);
  assert.equal(S.log[0].note, `blew up on ${S.names[a]}`); assert.deepEqual(S.log[0].marks, [0, 0]);
  assert.equal(apply(S, a, { type: 'pick', i: S.right }), false); assert.equal(apply(S, a, { type: 'burn', ms: 500 }), false);
  assert.ok(apply(S, 0, { type: 'next' }));
  assert.deepEqual([S.phase, S.round, S.holder, S.bombs], ['cue', 1, a, 2]);
  assert.ok(S.left >= FUSE[0] && S.left <= FUSE[1], 'a new fuse');
  assert.equal(apply(S, 0, { type: 'next' }), false);
  // A wrong title can take the last of the fuse too.
  heard(S); S.left = 2500;
  assert.ok(apply(S, a, { type: 'pick', i: wrong(S) }));
  assert.deepEqual([S.phase, S.result.by, S.lives[a]], ['reveal', a, 1]);
});

test('bomb: a pass at the last moment leaves the other player a little fuse', () => {
  const S = start(), a = S.holder;
  heard(S); S.left = 400;
  assert.ok(apply(S, a, { type: 'pick', i: S.right, ms: 350 }));
  assert.equal(S.left, FLOOR); assert.equal(S.holder, 1 - a);
  heard(S); S.left = 300;
  assert.ok(apply(S, 1 - a, { type: 'pick', i: S.right, ms: 900 }), 'the finger landed before the bomb went off');
  assert.equal(S.left, FLOOR);
  assert.deepEqual([15_001, 15_000, 8000, 4000, 1].map(level), [0, 1, 2, 3, 3]);
});

test('bomb: a whole game: the last life ends it', () => {
  const S = start(16, 2), a = S.holder;
  heard(S); assert.ok(apply(S, a, { type: 'pick', i: S.right }));            // now the other player holds it
  for (let i = 0; i < 2; i++) { heard(S); burnOut(S); assert.equal(S.phase, 'reveal'); if (i === 0) assert.ok(apply(S, 0, { type: 'next' })); }
  assert.deepEqual(S.lives[1 - a], 0);
  assert.ok(apply(S, 1, { type: 'next' })); assert.equal(S.phase, 'over');
  assert.equal(winner(S), a);
  assert.equal(S.log.length, 3); assert.equal(S.round, 2);
  assert.equal(apply(S, 0, { type: 'next' }), false); assert.equal(apply(S, 0, { type: 'skip' }), false);
  assert.equal(JSON.stringify(S), JSON.stringify(structuredClone(S)));
});

test('bomb: a song that will not play is skipped: its title is shown, nothing burns, the same player holds on', () => {
  const S = start(), a = S.holder, left = S.left;
  assert.ok(apply(S, 0, { type: 'skip' }));
  assert.deepEqual([S.phase, S.result, S.holder, S.left, S.lives], ['reveal', { why: 'skipped' }, a, left, [3, 3]]);
  assert.equal(S.log[0].note, 'skipped'); assert.deepEqual(S.log[0].marks, [0, 0]);
  assert.equal(apply(S, 0, { type: 'skip' }), false);
  assert.ok(apply(S, 0, { type: 'next' }));
  assert.deepEqual([S.phase, S.round, S.holder, S.left, S.bombs], ['cue', 1, a, left, 1], 'the same bomb goes on');
  heard(S); assert.ok(apply(S, 0, { type: 'skip' }), 'also when it stopped in the middle');
});

test('bomb: out of songs: more lives wins, else more passes, else nobody', () => {
  // Eight songs, all named: the game ends with the last pass.
  let S = start(8);
  for (let i = 0; i < 8; i++) { heard(S); assert.ok(apply(S, S.holder, { type: 'pick', i: S.right })); }
  assert.deepEqual([S.phase, S.result, S.passes, S.log.length], ['over', { why: 'dry' }, [4, 4], 8]);
  assert.equal(winner(S), -1);
  // One boom on the way: the other player has more lives.
  S = start(8);
  heard(S); burnOut(S); const lost = S.result.by;
  while (apply(S, 0, { type: 'next' }) && S.phase !== 'over') { heard(S); assert.ok(apply(S, S.holder, { type: 'skip' })); }
  assert.equal(S.phase, 'over'); assert.equal(winner(S), 1 - lost); assert.equal(S.log.length, 8);
  // Same lives: the one who passed more often.
  S = start(8); const began = S.holder;
  for (let i = 0; i < 7; i++) { heard(S); assert.ok(apply(S, S.holder, { type: 'pick', i: S.right })); }
  heard(S); assert.ok(apply(S, 0, { type: 'skip' })); assert.ok(apply(S, 0, { type: 'next' }));
  assert.equal(S.phase, 'over'); assert.equal(winner(S), began, 'four passes against three');
  // A boom on the very last song ends the game at the reveal.
  S = start(8);
  for (let i = 0; i < 7; i++) { heard(S); apply(S, S.holder, { type: 'pick', i: S.right }); }
  heard(S); burnOut(S); assert.equal(S.phase, 'reveal'); assert.ok(apply(S, 0, { type: 'next' })); assert.equal(S.phase, 'over');
});

test('bomb: a corrected year is stored and changes nothing else', () => {
  const S = start(), a = S.holder;
  heard(S); apply(S, a, { type: 'pick', i: S.right });
  const before = JSON.stringify({ ...S, tracks: 0, log: 0 });
  assert.ok(setYear(S, 0, 1955)); assert.equal(S.tracks[0].year, 1955); assert.equal(S.log[0].year, 1955);
  assert.ok(setYear(S, 5, 1999)); assert.equal(S.tracks[5].year, 1999);
  assert.equal(setYear(S, 0, 1955), false); assert.equal(setYear(S, 99, 1955), false);
  assert.equal(JSON.stringify({ ...S, tracks: 0, log: 0 }), before);
});

test('bomb: songs that are added later get titles of their own', () => {
  const S = start(8);
  S.tracks.push(...tracks(12).slice(8));
  for (let i = 0; i < 10; i++) { heard(S); assert.ok(apply(S, S.holder, { type: 'pick', i: S.right })); assert.equal(new Set(S.opts.map(o => o.title)).size, 4); }
  assert.equal(S.round, 10); assert.equal(S.phase, 'cue');
});
