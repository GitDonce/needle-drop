// Rules of Bid, without a browser. Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, apply, setYear, stuck, options, songs, scene, judge, LADDER, POINTS } from '../public/modes/bid.js';

const tracks = n => Array.from({ length: n }, (_, i) => ({ title: ['Yesterday', 'Billie Jean - Remastered 2011', 'Dancing Queen', 'Hey Jude', 'Imagine', 'Waterloo', 'Thriller', 'Help!'][i] ?? `Song ${i}`,
  artists: [['The Beatles', 'Michael Jackson', 'ABBA', 'The Beatles', 'John Lennon', 'ABBA', 'Michael Jackson', 'The Beatles'][i] ?? `Artist ${i}`], year: 1965 + i * 3, cover: null, clip: { kind: 'demo', id: `t${i}` } }));
const start = (n = 8, goal = 10, first = 0) => {
  const S = newGame({ names: ['Ann', 'Bo'], tracks: tracks(n), options: { goal }, now: 2026, rand: () => first ? .9 : .1 });
  assert.ok(apply(S, 0, { type: 'clue', round: 0 }));
  return S;
};
const plain = S => assert.equal(JSON.stringify(S), JSON.stringify(structuredClone(S)), 'the state is plain data');
// From "Prove it" to the typed answer.
const prove = (S, text) => {
  const b = S.bidder;
  assert.ok(apply(S, 1 - b, { type: 'prove' })); assert.equal(S.phase, 'listen');
  assert.ok(apply(S, b, { type: 'heard', round: S.round })); assert.ok(apply(S, b, { type: 'open', round: S.round }));
  assert.equal(S.phase, 'answer');
  assert.ok(apply(S, b, { type: 'answer', text, round: S.round })); assert.equal(S.phase, 'reveal');
};
const next = S => { assert.ok(apply(S, 0, { type: 'next' })); if (S.phase === 'bid') assert.ok(apply(S, 0, { type: 'clue', round: S.round })); };

test('bid: the ladder pays more for fewer seconds', () => {
  assert.deepEqual(LADDER, [10, 7, 5, 3, 2, 1]);
  const worth = LADDER.map(s => POINTS[s]);
  assert.deepEqual(worth, [...worth].sort((a, b) => a - b)); assert.equal(new Set(worth).size, LADDER.length);
  assert.ok(options.every(o => o.choices.some(c => c.value === o.default)));
  assert.ok(songs.min >= 2 && songs.first <= 20);
});

test('bid: nothing can be bid before the clue, and the clue is the decade of the settled year', () => {
  const S = newGame({ names: ['Ann', 'Bo'], tracks: tracks(4), options: { goal: 10 }, now: 2026, rand: () => .1 });
  assert.equal(S.turn, 0); assert.equal(S.decade, null);
  assert.equal(apply(S, 0, { type: 'bid', secs: 5 }), false); assert.equal(apply(S, 0, { type: 'pass' }), false);
  assert.ok(setYear(S, 0, 1959, false), 'a better year may still arrive');
  assert.ok(apply(S, 0, { type: 'clue', round: 0 })); assert.equal(S.decade, 1950);
  assert.equal(apply(S, 0, { type: 'clue', round: 0 }), false, 'only once');
  assert.equal(setYear(S, 0, 1971, false), false, 'the clue is on the table: the year stays');
  assert.equal(S.tracks[0].year, 1959);
  assert.ok(setYear(S, 2, 1999, false), 'a later song can still change'); assert.equal(S.tracks[2].year, 1999);
  assert.equal(newGame({ names: ['Ann', 'Bo'], tracks: tracks(4), options: { goal: 10 }, now: 2026, rand: () => .9 }).turn, 1, 'chance decides who opens');
  plain(S);
});

test('bid: players take turns going lower, and only the other one can say "Prove it"', () => {
  const S = start();
  assert.equal(apply(S, 1, { type: 'bid', secs: 7 }), false, 'not Bo\'s turn');
  assert.equal(apply(S, 0, { type: 'prove' }), false, 'nothing to prove yet');
  assert.equal(apply(S, 0, { type: 'bid', secs: 4 }), false, 'no such rung');
  const before = scene(S);
  assert.ok(apply(S, 0, { type: 'bid', secs: 7 })); assert.deepEqual([S.bid, S.bidder, S.turn], [7, 0, 1]);
  assert.notEqual(scene(S), before, 'every bid is a new scene, so a double tap does not bid twice');
  assert.equal(apply(S, 0, { type: 'bid', secs: 5 }), false, 'Ann cannot outbid herself');
  assert.equal(apply(S, 0, { type: 'prove' }), false, 'nor prove her own bid');
  assert.equal(apply(S, 1, { type: 'pass' }), false, 'no passing once there is a bid');
  assert.equal(apply(S, 1, { type: 'bid', secs: 7 }), false); assert.equal(apply(S, 1, { type: 'bid', secs: 10 }), false, 'only lower');
  assert.ok(apply(S, 1, { type: 'bid', secs: 3 }), 'rungs may be jumped'); assert.deepEqual([S.bid, S.bidder, S.turn], [3, 1, 0]);
  assert.ok(apply(S, 0, { type: 'bid', secs: 1 }));
  assert.equal(apply(S, 1, { type: 'bid', secs: 1 }), false, 'nothing is lower than one second');
  assert.ok(apply(S, 1, { type: 'prove' })); assert.equal(S.phase, 'listen');
  assert.equal(apply(S, 1, { type: 'bid', secs: 1 }), false);
  plain(S);
});

test('bid: right gives the bidder the points of the rung, wrong gives them to the other player', () => {
  const S = start();
  apply(S, 0, { type: 'bid', secs: 5 });
  assert.ok(apply(S, 1, { type: 'prove' }));
  assert.equal(apply(S, 0, { type: 'open', round: 0 }), false, 'not before the clip was heard');
  assert.equal(apply(S, 0, { type: 'answer', text: 'Yesterday' }), false);
  assert.ok(apply(S, 0, { type: 'heard', round: 0 })); assert.equal(apply(S, 0, { type: 'heard', round: 0 }), false);
  assert.ok(apply(S, 0, { type: 'open', round: 0 }));
  assert.equal(apply(S, 1, { type: 'answer', text: 'Yesterday' }), false, 'only the bidder answers');
  assert.equal(apply(S, 0, { type: 'answer', text: 'Yesterday', round: 3 }), false, 'a late timer of another song');
  assert.ok(apply(S, 0, { type: 'answer', text: ' yesterdya ' }), 'typos are fine');
  assert.deepEqual(S.scores, [3, 0]); assert.equal(S.last.kind, 'hit'); assert.equal(S.last.by, 'title');
  assert.deepEqual(S.log[0], { title: 'Yesterday', artist: 'The Beatles', year: 1965, marks: [3, 0], note: 'Ann in 5s' });
  assert.equal(apply(S, 0, { type: 'answer', text: 'Yesterday' }), false, 'once');
  next(S);
  assert.equal(S.turn, 1, 'the other player opens the next song'); assert.equal(S.bid, null); assert.equal(S.last, null);
  apply(S, 1, { type: 'bid', secs: 2 });
  prove(S, 'Thriller');                                  // another song of this game
  assert.deepEqual(S.scores, [8, 0], 'Bo missed at 2s: Ann takes the 5'); assert.equal(S.last.kind, 'miss'); assert.equal(S.last.to, 0);
  assert.equal(S.log[1].title, 'Billie Jean', 'the reissue note is dropped'); assert.equal(S.log[1].note, 'Bo missed at 2s'); assert.deepEqual(S.log[1].marks, [5, 0]);
  next(S);
  apply(S, 0, { type: 'bid', secs: 10 }); prove(S, 'abba');
  assert.equal(S.last.by, 'artist', 'the artist is enough'); assert.deepEqual(S.scores, [9, 0]);
  plain(S);
});

test('bid: no answer and running out of time are misses', () => {
  const S = start();
  apply(S, 0, { type: 'bid', secs: 1 }); prove(S, '');
  assert.deepEqual(S.scores, [0, 6]); assert.equal(S.last.text, '');
  next(S);
  apply(S, 1, { type: 'bid', secs: 3 });
  apply(S, 0, { type: 'prove' }); apply(S, 1, { type: 'heard' }); apply(S, 1, { type: 'open' });
  assert.ok(apply(S, 1, { type: 'answer', text: 'bil', late: true, round: 1 }));
  assert.equal(S.last.late, true); assert.deepEqual(S.scores, [4, 6]);
});

test('bid: judging accepts title or artist, and not a neighbour', () => {
  const S = start();
  assert.equal(judge(S, 'Yesterday'), 'title'); assert.equal(judge(S, 'beatles'), 'artist'); assert.equal(judge(S, 'the beetles'), 'artist');
  assert.equal(judge(S, 'Hey Jude'), null, 'another Beatles song is not this one');
  assert.equal(judge(S, ''), null); assert.equal(judge(S, 'abba'), null);
  S.round = 1;
  assert.equal(judge(S, 'billie jean'), 'title'); assert.equal(judge(S, 'michael jackson'), 'artist'); assert.equal(judge(S, 'jackson'), 'artist');
});

test('bid: two passes skip the song without points, one pass hands the opening over', () => {
  const S = start(8, 10, 1);
  assert.equal(S.turn, 1);
  assert.equal(apply(S, 0, { type: 'pass' }), false, 'not Ann\'s turn');
  assert.ok(apply(S, 1, { type: 'pass' })); assert.equal(S.phase, 'bid'); assert.equal(S.turn, 0);
  assert.ok(apply(S, 0, { type: 'bid', secs: 7 }), 'Ann may still open'); assert.equal(S.turn, 1);
  assert.ok(apply(S, 1, { type: 'bid', secs: 5 }), 'and Bo is back in');
  prove(S, 'the beatles'); assert.deepEqual(S.scores, [0, 3]);
  next(S);
  assert.ok(apply(S, 0, { type: 'pass' })); assert.ok(apply(S, 1, { type: 'pass' }));
  assert.equal(S.phase, 'reveal'); assert.equal(S.last.kind, 'skip'); assert.deepEqual(S.scores, [0, 3]);
  assert.deepEqual(S.log[1].marks, [0, 0]); assert.equal(S.log[1].note, 'skipped'); assert.equal(S.log[1].title, 'Billie Jean');
  plain(S);
});

test('bid: a song that will not play is skipped', () => {
  const S = start();
  { const T = start(); assert.ok(stuck(T) && apply(T, 0, { type: 'skip' }), 'one tap while nobody has bid'); assert.equal(T.last.kind, 'skip'); }
  apply(S, 0, { type: 'bid', secs: 3 }); assert.ok(!stuck(S)); assert.equal(apply(S, 0, { type: 'skip' }), false, 'nobody skips out of a bid'); apply(S, 1, { type: 'prove' });
  assert.ok(apply(S, 0, { type: 'skip' })); assert.equal(S.phase, 'reveal'); assert.equal(S.last.kind, 'skip'); assert.deepEqual(S.scores, [0, 0]);
  assert.equal(S.log.length, 1);
});

test('bid: the first to the goal wins, at the reveal of that song', () => {
  const S = start(8, 10);
  apply(S, 0, { type: 'bid', secs: 1 }); prove(S, 'yesterday'); assert.deepEqual(S.scores, [6, 0]);
  next(S); assert.equal(S.phase, 'bid');
  apply(S, 1, { type: 'bid', secs: 3 }); prove(S, 'no idea'); assert.deepEqual(S.scores, [10, 0]);
  assert.ok(apply(S, 0, { type: 'next' })); assert.equal(S.phase, 'over'); assert.equal(S.round, 1);
  assert.equal(apply(S, 0, { type: 'next' }), false); assert.equal(apply(S, 0, { type: 'bid', secs: 1 }), false);
  assert.equal(S.log.length, 2);
  plain(S);
});

test('bid: the game ends with the standings when the songs run out, and goes on when more arrive', () => {
  const S = start(2, 25);
  apply(S, 0, { type: 'bid', secs: 10 }); prove(S, 'yesterday'); next(S);
  apply(S, 1, { type: 'bid', secs: 10 }); prove(S, 'billie jean');
  assert.deepEqual(S.scores, [1, 1]);
  assert.ok(apply(S, 0, { type: 'next' })); assert.equal(S.phase, 'over', 'a tie is a fine ending');
  const T = start(2, 25);
  apply(T, 0, { type: 'bid', secs: 10 }); prove(T, 'yesterday'); next(T);
  apply(T, 1, { type: 'pass' }); apply(T, 0, { type: 'pass' });
  T.tracks.push(...tracks(4).slice(2));                  // the shell topped up
  next(T); assert.equal(T.phase, 'bid'); assert.equal(T.round, 2); assert.equal(T.turn, 0);
});

test('bid: the year can be corrected at the reveal and afterwards, never while its decade is the clue', () => {
  const S = start();
  apply(S, 0, { type: 'bid', secs: 5 });
  assert.equal(setYear(S, 0, 1970, true), false);
  apply(S, 1, { type: 'prove' }); assert.equal(setYear(S, 0, 1970, false), false);
  apply(S, 0, { type: 'heard' }); apply(S, 0, { type: 'open' }); assert.equal(setYear(S, 0, 1970, false), false);
  apply(S, 0, { type: 'answer', text: 'x' });
  assert.ok(setYear(S, 0, 1964, true)); assert.equal(S.tracks[0].year, 1964); assert.equal(S.log[0].year, 1964);
  assert.deepEqual(S.scores, [0, 3], 'points do not depend on the year');
  next(S);
  assert.ok(setYear(S, 0, 1963, true), 'an earlier song'); assert.equal(S.log[0].year, 1963);
  assert.equal(setYear(S, 99, 1963, true), false);
  plain(S);
});

test('bid: a first release year that comes after the clue is kept and shown with the answer', () => {
  const S = start();                                       // Yesterday, 1965: the clue says 1960s
  apply(S, 0, { type: 'bid', secs: 5 });
  assert.equal(setYear(S, 0, 1958, false), false, 'not now');
  assert.deepEqual([S.tracks[0].year, S.decade, S.late], [1965, 1960, 1958], 'the clue and the year stay, the better year waits');
  plain(S);
  prove(S, 'yesterday');
  assert.deepEqual([S.tracks[0].year, S.log[0].year, S.late, S.decade], [1958, 1958, null, 1960]);
  next(S);
  assert.equal(S.late, null);
  // A skipped song gets it too, and a late year never leaks into the next song.
  apply(S, S.turn, { type: 'bid', secs: 3 }); setYear(S, 1, 1977, false);
  apply(S, S.turn, { type: 'prove' }); assert.ok(apply(S, 0, { type: 'skip' }));
  assert.equal(S.log[1].year, 1977);
  next(S); assert.equal(S.tracks[2].year, 1971); assert.equal(S.late, null);
  plain(S);
});
