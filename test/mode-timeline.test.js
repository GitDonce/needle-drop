// Rules of Timeline, without a browser. Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, apply, setYear, options, songs, around, outlook } from '../public/modes/timeline.js';

// Song 0 (1970) is Ann's first card, song 1 (1990) is Bo's. The songs on the table follow in the order of `years`.
const game = (years, goal = 7) => newGame({ names: ['Ann', 'Bo'], now: 2026, options: { goal },
  tracks: [1970, 1990, ...years].map((year, i) => ({ title: `Song ${i}`, artists: [`Artist ${i}`], year, cover: null, clip: { kind: 'demo', id: `t${i}` } })) });
const rowYears = (S, p) => S.rows[p].map(i => S.tracks[i].year);
// The gap in p's row where the song on the table really belongs, or one where it does not.
const rightGap = (S, p) => { const y = S.tracks[S.round].year, row = rowYears(S, p); let g = 0; while (g < row.length && row[g] < y) g++; return g; };
const wrongGap = (S, p) => { const y = S.tracks[S.round].year, row = rowYears(S, p); return row[0] < y ? 0 : row.length; };
const place = (S, gap) => { apply(S, S.turn, { type: 'heard', round: S.round }); assert.ok(apply(S, S.turn, { type: 'place', gap })); assert.equal(S.phase, 'check'); assert.ok(apply(S, S.turn, { type: 'judge', round: S.round })); };
const next = S => assert.ok(apply(S, 0, { type: 'next' }));
const plain = S => assert.deepEqual(JSON.parse(JSON.stringify(S)), S, 'the state is plain data');

test('timeline: both start with one card, and a song can only be placed by whose turn it is, once it was heard', () => {
  const S = game([1980, 2000]);
  assert.deepEqual(S.rows, [[0], [1]]); assert.equal(S.round, 2); assert.equal(S.turn, 0); assert.equal(S.phase, 'listen');
  assert.ok(!apply(S, 0, { type: 'place', gap: 1 }), 'not before the music');
  assert.ok(!apply(S, 0, { type: 'pass' }), 'no pass before the music either');
  assert.ok(apply(S, 0, { type: 'heard', round: 2 })); assert.ok(!apply(S, 0, { type: 'heard', round: 2 }));
  assert.ok(!apply(S, 1, { type: 'place', gap: 1 }), 'not the other player');
  for (const gap of [-1, 2, 1.5, undefined, '1']) assert.ok(!apply(S, 0, { type: 'place', gap }), `no gap ${gap}`);
  assert.ok(!apply(S, 0, { type: 'judge', round: 2 }), 'nothing to judge yet');
  assert.ok(apply(S, 0, { type: 'place', gap: 1 }));
  assert.deepEqual(S.guess, { lo: 1970, hi: null }); assert.equal(S.phase, 'check');
  assert.ok(!apply(S, 0, { type: 'place', gap: 0 }), 'locked is locked');
  assert.ok(!apply(S, 0, { type: 'judge', round: 1 }), 'a late callback of the song before does nothing');
  assert.ok(apply(S, 0, { type: 'judge', round: 2 }));
  assert.equal(S.phase, 'reveal'); assert.equal(S.owner, 0); assert.deepEqual(rowYears(S, 0), [1970, 1980]);
  assert.ok(!apply(S, 1, { type: 'steal', gap: 0 }), 'nothing to steal');
  next(S);
  assert.equal(S.round, 3); assert.equal(S.turn, 1); assert.equal(S.phase, 'listen'); assert.equal(S.heard, false); assert.deepEqual(S.turns, [1, 0]);
  plain(S);
});

test('timeline: a wrong place lets the other player steal it into their own row, or leave it', () => {
  const S = game([1980, 1985, 1960, 2001]);
  place(S, 0);                                                    // Ann says before 1970
  assert.equal(S.phase, 'steal'); assert.equal(S.owner, null); assert.deepEqual(rowYears(S, 0), [1970]);
  assert.ok(!apply(S, 0, { type: 'steal', gap: 0 }), 'not into your own row again');
  assert.ok(!apply(S, 1, { type: 'steal', gap: 2 })); assert.ok(!apply(S, 0, { type: 'next' }));
  assert.ok(apply(S, 1, { type: 'steal', gap: 0 }));             // Bo: before 1990
  assert.equal(S.phase, 'reveal'); assert.equal(S.owner, 1); assert.deepEqual(rowYears(S, 1), [1980, 1990]);
  next(S); assert.equal(S.turn, 1, 'stealing does not cost Bo his turn');
  place(S, 2);                                                    // Bo puts 1985 after 1990
  assert.equal(S.phase, 'steal');
  assert.ok(apply(S, 0, { type: 'steal', gap: 0 }));             // Ann: before 1970, wrong as well
  assert.equal(S.phase, 'reveal'); assert.equal(S.owner, null); assert.deepEqual(S.rows, [[0], [2, 1]]);
  next(S);
  place(S, 1); assert.equal(S.phase, 'steal');                    // Ann puts 1960 after 1970
  assert.ok(apply(S, 1, { type: 'nosteal' })); assert.equal(S.phase, 'reveal'); assert.equal(S.owner, null);
  next(S);
  assert.deepEqual(S.done.map(d => d.how), ['stolen', 'missed', 'missed']); assert.deepEqual(S.turns, [2, 1]);
  plain(S);
});

test('timeline: the same year is right on either side', () => {
  for (const gap of [0, 1]) { const S = game([1970, 1999]); place(S, gap); assert.equal(S.owner, 0, `gap ${gap}`); assert.deepEqual(rowYears(S, 0), [1970, 1970]); }
  const S = game([1975, 1975, 1975]);
  place(S, 1); next(S); place(S, 0); next(S);                    // Ann 1970 1975, Bo 1975 1990
  for (const gap of [1, 2]) { const T = structuredClone(S); place(T, gap); assert.equal(T.owner, 0, `next to 1975, gap ${gap}`); }
  const T = structuredClone(S); place(T, 0); assert.equal(T.phase, 'steal');
  assert.deepEqual(around(S, 0, 0), { lo: null, hi: 1970 }); assert.deepEqual(around(S, 0, 1), { lo: 1970, hi: 1975 }); assert.deepEqual(around(S, 0, 2), { lo: 1975, hi: null });
});

test('timeline: a pass offers the song to the other player, two passes skip it, and a song that will not play costs no turn', () => {
  const S = game([1980, 1981, 1982, 1983]);
  apply(S, 0, { type: 'heard' });
  assert.ok(!apply(S, 1, { type: 'pass' })); assert.ok(apply(S, 0, { type: 'pass' }));
  assert.equal(S.phase, 'steal'); assert.equal(S.guess, 'pass');
  assert.ok(apply(S, 1, { type: 'nosteal' })); assert.equal(S.phase, 'reveal'); assert.equal(S.owner, null);
  next(S); assert.equal(S.turn, 1); assert.equal(S.done[0].how, 'passed'); assert.deepEqual(S.rows, [[0], [1]]);
  apply(S, 1, { type: 'heard' }); apply(S, 1, { type: 'pass' });
  assert.ok(apply(S, 0, { type: 'steal', gap: 1 })); assert.equal(S.owner, 0); next(S);
  assert.equal(S.turn, 0); assert.deepEqual(S.turns, [1, 1]);
  assert.ok(!apply(S, 0, { type: 'skip', round: 3 }), 'not for another song');
  assert.ok(apply(S, 0, { type: 'skip' })); assert.equal(S.phase, 'reveal'); assert.equal(S.skipped, true);
  assert.ok(!setYear(S, 4, 1982) && setYear(S, 4, 1950), 'a skipped song only stores its year'); assert.equal(S.owner, null);
  next(S); assert.equal(S.turn, 0, 'Ann gets another song'); assert.deepEqual(S.turns, [1, 1]); assert.equal(S.done[2].how, 'skipped'); assert.equal(S.skipped, false);
  plain(S);
});

test('timeline: the first full row wins, but only after the same number of turns', () => {
  // Ann is right every time and Bo passes: Ann's third card comes in her second turn, and Bo still gets his.
  let S = game([1980, 1981, 1982, 1983, 1984, 1985], 3);
  place(S, rightGap(S, 0)); next(S);
  apply(S, 1, { type: 'heard' }); apply(S, 1, { type: 'pass' }); apply(S, 0, { type: 'nosteal' }); next(S);
  place(S, rightGap(S, 0)); assert.equal(S.rows[0].length, 3); assert.equal(outlook(S).over, false, 'Bo is owed a turn');
  next(S); assert.equal(S.phase, 'listen'); assert.equal(S.turn, 1);
  place(S, wrongGap(S, 1)); assert.equal(S.phase, 'reveal', 'a full row steals no more'); assert.equal(S.owner, null);
  assert.deepEqual(outlook(S), { over: true, win: 0 }); next(S);
  assert.equal(S.phase, 'over'); assert.deepEqual(S.rows.map(r => r.length), [3, 1]); assert.deepEqual(S.turns, [2, 2]);
  assert.ok(!apply(S, 0, { type: 'next' })); assert.ok(!apply(S, 0, { type: 'heard' }));
  plain(S);

  // Both fill their row in the same round: even.
  S = game([1980, 1995, 1981, 1996], 3);
  for (let i = 0; i < 4; i++) { place(S, rightGap(S, S.turn)); next(S); }
  assert.equal(S.phase, 'over'); assert.deepEqual(outlook({ ...S, skipped: true }), { over: true, win: -1 });

  // Bo fills his row by stealing in Ann's turn: he has won at once.
  S = game([1980, 1995], 3);
  place(S, wrongGap(S, 0)); apply(S, 1, { type: 'steal', gap: rightGap(S, 1) }); next(S);
  place(S, rightGap(S, 1)); assert.deepEqual(outlook(S), { over: true, win: 1 }); next(S);
  assert.equal(S.phase, 'over');
  S = game([1980, 1960, 1985], 2);
  place(S, wrongGap(S, 0)); assert.ok(apply(S, 1, { type: 'steal', gap: rightGap(S, 1) }));
  assert.deepEqual(outlook(S), { over: true, win: 1 }, 'Ann had her turn, Bo needs none'); next(S); assert.equal(S.phase, 'over');
});

test('timeline: when the songs run out the game ends with the rows as they are', () => {
  const S = game([1980, 1985]);                                   // the least a game starts with
  place(S, 1); assert.equal(outlook(S).over, false); next(S);
  place(S, 1); assert.equal(S.phase, 'steal'); apply(S, 0, { type: 'nosteal' });
  assert.deepEqual(outlook(S), { over: true, win: 0 }); next(S);
  assert.equal(S.phase, 'over'); assert.deepEqual(S.rows, [[0, 2], [1]]);
  // More songs arrive while the last one is on the table: the game goes on.
  const T = game([1980]); place(T, 1); assert.equal(outlook(T).over, true);
  T.tracks.push({ title: 'Late', artists: ['X'], year: 2001, cover: null, clip: { kind: 'demo', id: 'x' } });
  next(T); assert.equal(T.phase, 'listen'); assert.equal(T.round, 3);
});

test('timeline: a corrected year at the answer judges the song again and moves the card', () => {
  // kept -> wrong: nobody gets it, because the answer is out and a steal would be no guess
  let S = game([1980, 1999]); place(S, 1); assert.equal(S.owner, 0);
  assert.ok(setYear(S, 2, 1969, true)); assert.equal(S.phase, 'reveal'); assert.equal(S.owner, null); assert.deepEqual(S.rows, [[0], [1]]);
  assert.ok(setYear(S, 2, 1970, true)); assert.equal(S.owner, 0, 'and back'); assert.deepEqual(rowYears(S, 0), [1970, 1970]);
  assert.ok(!setYear(S, 2, 1970, true), 'the same year changes nothing'); assert.ok(!setYear(S, 99, 1970, true));
  next(S); assert.equal(S.done[0].how, 'placed');

  // stolen -> the first player was right after all: the card moves over
  S = game([1980, 1999]); place(S, 0); apply(S, 1, { type: 'steal', gap: 0 }); assert.equal(S.owner, 1);
  assert.ok(setYear(S, 2, 1965, true)); assert.equal(S.owner, 0); assert.deepEqual(S.rows, [[2, 0], [1]]);
  assert.ok(setYear(S, 2, 1995, true)); assert.equal(S.owner, null, 'now both were wrong'); assert.deepEqual(S.rows, [[0], [1]]);
  assert.ok(setYear(S, 2, 1985, true)); assert.equal(S.owner, 1); assert.deepEqual(S.rows, [[0], [2, 1]]);

  // while the other player is still deciding about a steal: the card goes back to who was right
  S = game([1980, 1999]); place(S, 0); assert.equal(S.phase, 'steal');
  assert.ok(setYear(S, 2, 1975, false)); assert.equal(S.phase, 'steal', 'still wrong');
  assert.ok(setYear(S, 2, 1968, false)); assert.equal(S.phase, 'reveal'); assert.equal(S.owner, 0); assert.equal(S.steal, null);
  assert.ok(!apply(S, 1, { type: 'steal', gap: 0 }));

  // before the judgement the year is only stored, and the judgement uses it
  S = game([1980, 1999]); apply(S, 0, { type: 'heard' }); assert.ok(setYear(S, 2, 1960, false)); assert.equal(S.phase, 'listen');
  apply(S, 0, { type: 'place', gap: 0 }); assert.ok(setYear(S, 2, 1961, false)); assert.equal(S.phase, 'check');
  apply(S, 0, { type: 'judge' }); assert.equal(S.owner, 0); assert.deepEqual(rowYears(S, 0), [1961, 1970]);
  plain(S);
});

test('timeline: a better year for an older card or a first card sorts the row again, and its owner stays', () => {
  const S = game([1980, 2000, 1975]);
  place(S, 1); next(S); place(S, 1); next(S);                    // Ann 1970 1980, Bo 1990 2000
  assert.ok(setYear(S, 2, 1962, false)); assert.deepEqual(S.rows[0], [2, 0]); assert.equal(S.phase, 'listen');
  assert.ok(setYear(S, 1, 2005, false)); assert.deepEqual(S.rows[1], [3, 1]);
  assert.ok(setYear(S, 4, 1976, false), 'a song still to come'); assert.deepEqual(S.rows, [[2, 0], [3, 1]]);
  place(S, 2); assert.equal(S.owner, 0); assert.deepEqual(rowYears(S, 0), [1962, 1970, 1976]);
});

test('timeline: a whole game to seven cards stays plain data, and the choices are sound', () => {
  const years = Array.from({ length: 40 }, (_, i) => 1950 + (i * 37) % 70), S = game(years, 7);
  let guard = 0;
  while (S.phase !== 'over' && guard++ < 100) {
    const p = S.turn;
    if (p === 0) place(S, rightGap(S, 0)); else { place(S, wrongGap(S, 1)); if (S.phase === 'steal') apply(S, 0, { type: 'steal', gap: wrongGap(S, 0) }); }
    for (const q of [0, 1]) assert.deepEqual(rowYears(S, q), rowYears(S, q).slice().sort((a, b) => a - b), 'rows stay in order');
    next(S);
  }
  assert.equal(S.phase, 'over'); assert.deepEqual(S.rows.map(r => r.length), [7, 1]); assert.deepEqual(S.turns, [6, 6]);
  assert.equal(S.done.length, 12); assert.equal(new Set(S.done.map(d => d.index)).size, 12);
  plain(S);
  assert.ok(options.every(o => o.choices.some(c => c.value === o.default)));
  assert.ok(songs.min >= 4 && songs.first >= songs.min && songs.low < songs.first);
  assert.equal(newGame({ names: ['A', 'B'], tracks: S.tracks, options: { goal: 5 }, now: 2026 }).goal, 5);
});
