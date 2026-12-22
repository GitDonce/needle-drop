// Rules of Blurry cover, without a browser. Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, apply, setYear, options, songs, points, nextUp, winner, STEPS, STEP_SECS, waiting } from '../public/modes/cover.js';

const track = (title, artist, year, cover = `https://i.scdn.co/image/${title.replace(/\W/g, '')}`) => ({ title, artists: [].concat(artist), year, cover, clip: { kind: 'spotify', uri: title } });
const tracks = (n, bare = []) => Array.from({ length: n }, (_, i) => track(`Song ${i}`, `Artist ${i}`, 1960 + i * 3, bare.includes(i) ? null : undefined));
const start = (n = 12, goal = 10, bare = []) => newGame({ names: ['Ann', 'Bo'], tracks: tracks(n, bare), options: { goal }, now: 2026 });
const wrong = (S, n = 0) => [0, 1, 2, 3].filter(i => i !== S.right && !S.wrong.includes(i))[n];
const hear = S => assert.ok(apply(S, 0, { type: 'heard', round: S.round }));
const sharpen = (S, steps) => { for (let i = 0; i < steps; i++) assert.ok(apply(S, 0, { type: 'step', round: S.round, step: S.step + 1 })); };
// One whole song: it sounds, gets `steps` sharper, `p` slams and picks the right title, and the next song is put on.
const win = (S, p, steps = 0) => { hear(S); sharpen(S, steps); assert.ok(apply(S, p, { type: 'buzz', at: steps * STEP_SECS + 1 })); assert.ok(apply(S, p, { type: 'pick', i: S.right })); const r = S.result; apply(S, 0, { type: 'next' }); return r; };

test('cover: four titles are dealt, and nothing counts before the music', () => {
  const S = start();
  assert.equal(S.phase, 'ready'); assert.equal(S.opts.length, 4); assert.equal(S.drawn, false);
  assert.deepEqual(S.opts[S.right], { title: 'Song 0', artist: 'Artist 0' });
  assert.ok(S.opts.every(o => Object.keys(o).join() === 'title,artist'), 'only what is shown is stored');
  for (const a of [{ type: 'buzz' }, { type: 'pass' }, { type: 'pick', i: S.right }, { type: 'step', step: 1 }, { type: 'next' }]) assert.ok(!apply(S, 0, a), `${a.type} before the music`);
  hear(S); assert.equal(S.phase, 'look');
  assert.ok(!apply(S, 0, { type: 'heard', round: 0 })); assert.ok(!apply(S, 2, { type: 'buzz' }), 'only two players');
  assert.equal(JSON.stringify(S), JSON.stringify(structuredClone(S)), 'the state is plain data');
});

test('cover: the cover gets sharper one step at a time, and an early slam is worth more', () => {
  assert.deepEqual(STEPS, [4, 6, 8, 12, 24]); assert.ok(STEPS.every(n => STEPS.at(-1) % n === 0), 'every step is whole pixels');
  assert.equal(STEPS.length * STEP_SECS, 25);
  assert.deepEqual(STEPS.map((_, i) => points(i)), [5, 4, 3, 2, 1]);
  const S = start(12, 25);
  hear(S);
  assert.ok(!apply(S, 0, { type: 'step', round: 0, step: 2 }), 'never two steps at once');
  sharpen(S, 4); assert.equal(S.step, 4); assert.equal(S.at, 20);
  assert.ok(!apply(S, 0, { type: 'step', round: 0, step: 5 }), 'there is no sixth step');
  assert.ok(apply(S, 1, { type: 'buzz', at: 23.4 })); assert.deepEqual([S.phase, S.by, S.at], ['pick', 1, 23.4]);
  assert.ok(!apply(S, 0, { type: 'step', round: 0, step: 5 }), 'frozen while somebody picks');
  assert.ok(apply(S, 1, { type: 'pick', i: S.right }));
  assert.deepEqual([S.phase, S.result, S.scores], ['reveal', { by: 1, pts: 1, why: 'won' }, [0, 1]]);
  assert.deepEqual(S.log[0], { i: 0, title: 'Song 0', artist: 'Artist 0', year: 1960, note: '', marks: [0, 1] });
  apply(S, 0, { type: 'next' });
  assert.deepEqual([S.round, S.phase, S.step, S.at], [1, 'ready', 0, 0]);
  assert.equal(win(S, 0, 0).pts, 5); assert.equal(win(S, 0, 2).pts, 3); assert.deepEqual(S.scores, [8, 1]);
});

test('cover: the first slam wins, only that player picks, and a second slam does nothing', () => {
  const S = start();
  hear(S);
  assert.ok(apply(S, 0, { type: 'buzz', at: 2 }));
  assert.ok(!apply(S, 1, { type: 'buzz', at: 2 }), 'the other finger landed later');
  assert.ok(!apply(S, 0, { type: 'buzz', at: 2 }), 'a double tap');
  assert.ok(!apply(S, 1, { type: 'pick', i: S.right }), 'not your titles');
  assert.ok(!apply(S, 0, { type: 'pick', i: 9 })); assert.ok(!apply(S, 0, { type: 'pick' })); assert.ok(!apply(S, 0, { type: 'pass' }));
  assert.ok(apply(S, 0, { type: 'pick', i: S.right })); assert.ok(!apply(S, 0, { type: 'pick', i: S.right }), 'counted once');
  assert.deepEqual(S.scores, [5, 0]);
});

test('cover: a wrong title or no title in time locks that player out, and it goes on for the other alone', () => {
  const S = start();
  hear(S);
  apply(S, 0, { type: 'buzz', at: 3 });
  const no = wrong(S);
  assert.ok(apply(S, 0, { type: 'pick', i: no }));
  assert.deepEqual([S.phase, S.out, S.wrong, S.by, S.at], ['look', [true, false], [no], null, 3]);
  assert.ok(!apply(S, 0, { type: 'buzz' }), 'locked out'); assert.ok(!apply(S, 0, { type: 'pass' }), 'nothing left to pass');
  sharpen(S, 1);
  assert.ok(apply(S, 1, { type: 'buzz', at: 6 }));
  assert.ok(!apply(S, 1, { type: 'pick', i: no }), 'that title is gone');
  assert.ok(apply(S, 1, { type: 'pick', i: S.right })); assert.deepEqual([S.result.by, S.result.pts, S.scores], [1, 4, [0, 4]]);
  // Too late: the timer of an earlier slam does nothing, the one of this slam locks out. Then both are out: nobody.
  apply(S, 0, { type: 'next' }); hear(S);
  apply(S, 1, { type: 'buzz', at: 1 });
  assert.ok(!apply(S, 1, { type: 'late', round: 1, buzz: S.buzz - 1 })); assert.ok(!apply(S, 1, { type: 'late', round: 0, buzz: S.buzz }));
  assert.ok(apply(S, 1, { type: 'late', round: 1, buzz: S.buzz })); assert.deepEqual([S.phase, S.out], ['look', [false, true]]);
  assert.ok(!apply(S, 1, { type: 'late', round: 1, buzz: S.buzz }));
  apply(S, 0, { type: 'buzz', at: 4 }); assert.ok(apply(S, 0, { type: 'pick', i: wrong(S) }));
  assert.deepEqual([S.phase, S.result, S.scores, S.log[1].note, S.log[1].marks], ['reveal', { by: null, pts: 0, why: 'nobody' }, [0, 4], 'nobody', [0, 0]]);
});

test('cover: two passes skip the song, a pass can be taken back, the song can run out, and one that will not play can be skipped', () => {
  const S = start();
  hear(S);
  assert.ok(apply(S, 0, { type: 'pass' })); assert.ok(!apply(S, 0, { type: 'buzz' }), 'passed is out');
  assert.ok(apply(S, 0, { type: 'pass' })); assert.deepEqual(S.passed, [false, false]);
  apply(S, 0, { type: 'pass' }); assert.ok(apply(S, 1, { type: 'pass' }));
  assert.deepEqual([S.phase, S.result.why, S.log[0].note, S.scores], ['reveal', 'skipped', 'skipped', [0, 0]]);
  apply(S, 0, { type: 'next' });
  assert.ok(apply(S, 0, { type: 'skip' }), 'before any sound'); assert.equal(S.result.why, 'skipped'); assert.ok(!apply(S, 0, { type: 'skip' }));
  apply(S, 0, { type: 'next' }); hear(S);
  assert.ok(!apply(S, 0, { type: 'end' }), 'the song never ends the round');
  assert.equal(waiting(S), -1); apply(S, 1, { type: 'pass' }); assert.equal(waiting(S), 0, 'one passed: the other gets the clock');
  apply(S, 0, { type: 'buzz' }); assert.equal(waiting(S), -1); apply(S, 0, { type: 'pick', i: wrong(S) }); assert.deepEqual([S.phase, S.result.why], ['reveal', 'nobody']);
  // One is locked out and the other passes: nobody. One passes and the other is too late: nobody as well.
  apply(S, 0, { type: 'next' }); hear(S);
  apply(S, 0, { type: 'buzz' }); apply(S, 0, { type: 'pick', i: wrong(S) }); assert.ok(apply(S, 1, { type: 'pass' }));
  assert.deepEqual([S.phase, S.result.why], ['reveal', 'nobody']);
  apply(S, 0, { type: 'next' }); hear(S);
  apply(S, 0, { type: 'pass' }); apply(S, 1, { type: 'buzz' }); assert.ok(apply(S, 1, { type: 'late', buzz: S.buzz }));
  assert.deepEqual([S.phase, S.result.why], ['reveal', 'nobody']);
});

test('cover: a whole game to every goal on the setup screen, and a late callback does nothing', () => {
  assert.deepEqual(options[0].choices.map(c => c.value), [10, 15, 25]);
  assert.ok(options.length <= 2 && options.every(o => o.choices.length >= 3 && o.choices.length <= 4 && o.choices.some(c => c.value === o.default)));
  assert.ok(songs.min >= 2 && songs.first <= 20);
  for (const { value } of options[0].choices) {
    const S = start(12, value);
    let n = 0;
    while (S.phase !== 'over') { win(S, 1); n++; }
    assert.equal(n, value / 5, `${value} points take ${n} songs at the least`);
    assert.deepEqual([S.done, winner(S), S.scores, S.log.length], [true, 1, [0, value], n]);
    assert.ok(!apply(S, 0, { type: 'next' }));
  }
  const S = start();
  win(S, 0);
  assert.equal(S.round, 1);
  for (const type of ['heard', 'step', 'late', 'nocover']) assert.ok(!apply(S, 0, { type, round: 0, step: 1, buzz: S.buzz }), `${type} for the song before`);
  assert.equal(S.phase, 'ready'); assert.ok(!apply(S, 0, { type: 'next' }), 'a second tap on Next');
});

test('cover: when the songs run out the points decide', () => {
  const S = start(3, 25);
  win(S, 0, 4); win(S, 1, 0); assert.equal(S.phase, 'ready'); win(S, 1, 3);
  assert.deepEqual([S.phase, S.done, S.scores, winner(S), S.log.length], ['over', false, [1, 7], 1, 3]);
  const T = start(3, 25); win(T, 0); win(T, 1); hear(T); apply(T, 0, { type: 'pass' }); apply(T, 1, { type: 'pass' }); apply(T, 0, { type: 'next' });
  assert.deepEqual([T.phase, winner(T)], ['over', -1], 'equal points are a tie');
});

test('cover: songs without a cover are left out without a word, and one whose picture fails as well', () => {
  const S = start(8, 25, [0, 3, 4, 7]);
  assert.deepEqual([S.round, S.drawn, S.art], [1, false, false], 'the first song with a cover');
  assert.equal(S.opts[S.right].title, 'Song 1');
  win(S, 0); assert.equal(S.round, 2); win(S, 0); assert.equal(S.round, 5, 'two without a cover were jumped');
  assert.equal(nextUp(S), 6);
  // The picture of song 5 does not load: song 6 comes, and nothing is written down.
  assert.ok(apply(S, 0, { type: 'nocover', round: 5 }));
  assert.deepEqual([S.round, S.phase, S.fails, S.drawn, S.log.length], [6, 'ready', 1, false, 2]);
  assert.equal(S.opts[S.right].title, 'Song 6');
  hear(S); assert.equal(S.fails, 0, 'a picture that came counts again from zero');
  assert.ok(!apply(S, 0, { type: 'nocover', round: 6 }), 'not once the song plays');
  apply(S, 1, { type: 'buzz' }); apply(S, 1, { type: 'pick', i: S.right });
  assert.ok(apply(S, 0, { type: 'next' })); assert.equal(S.phase, 'over', 'song 7 has no cover: the songs ran out');
  assert.deepEqual(S.log.map(l => l.i), [1, 2, 6]);
  // A year for a song that was played is found by its place in the songs, not in the list.
  assert.ok(setYear(S, 6, 1901)); assert.equal(S.log[2].year, 1901); assert.equal(S.log[1].year, 1966);
  assert.ok(setYear(S, 3, 1902)); assert.equal(S.tracks[3].year, 1902);
  assert.ok(!setYear(S, 3, 1902)); assert.ok(!setYear(S, 99, 1999));
});

test('cover: with fewer than three covers, or when no picture loads at all, the game draws its own and leaves nothing out', () => {
  const S = start(8, 25, [0, 1, 2, 3, 4, 5]);
  assert.deepEqual([S.drawn, S.round, S.art], [true, 0, true]);
  for (let i = 0; i < 8; i++) { assert.equal(S.round, i); assert.equal(S.art, i < 6); if (i < 7) win(S, i % 2, 4); }
  // A real cover that fails in such a game is drawn as well.
  assert.ok(apply(S, 0, { type: 'nocover', round: 7 })); assert.deepEqual([S.round, S.art, S.phase], [7, true, 'ready']);
  assert.ok(!apply(S, 0, { type: 'nocover', round: 7 }), 'a drawn cover cannot fail');
  // Two pictures in a row fail: from now on every cover is drawn, and the song stays.
  const T = start(6, 25);
  assert.ok(apply(T, 0, { type: 'nocover', round: 0 })); assert.deepEqual([T.round, T.drawn], [1, false]);
  assert.ok(apply(T, 0, { type: 'nocover', round: 1 })); assert.deepEqual([T.round, T.drawn, T.art, T.phase], [1, true, true, 'ready']);
  win(T, 0); assert.deepEqual([T.round, T.art], [2, false]);
  // The last song loses its picture: the game ends with what there is.
  const U = start(4, 25); win(U, 0); win(U, 1); win(U, 1);
  assert.ok(apply(U, 0, { type: 'nocover', round: 3 })); assert.deepEqual([U.phase, winner(U)], ['over', 1]);
});

test('cover: the titles are not always in the same place, and a fixed chance deals the same', () => {
  assert.equal(new Set(Array.from({ length: 60 }, () => start().right)).size, 4);
  const fixed = () => { let n = 1; return newGame({ names: ['A', 'B'], tracks: tracks(8), options: { goal: 10 } }, () => (n = n * 16807 % 2147483647) / 2147483647); };
  assert.deepEqual(fixed().opts, fixed().opts);
  const anime = newGame({ names: ['A', 'B'], tracks: [{ ...track('Gurenge', 'LiSA', 2019), anime: ['Demon Slayer'] }, ...tracks(5)], options: { goal: 10 } });
  assert.deepEqual(anime.opts[anime.right], { title: 'Gurenge', artist: 'Demon Slayer' }, 'an anime song comes with its show');
});
