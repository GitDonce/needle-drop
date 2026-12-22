// Rules of Together, without a browser. Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import * as team from '../public/modes/team.js';
import { newGame, apply, setYear, songs, yearsFor, isRight, SECS, BOSS, HEARTS, COMBO, BACK, POINTS, FAST } from '../public/modes/team.js';

const track = (title, artist, year) => ({ title, artists: [].concat(artist), year, cover: null, clip: { kind: 'spotify', uri: title } });
const tracks = n => Array.from({ length: n }, (_, i) => track(`Song ${i}`, `Artist ${i}`, 1960 + i * 3));
const start = (n = 30) => newGame({ names: ['Ann', 'Bo'], tracks: tracks(n), options: {}, now: 2026 });
const seeded = (seed = 1) => () => (seed = seed * 16807 % 2147483647) / 2147483647;
const answer = (S, p, ok) => { const i = p === S.titleBy ? S.tright : S.yright; return ok ? i : (i + 1) % 4; };
// One whole song: the music starts, both answer (right or wrong, with `left` seconds on the clock), and the result is returned.
const song = (S, a, b, left = 0) => {
  assert.ok(apply(S, 0, { type: 'heard', round: S.round }));
  assert.ok(apply(S, 0, { type: 'pick', i: answer(S, 0, a), left })); assert.equal(S.phase, 'ask');
  assert.ok(apply(S, 1, { type: 'pick', i: answer(S, 1, b), left })); assert.equal(S.phase, 'reveal');
  return S.result;
};
const next = S => apply(S, 0, { type: 'next' });

test('team: one gets four titles, the other four years, and nothing counts before the music', () => {
  const S = start();
  assert.equal(S.phase, 'ready'); assert.deepEqual([S.hearts, S.combo, S.score, S.secs, S.boss], [HEARTS, 1, 0, SECS, false]);
  assert.equal(S.topts.length, 4); assert.deepEqual(S.topts[S.tright], { title: 'Song 0', artist: 'Artist 0' });
  assert.ok(S.topts.every(o => Object.keys(o).join() === 'title,artist'), 'only what is shown is stored');
  assert.equal(S.yopts.length, 4); assert.equal(S.yopts[S.yright], 1960);
  assert.equal(apply(S, 0, { type: 'pick', i: 0, left: 5 }), false, 'not before the music');
  assert.equal(apply(S, 0, { type: 'time', round: 0 }), false);
  assert.ok(apply(S, 0, { type: 'heard', round: 0 })); assert.equal(S.phase, 'ask');
  assert.equal(apply(S, 0, { type: 'heard', round: 0 }), false);
  assert.equal(apply(S, 2, { type: 'pick', i: 0 }), false, 'only two players');
  assert.equal(apply(S, 0, { type: 'pick', i: 4 }), false); assert.equal(apply(S, 0, { type: 'pick' }), false); assert.equal(apply(S, 0, { type: 'pick', i: -1 }), false);
  assert.equal(apply(S, 0, { type: 'skip' }), false, 'a song that plays cannot be skipped');
  assert.equal(JSON.stringify(S), JSON.stringify(structuredClone(S)), 'the state is plain data');
  assert.deepEqual(JSON.parse(JSON.stringify(S)), S);
});

test('team: the questions swap after every song, and who starts with the song is chance', () => {
  const S = start();
  const first = S.titleBy;
  song(S, true, true); next(S); assert.equal(S.titleBy, 1 - first);
  song(S, true, true); next(S); assert.equal(S.titleBy, first);
  assert.equal(new Set(Array.from({ length: 40 }, () => start().titleBy)).size, 2);
  const fixed = () => newGame({ names: ['A', 'B'], tracks: tracks(8), options: {}, now: 2026 }, seeded(7));
  assert.deepEqual(fixed(), fixed(), 'with a fixed chance the deal is the same');
});

test('team: both right scores times the combo, which grows to x5 and no further', () => {
  const S = start();
  const got = [];
  for (let i = 0; i < 4; i++) { got.push(song(S, true, true).points); next(S); }
  assert.deepEqual(got, [200, 400, 600, 800]); assert.equal(S.score, 2000);
  assert.equal(S.boss, true);                                     // song five
  assert.deepEqual([song(S, true, true).points, S.result.mult], [2000, 10], 'the boss doubles: x5 times 2'); next(S);
  assert.deepEqual([song(S, true, true).points, S.result.mult, S.combo], [1000, COMBO, COMBO], 'the combo stops at x5');
  assert.deepEqual([S.streak, S.top, S.got, S.hearts], [6, 6, [6, 6], HEARTS]);
  assert.equal(S.log[1].note, 'both right, x2'); assert.equal(S.log[4].note, 'boss, both right, x10'); assert.equal(S.log[0].note, 'both right');
});

test('team: a fast answer is worth a little more, per player', () => {
  const S = start();
  apply(S, 0, { type: 'heard' });
  apply(S, 0, { type: 'pick', i: answer(S, 0, true), left: SECS }); apply(S, 1, { type: 'pick', i: answer(S, 1, true), left: SECS / 2 });
  assert.equal(S.result.points, POINTS + FAST + POINTS + 30); next(S);
  apply(S, 0, { type: 'heard' });
  apply(S, 0, { type: 'pick', i: answer(S, 0, true), left: 999 }); apply(S, 1, { type: 'pick', i: answer(S, 1, true), left: -4 });
  assert.equal(S.result.points, (POINTS + FAST + POINTS) * 2, 'the clock cannot be cheated');
  assert.ok(FAST < POINTS);
});

test('team: one right scores once and ends the combo, none costs a heart, and the last heart ends the game', () => {
  const S = start();
  song(S, true, true); next(S); song(S, true, true); next(S);
  assert.equal(S.combo, 3);
  const r = song(S, true, false, SECS);
  assert.deepEqual([r.why, r.points, r.mult, r.heart, S.combo, S.streak, S.hearts, S.top], ['one', POINTS + FAST, 1, 0, 1, 0, HEARTS, 2]);
  assert.equal(S.log[2].note, 'only Ann'); assert.deepEqual(S.log[2].marks, [1, 0]); next(S);
  assert.equal(song(S, false, true).why, 'one'); assert.equal(S.log[3].note, 'only Bo'); next(S);
  const score = S.score;
  for (let h = HEARTS - 1; h >= 0; h--) {
    assert.equal(S.done, false);
    const miss = song(S, false, false, SECS);
    assert.deepEqual([miss.why, miss.points, miss.heart, S.hearts, S.done], ['none', 0, -1, h, h === 0]);
    if (h) next(S);
  }
  assert.equal(S.log.at(-1).note, 'a heart lost'); assert.equal(S.log.at(-3).note, 'boss, a heart lost');
  assert.ok(next(S)); assert.deepEqual([S.phase, S.end, S.score], ['over', 'hearts', score]);
  assert.equal(next(S), false); assert.equal(apply(S, 0, { type: 'pick', i: 0 }), false);
});

test('team: when the time is up, no answer is a wrong answer', () => {
  const S = start();
  apply(S, 0, { type: 'heard' });
  assert.ok(apply(S, 1, { type: 'pick', i: answer(S, 1, true), left: 3 }));
  assert.equal(apply(S, 1, { type: 'pick', i: answer(S, 1, false), left: 3 }), false, 'a pick is final, and a double tap counts once');
  assert.equal(apply(S, 0, { type: 'time', round: 9 }), false, 'a timer of another song');
  assert.ok(apply(S, 0, { type: 'time', round: 0 }));
  assert.deepEqual([S.result.why, S.result.right, S.picks, S.hearts], ['one', [false, true], [null, answer(S, 1, true)], HEARTS]);
  assert.equal(apply(S, 0, { type: 'time', round: 0 }), false); assert.equal(apply(S, 0, { type: 'pick', i: 0 }), false, 'too late');
  next(S); apply(S, 0, { type: 'heard' });
  assert.ok(apply(S, 0, { type: 'time', round: 1 })); assert.deepEqual([S.result.why, S.hearts], ['none', HEARTS - 1]);
});

test('team: three songs in a row with both right give a heart back, never more than three', () => {
  const S = start();
  song(S, false, false); next(S);
  assert.equal(S.hearts, 2);
  song(S, true, true); next(S); song(S, true, true); next(S);
  assert.equal(S.hearts, 2);
  assert.equal(song(S, true, true).heart, 1); assert.equal(S.hearts, 3); next(S);
  song(S, true, true); next(S); song(S, true, true); next(S);
  assert.deepEqual([song(S, true, true).heart, S.hearts, S.streak], [0, HEARTS, 6], 'full is full'); next(S);
  assert.equal(BACK, 3);
});

test('team: every fifth song is a boss with half the time, double points also for one right', () => {
  const S = start();
  for (let i = 1; i <= 2 * BOSS; i++) {
    assert.deepEqual([S.boss, S.secs], i % BOSS === 0 ? [true, SECS / 2] : [false, SECS], `song ${i}`);
    const r = song(S, true, false);
    assert.equal(r.points, i % BOSS === 0 ? 2 * POINTS : POINTS);
    next(S);
  }
  // On a boss the whole time is six seconds: a full clock gives the full bonus.
  const T = start(); T.round = BOSS - 2; song(T, true, true); next(T);
  assert.equal(T.boss, true);
  apply(T, 0, { type: 'heard' }); apply(T, 0, { type: 'pick', i: answer(T, 0, true), left: SECS }); apply(T, 1, { type: 'pick', i: answer(T, 1, true), left: SECS / 2 });
  assert.equal(T.lefts[0], SECS / 2); assert.equal(T.result.points, 2 * (POINTS + FAST) * T.result.mult);
});

test('team: a song that will not play is skipped: no points, no heart, and the combo stays', () => {
  const S = start();
  song(S, true, true); next(S);
  assert.ok(apply(S, 0, { type: 'skip' })); assert.equal(apply(S, 0, { type: 'skip' }), false);
  assert.deepEqual([S.phase, S.result.why, S.hearts, S.combo, S.streak, S.log[1].note, S.log[1].points], ['reveal', 'skipped', HEARTS, 2, 1, 'skipped', 0]);
  assert.equal(setYear(S, 1, 1950, true), true); assert.equal(S.result.why, 'skipped', 'a year for a skipped song judges nothing');
  next(S);
  assert.equal(song(S, true, true).mult, 2);
});

test('team: a late tap or timer for the song before does nothing', () => {
  const S = start();
  song(S, true, true); next(S);
  assert.equal(S.round, 1);
  assert.equal(apply(S, 0, { type: 'heard', round: 0 }), false); assert.equal(apply(S, 0, { type: 'time', round: 0 }), false);
  assert.equal(S.phase, 'ready');
  assert.equal(next(S), false, 'a second tap on Next');
});

test('team: when the songs run out the game ends with what the team has', () => {
  const S = start(3);
  song(S, true, true); next(S); song(S, true, false); next(S); song(S, false, false);
  assert.equal(S.done, false);
  assert.ok(next(S)); assert.deepEqual([S.phase, S.end, S.hearts, S.log.length, S.top, S.got], ['over', 'songs', 2, 3, 1, [2, 1]]);
  assert.equal(S.score, 200 + 100);
  assert.equal(JSON.stringify(S), JSON.stringify(structuredClone(S)));
});

test('team: the four years rise, lie clearly apart, further for older songs, and never in the future', () => {
  const spread = year => { let min = 99, max = 0; for (let i = 0; i < 300; i++) { const ys = yearsFor(year, 2026); for (let k = 1; k < 4; k++) { min = Math.min(min, ys[k] - ys[k - 1]); max = Math.max(max, ys[k] - ys[k - 1]); } } return [min, max]; };
  for (const year of [1956, 1969, 1984, 1999, 2010, 2019, 2024, 2026]) {
    const places = new Set();
    for (let i = 0; i < 300; i++) {
      const ys = yearsFor(year, 2026);
      assert.equal(ys.length, 4); assert.ok(ys.includes(year), `${year} is among ${ys}`);
      assert.ok(ys.every((y, k) => !k || y - ys[k - 1] >= 3), `${ys} lie apart`);
      assert.ok(ys.every(y => y <= 2026), `${ys} has no year to come`);
      places.add(ys.indexOf(year));
    }
    if (year <= 2010) assert.equal(places.size, 4, `the right year of ${year} is not always in the same place`);
  }
  assert.deepEqual(spread(2024), [3, 5]); assert.deepEqual(spread(1965), [10, 12]);
  assert.ok(spread(1990)[0] > spread(2015)[0]);
});

test('team: a first release year that comes before the questions are shown deals the years again', () => {
  const S = start();
  assert.ok(setYear(S, 0, 1971, false));
  assert.equal(S.tracks[0].year, 1971); assert.equal(S.yopts[S.yright], 1971);
  assert.equal(setYear(S, 0, 1971, false), false, 'nothing new'); assert.equal(setYear(S, 99, 1971), false);
  assert.ok(setYear(S, 5, 1999, false)); assert.equal(S.tracks[5].year, 1999);        // a song to come: only stored
  assert.equal(S.yopts[S.yright], 1971);
});

test('team: a year that comes while the questions are up moves the right answer to the nearest option', () => {
  const S = newGame({ names: ['Ann', 'Bo'], tracks: [track('Reissue', 'Band', 2011), ...tracks(5)], options: {}, now: 2026 });
  apply(S, 0, { type: 'heard' });
  const shown = [...S.yopts], yp = 1 - S.titleBy, old = S.yright;
  apply(S, yp, { type: 'pick', i: 0, left: 0 });
  assert.ok(setYear(S, 0, shown[0] - 20, false));
  assert.deepEqual(S.yopts, shown, 'what is on the screen does not change'); assert.equal(S.yright, 0); assert.equal(S.phase, 'ask');
  apply(S, S.titleBy, { type: 'pick', i: S.tright, left: 0 });
  assert.deepEqual([S.result.why, S.result.right[yp]], ['both', true]);
  assert.equal(S.log[0].year, shown[0] - 20);
  // One year off stays with the same option.
  const T = start(); apply(T, 0, { type: 'heard' }); const was = T.yright;
  setYear(T, 0, 1961, false); assert.equal(T.yright, was); assert.ok(old >= 0);
});

test('team: "Wrong year?" at the reveal judges the song again, both ways, and nothing counts twice', () => {
  const S = start();
  song(S, true, true); next(S); song(S, true, true); next(S);             // the combo is x3 now, 600 points
  const yp = 1 - S.titleBy, pick = (S.yright + 1) % 4;
  apply(S, 0, { type: 'heard' });
  apply(S, S.titleBy, { type: 'pick', i: S.tright, left: 0 }); apply(S, yp, { type: 'pick', i: pick, left: 0 });
  assert.deepEqual([S.result.why, S.score, S.combo, S.streak, S.got[yp]], ['one', 700, 1, 0, 2]);
  // The players correct the year to the one that was picked: now both were right.
  assert.ok(setYear(S, 2, S.yopts[pick], true));
  assert.deepEqual([S.result.why, S.result.points, S.score, S.combo, S.streak, S.top, S.got, S.hearts], ['both', 600, 1200, 4, 3, 3, [3, 3], HEARTS]);
  assert.equal(S.log.length, 3); assert.deepEqual([S.log[2].year, S.log[2].note, S.log[2].points], [S.yopts[pick], 'both right, x3', 600]);
  // And back: one right again, exactly as before.
  assert.ok(setYear(S, 2, 1966, true));
  assert.deepEqual([S.result.why, S.score, S.combo, S.streak, S.top, S.got[yp]], ['one', 700, 1, 0, 2, 2]);
  // A correction that takes the last heart ends the game, and one that gives it back lets it go on.
  const T = start(); T.hearts = 1;
  const tp = 1 - T.titleBy;
  apply(T, 0, { type: 'heard' }); apply(T, T.titleBy, { type: 'pick', i: (T.tright + 1) % 4 }); apply(T, tp, { type: 'pick', i: T.yright });
  assert.deepEqual([T.result.why, T.done, T.hearts], ['one', false, 1]);
  setYear(T, 0, T.yopts[(T.yright + 1) % 4], true); assert.deepEqual([T.result.why, T.done, T.hearts], ['none', true, 0]);
  setYear(T, 0, 1960, true); assert.deepEqual([T.result.why, T.done, T.hearts], ['one', false, 1]);
  // A song that is over keeps its points; only the list shows the new year.
  next(T); const score = T.score; assert.ok(setYear(T, 0, 1990, false)); assert.deepEqual([T.score, T.log[0].year], [score, 1990]);
  assert.equal(JSON.stringify(T), JSON.stringify(structuredClone(T)));
});

test('team: isRight reads the pick of each player against their own question', () => {
  const S = start();
  apply(S, 0, { type: 'heard' });
  assert.equal(isRight(S, 0), false, 'no pick yet');
  apply(S, 0, { type: 'pick', i: answer(S, 0, true) }); assert.equal(isRight(S, 0), true);
});

test('team: no setup, and songs for a year game', () => {
  assert.ok(!team.options || team.options.length <= 1);
  assert.ok(songs.min >= 2 && songs.first <= 20 && songs.spread === true);
  for (const name of ['newGame', 'apply', 'setYear', 'screen', 'enter']) assert.equal(typeof team[name], 'function');
  for (const name of ['play', 'pick', 'skip', 'next']) assert.equal(typeof team.actions[name], 'function');
});

test('team: demo tunes and anime songs get four different titles', async () => {
  const { demoTracks } = await import('../public/sound.js');
  const S = newGame({ names: ['Ann', 'Bo'], tracks: demoTracks(), options: {}, now: 2026 });
  for (;;) {
    assert.equal(new Set(S.topts.map(o => o.title)).size, 4);
    song(S, true, true);
    if (S.round + 1 >= S.tracks.length) break;
    next(S);
  }
  next(S); assert.deepEqual([S.phase, S.end, S.log.length], ['over', 'songs', S.tracks.length]);
  const anime = { ...track('Opening', 'Singer', 2015), anime: ['Great Show', 'GS'] };
  const A = newGame({ names: ['Ann', 'Bo'], tracks: [anime, ...tracks(4)], options: {}, now: 2026 });
  assert.equal(A.topts[A.tright].artist, 'Great Show', 'an anime song is shown with its show');
});
