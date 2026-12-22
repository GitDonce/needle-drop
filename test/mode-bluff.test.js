// Rules of Bluff, without a browser. Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, apply, setYear, songs, winner, spot, GOAL, CLIP } from '../public/modes/bluff.js';
import * as mode from '../public/modes/bluff.js';

const track = (title, artist, year) => ({ title, artists: [].concat(artist), year, cover: null, clip: { kind: 'spotify', uri: title, length: 200 } });
const tracks = n => Array.from({ length: n }, (_, i) => track(`Song ${i}`, `Artist ${i}`, 1960 + i * 3));
const start = (n = 12) => newGame({ names: ['Ann', 'Bo'], tracks: tracks(n), options: {}, now: 2026 });
const fake = (S, n = 0) => S.opts.map((_, i) => i).filter(i => i !== S.real)[n];
// One whole song: the liar claims (the truth or a lie), the music starts, the other says `lie`, and maybe takes the bonus.
const song = (S, truth, lie, bonus) => {
  const liar = S.liar;
  assert.ok(apply(S, liar, { type: 'claim', i: truth ? S.real : fake(S) }));
  assert.ok(apply(S, 0, { type: 'heard', round: S.round }));
  assert.ok(apply(S, 1 - liar, { type: 'say', lie }));
  if (S.phase === 'bonus') assert.ok(apply(S, 1 - liar, { type: 'bonus', i: bonus ? S.real : S.opts.findIndex((_, i) => i !== S.real && i !== S.claim) }));
  const r = S.result; apply(S, 0, { type: 'next' }); return r;
};

test('bluff: the liar gets the real song and two false ones, and only the liar can claim', () => {
  const S = start();
  assert.deepEqual([S.phase, S.liar, S.opts.length, S.goal, S.claim], ['peek', 0, 3, GOAL, -1]);
  assert.deepEqual(S.opts[S.real], { title: 'Song 0', artist: 'Artist 0' });
  assert.equal(new Set(S.opts.map(o => o.title)).size, 3);
  assert.ok(S.opts.every(o => Object.keys(o).join() === 'title,artist'), 'only what is shown is stored');
  assert.equal(apply(S, 1, { type: 'claim', i: S.real }), false, 'the other player cannot claim');
  assert.equal(apply(S, 0, { type: 'claim', i: 5 }), false); assert.equal(apply(S, 0, { type: 'claim' }), false);
  assert.equal(apply(S, 0, { type: 'heard' }), false, 'no music before the claim');
  assert.equal(apply(S, 1, { type: 'say', lie: true }), false); assert.equal(apply(S, 0, { type: 'skip' }), false);
  assert.ok(apply(S, 0, { type: 'claim', i: fake(S) })); assert.equal(S.phase, 'ready');
  assert.equal(apply(S, 0, { type: 'claim', i: S.real }), false, 'said is said');
  assert.equal(apply(S, 1, { type: 'say', lie: true }), false, 'not before the music');
  assert.ok(apply(S, 0, { type: 'heard', round: 0 })); assert.equal(S.phase, 'guess');
  assert.equal(apply(S, 0, { type: 'say', lie: true }), false, 'the liar does not judge');
  assert.equal(apply(S, 1, { type: 'say' }), false); assert.equal(apply(S, 2, { type: 'say', lie: true }), false);
  assert.equal(JSON.stringify(S), JSON.stringify(structuredClone(S)), 'the state is plain data');
  assert.ok(S.from >= 40 && S.from <= 175 - CLIP, `the clip starts in the middle (${S.from})`);
});

test('bluff: the four ways a song can end, and who lies next', () => {
  const S = start();
  let r = song(S, true, false);                                   // Ann told the truth and Bo believed her
  assert.deepEqual([r.kind, r.got, S.scores, S.liar, S.round], ['trusted', [0, 2], [0, 2], 1, 1]);
  r = song(S, true, true);                                        // Bo told the truth and Ann said Lie
  assert.deepEqual([r.kind, r.got, S.scores, S.liar], ['doubted', [0, 2], [0, 4], 0]);
  r = song(S, false, false);                                      // Ann lied and Bo believed it
  assert.deepEqual([r.kind, r.got, S.scores, S.liar], ['fooled', [3, 0], [3, 4], 1]);
  r = song(S, false, true, true);                                 // Bo lied, Ann caught it and named the song
  assert.deepEqual([r.kind, r.got, r.bonus, S.scores], ['caught', [3, 0], true, [6, 4]]);
  r = song(S, false, true, false);                                // Ann lied, Bo caught it but picked the wrong one
  assert.deepEqual([r.kind, r.got, r.bonus, S.scores], ['caught', [0, 2], false, [6, 6]]);
  assert.deepEqual(S.log.map(s => s.note), ['truth', 'truth, not believed', 'lie believed', 'lie caught', 'lie caught']);
  assert.deepEqual(S.log[3], { title: 'Song 3', artist: 'Artist 3', year: 1969, note: 'lie caught', marks: [3, 0] });
});

test('bluff: the bonus is between the two songs that were not claimed', () => {
  const S = start();
  apply(S, 0, { type: 'claim', i: fake(S) }); apply(S, 0, { type: 'heard' });
  assert.ok(apply(S, 1, { type: 'say', lie: true }));
  assert.deepEqual([S.phase, S.scores], ['bonus', [0, 2]]);
  assert.equal(apply(S, 1, { type: 'say', lie: true }), false, 'a second tap');
  assert.equal(apply(S, 1, { type: 'bonus', i: S.claim }), false, 'the lie is not a choice');
  assert.equal(apply(S, 0, { type: 'bonus', i: S.real }), false, 'the liar does not take it');
  assert.equal(apply(S, 0, { type: 'skip' }), false); assert.equal(apply(S, 0, { type: 'next' }), false);
  assert.ok(apply(S, 1, { type: 'bonus', i: S.real }));
  assert.deepEqual([S.phase, S.scores, S.result.bonus], ['reveal', [0, 3], true]);
  assert.equal(apply(S, 1, { type: 'bonus', i: S.real }), false);
});

test('bluff: first to ten wins, at the end of the song', () => {
  // Ann fools Bo for 3, then sees that Bo tells the truth for 2: five a pair.
  const T = start(20); song(T, false, false); song(T, true, false); song(T, false, false);
  assert.deepEqual([T.scores, T.phase], [[8, 0], 'peek']);
  song(T, true, false);
  assert.deepEqual([T.scores, T.phase, winner(T)], [[10, 0], 'over', 0]);
  assert.equal(apply(T, 0, { type: 'next' }), false);
  assert.equal(T.log.length, 4);
});

test('bluff: a song that will not play is skipped, scores nothing, and the same player lies again', () => {
  const S = start();
  apply(S, 0, { type: 'claim', i: S.real });
  assert.ok(apply(S, 0, { type: 'skip' }));
  assert.deepEqual([S.phase, S.result.kind, S.scores, S.log[0].note, S.log[0].marks], ['reveal', 'skipped', [0, 0], 'skipped', [0, 0]]);
  assert.equal(apply(S, 0, { type: 'skip' }), false);
  apply(S, 0, { type: 'next' }); assert.deepEqual([S.round, S.liar, S.phase], [1, 0, 'peek']);
  apply(S, 0, { type: 'claim', i: S.real }); apply(S, 0, { type: 'heard' });
  assert.equal(apply(S, 0, { type: 'skip' }), false, 'a song that was heard is judged');
});

test('bluff: a late callback or tap for the song before does nothing', () => {
  const S = start();
  song(S, true, false);
  assert.equal(apply(S, 0, { type: 'heard', round: 0 }), false);
  assert.equal(apply(S, 0, { type: 'next' }), false, 'a second tap on Next');
  assert.equal(S.phase, 'peek');
});

test('bluff: when the songs run out the points decide, and even is a tie', () => {
  const S = start(3);
  song(S, true, false); song(S, true, false); song(S, false, false);
  assert.deepEqual([S.phase, S.scores, winner(S), S.log.length], ['over', [5, 2], 0, 3]);
  const T = start(2); song(T, true, false); song(T, true, false);
  assert.deepEqual([T.phase, T.scores, winner(T)], ['over', [2, 2], -1]);
});

test('bluff: years are stored, also in the song list', () => {
  const S = start();
  song(S, true, false);
  assert.ok(setYear(S, 0, 1955)); assert.equal(S.tracks[0].year, 1955); assert.equal(S.log[0].year, 1955);
  assert.ok(setYear(S, 5, 1999, true)); assert.ok(!setYear(S, 5, 1999)); assert.ok(!setYear(S, 99, 1999));
  assert.deepEqual(S.scores, [0, 2], 'no year changes a result');
});

test('bluff: the truth is not always in the same place, the clip starts in the middle, and the setup', () => {
  assert.equal(new Set(Array.from({ length: 80 }, () => start().real)).size, 3);
  for (const length of [0, 40, 95, 180, 400]) for (const r of [0, .5, .999]) {
    const from = spot({ clip: { kind: 'spotify', length } }, () => r), all = length || 180;
    assert.ok(from >= 0 && from + CLIP <= all, `${from} in a song of ${all}`);
    if (all >= 95) assert.ok(from >= 25, `${from} is past the start`);
  }
  assert.ok(spot({ clip: { kind: 'demo', id: 'x' } }, () => .5) + CLIP <= 60);
  assert.equal(mode.options, undefined, 'nothing to set up');
  assert.ok(songs.min >= 2 && songs.first <= 20);
  const fixed = () => { let n = 1; return newGame({ names: ['A', 'B'], tracks: tracks(8), options: {} }, () => (n = n * 16807 % 2147483647) / 2147483647); };
  assert.deepEqual(fixed().opts, fixed().opts);
});

test('bluff: demo tunes get their false titles from the other demo tunes, and an anime song comes with its show', async () => {
  const { demoTracks } = await import('../public/sound.js');
  const own = new Set(demoTracks().map(t => t.title));
  for (let run = 0; run < 20; run++) {
    const S = newGame({ names: ['Ann', 'Bo'], tracks: demoTracks(), options: {} });
    assert.equal(S.opts.length, 3);
    for (const o of S.opts) assert.ok(own.has(o.title), `${o.title} is a demo tune`);
  }
  const { ANIME } = await import('../public/songs.js');
  const S = newGame({ names: ['Ann', 'Bo'], tracks: ANIME.slice(0, 6).map(s => ({ ...s, cover: null, clip: { kind: 'spotify', uri: s.title } })), options: {} });
  assert.equal(S.opts[S.real].artist, S.tracks[0].anime[0]);
  assert.equal(S.opts.length, 3);
});
