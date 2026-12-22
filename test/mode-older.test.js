// Rules of Older or newer, without a browser. Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import * as mode from '../public/modes/older.js';
const { newGame, apply, setYear, songs, relation, worth, ends, LIVES, TOP } = mode;

const track = (year, i) => ({ title: `Song ${i} - Remastered 2011`, artists: [`Artist ${i}`, 'Guest'], year, cover: null, clip: { kind: 'demo', id: `t${i}` } });
const start = (years, options = {}) => newGame({ names: ['Ann', 'Bo'], tracks: years.map(track), options, now: 2026 });
const other = c => c === 'older' ? 'newer' : 'older';
const truth = S => relation(S.tracks[S.round].year, S.card);
// Plays the song on the table: `a` and `b` are 'right', 'wrong', 'older' or 'newer'.
function play(S, a, b) {
  const rel = truth(S), say = x => x === 'right' ? (rel === 'same' ? 'older' : rel) : x === 'wrong' ? other(rel) : x;
  assert.ok(apply(S, 0, { type: 'heard', round: S.round }));
  assert.ok(apply(S, 0, { type: 'pick', choice: say(a) }));
  assert.equal(S.phase, 'listen', 'one answer does not end the listening');
  assert.ok(apply(S, 1, { type: 'pick', choice: say(b) }));
  assert.equal(S.phase, 'checking');
  assert.ok(apply(S, 0, { type: 'judge', round: S.round }));
  assert.equal(S.phase, 'reveal');
  return S.result;
}
const plain = S => assert.deepEqual(JSON.parse(JSON.stringify(S)), S, 'the state is plain data');

test('older: the first card is a year in the middle of the songs, never the year of the first song', () => {
  const S = start([1990, 1960, 1970, 1980, 2000]);
  assert.equal(S.card, 1980); assert.equal(S.round, 0); assert.equal(S.phase, 'listen');
  assert.deepEqual(S.lives, [LIVES, LIVES]); assert.equal(LIVES, 3);
  assert.equal(start([1980, 1960, 1970, 1990, 2000]).card, 1979, 'no free point with the first song');
  assert.equal(start([1980, 1960, 1970, 1990, 2000], { lives: 5 }).lives[1], 5);
  assert.ok(songs.min >= 2 && songs.first <= 20 && songs.low < songs.first);
  assert.equal(mode.options, undefined, 'no setup');
  plain(S);
});

test('older: nothing counts before the music, a lock is secret business and can be taken back', () => {
  const S = start([1990, 1960, 1970, 1980, 2000]);
  assert.equal(apply(S, 0, { type: 'pick', choice: 'older' }), false, 'not before the music');
  assert.equal(apply(S, 0, { type: 'pass' }), false);
  assert.equal(apply(S, 0, { type: 'heard', round: 3 }), false, 'a late callback of another song');
  assert.ok(apply(S, 0, { type: 'heard', round: 0 })); assert.equal(apply(S, 0, { type: 'heard', round: 0 }), false);
  assert.equal(apply(S, 0, { type: 'pick', choice: 'same' }), false);
  assert.equal(apply(S, 2, { type: 'pick', choice: 'older' }), false);
  assert.ok(apply(S, 0, { type: 'pick', choice: 'older' }));
  assert.equal(apply(S, 0, { type: 'pick', choice: 'newer' }), false, 'locked is locked');
  assert.equal(apply(S, 1, { type: 'change' }), false);
  assert.ok(apply(S, 0, { type: 'change' })); assert.deepEqual(S.picks, [null, null]);
  assert.ok(apply(S, 0, { type: 'pick', choice: 'newer' }));
  assert.equal(apply(S, 0, { type: 'judge' }), false, 'not before both are in');
  assert.ok(apply(S, 1, { type: 'pick', choice: 'newer' })); assert.equal(S.phase, 'checking');
  assert.equal(apply(S, 0, { type: 'change' }), false, 'too late to change');
  assert.equal(apply(S, 1, { type: 'pass' }), false);
  assert.equal(apply(S, 0, { type: 'judge', round: 1 }), false);
  assert.equal(apply(S, 0, { type: 'next' }), false);
  assert.ok(apply(S, 0, { type: 'judge', round: 0 }));
  assert.equal(apply(S, 0, { type: 'judge', round: 0 }), false, 'judged once');
  assert.deepEqual(S.result.right, [true, true]);
  plain(S);
});

test('older: right scores 1, 2, 3 and so on up to the top, wrong costs a life and the run', () => {
  const S = start([1950, 1960, 1940, 1970, 1930, 1980, 1920, 1990, 1910, 2000, 1900, 2010]);
  const gains = [];
  for (let i = 0; i < 7; i++) { const r = play(S, 'right', i === 3 ? 'wrong' : 'right'); gains.push(r.gain); apply(S, 0, { type: 'next' }); }
  assert.deepEqual(gains.map(g => g[0]), [1, 2, 3, 4, 5, 5, 5]); assert.equal(TOP, 5);
  assert.deepEqual(gains.map(g => g[1]), [1, 2, 3, 0, 1, 2, 3]);
  assert.deepEqual(S.scores, [25, 12]); assert.deepEqual(S.lives, [3, 2]); assert.deepEqual(S.streak, [7, 3]);
  assert.equal(worth(0), 1); assert.equal(worth(9), TOP);
  assert.equal(S.round, 7); assert.equal(S.phase, 'listen');
  assert.deepEqual(S.log[3], { title: 'Song 3', artist: 'Artist 3, Guest', year: 1970, note: 'newer than 1940', marks: ['+4', '0'] });
});

test('older: the song becomes the next card, and the same year is right for both', () => {
  const S = start([1990, 1960, 1960, 1980, 2000]);
  const card = S.card;
  play(S, 'older', 'newer'); assert.deepEqual(S.result.right, [false, true]); assert.equal(S.result.rel, 'newer');
  assert.equal(S.card, card, 'the card stays during the reveal');
  apply(S, 0, { type: 'next' }); assert.equal(S.card, 1990);
  play(S, 'right', 'right'); apply(S, 0, { type: 'next' }); assert.equal(S.card, 1960);
  const r = play(S, 'older', 'newer');
  assert.equal(r.rel, 'same'); assert.deepEqual(r.right, [true, true]); assert.deepEqual(S.lives, [2, 3]);
  assert.equal(S.log[2].note, 'same year as the card');
});

test('older: both pass and the song is skipped, the card stays and nobody loses anything', () => {
  const S = start([1990, 1960, 1970, 1980, 2000]), card = S.card;
  apply(S, 0, { type: 'heard' });
  assert.ok(apply(S, 1, { type: 'pass' })); assert.equal(S.phase, 'listen');
  assert.ok(apply(S, 1, { type: 'pass' })); assert.deepEqual(S.passed, [false, false], 'a pass can be taken back');
  assert.ok(apply(S, 1, { type: 'pass' }));
  assert.ok(apply(S, 0, { type: 'pass' }), 'the other agrees to skip');
  assert.equal(S.phase, 'reveal'); assert.ok(S.result.skipped);
  assert.deepEqual(S.log[0], { title: 'Song 0', artist: 'Artist 0, Guest', year: 1990, note: 'skipped', marks: ['', ''] });
  assert.deepEqual([S.lives, S.scores, S.streak], [[3, 3], [0, 0], [0, 0]]);
  assert.ok(setYear(S, 0, 1991)); assert.equal(S.log[0].year, 1991);
  assert.ok(apply(S, 0, { type: 'next' })); assert.equal(S.card, card); assert.equal(S.round, 1);
  // A pick after a pass takes the pass back.
  apply(S, 0, { type: 'heard' }); apply(S, 0, { type: 'pass' }); assert.ok(apply(S, 0, { type: 'pick', choice: 'older' })); assert.deepEqual(S.passed, [false, false]);
  // The song will not play: it can be skipped without having been heard.
  const T = start([1990, 1960, 1970]);
  assert.ok(apply(T, 0, { type: 'skip' })); assert.equal(T.phase, 'reveal'); assert.equal(apply(T, 0, { type: 'skip' }), false);
  plain(S);
});

test('older: one answers and the other wants to skip: the song is never left hanging', () => {
  const S = start([1990, 1960, 1970, 1980, 2000]);
  apply(S, 0, { type: 'heard' });
  // Bo passes, Ann answers instead: the pass is turned down and Bo is asked again.
  assert.ok(apply(S, 1, { type: 'pass' }));
  assert.ok(apply(S, 0, { type: 'pick', choice: 'newer' }));
  assert.deepEqual([S.phase, S.picks, S.passed], ['listen', ['newer', null], [false, false]]);
  // Once somebody has answered, the other cannot pass any more: only an answer goes on.
  assert.equal(apply(S, 1, { type: 'pass' }), false);
  assert.deepEqual(S.passed, [false, false]);
  assert.ok(apply(S, 1, { type: 'pick', choice: 'older' })); assert.equal(S.phase, 'checking');
  assert.ok(apply(S, 0, { type: 'judge', round: 0 })); assert.equal(S.phase, 'reveal');
  // The one who answered may still give the answer up and pass, as long as the other has not answered.
  const T = start([1990, 1960, 1970, 1980, 2000]);
  apply(T, 0, { type: 'heard' }); apply(T, 0, { type: 'pick', choice: 'older' });
  assert.ok(apply(T, 0, { type: 'pass' })); assert.deepEqual([T.picks, T.passed], [[null, null], [true, false]]);
  assert.ok(apply(T, 1, { type: 'pass' })); assert.ok(T.result.skipped);
});

test('older: whoever loses the last life loses the game, whatever the points', () => {
  const S = start([1950, 1960, 1940, 1970, 1930, 1980, 1920, 1990]);
  play(S, 'right', 'wrong'); apply(S, 0, { type: 'next' });
  play(S, 'right', 'wrong'); assert.equal(ends(S), false); apply(S, 0, { type: 'next' });
  play(S, 'wrong', 'wrong'); assert.deepEqual(S.lives, [2, 0]); assert.ok(ends(S));
  assert.ok(apply(S, 1, { type: 'next' }));
  assert.equal(S.phase, 'over'); assert.equal(S.win, 0); assert.equal(S.why, 'lives'); assert.deepEqual(S.scores, [3, 0]);
  assert.equal(apply(S, 0, { type: 'next' }), false); assert.equal(apply(S, 0, { type: 'pick', choice: 'older' }), false);
  assert.equal(S.log.length, 3);
  plain(S);
  // The one who is out has lost, also with more points: three lives are three lives.
  const T = start([1950, 1960, 1940, 1970, 1930, 1980, 1920, 1990]);
  for (const [a, b] of [['right', 'right'], ['right', 'right'], ['right', 'wrong'], ['wrong', 'right'], ['wrong', 'wrong'], ['wrong', 'right']]) { play(T, a, b); apply(T, 0, { type: 'next' }); }
  assert.deepEqual(T.lives, [0, 1]); assert.deepEqual(T.scores, [6, 5]); assert.deepEqual([T.phase, T.why, T.win], ['over', 'lives', 1]);
  // Both lose the last life on the same song: now the points decide, and equal points are a tie.
  const U = start([1950, 1960, 1940, 1970, 1930, 1980, 1920, 1990]);
  for (const [a, b] of [['right', 'wrong'], ['wrong', 'right'], ['right', 'right'], ['wrong', 'wrong'], ['wrong', 'wrong']]) { play(U, a, b); apply(U, 0, { type: 'next' }); }
  assert.deepEqual([U.lives, U.scores, U.phase, U.win], [[0, 0], [2, 3], 'over', 1]);
  const V = start([1950, 1960, 1940, 1970, 1930, 1980, 1920, 1990]);
  for (let i = 0; i < 3; i++) { play(V, 'wrong', 'wrong'); apply(V, 0, { type: 'next' }); }
  assert.deepEqual([V.lives, V.phase, V.win], [[0, 0], 'over', -1]);
});

test('older: even on points the one with more lives wins, otherwise it is a tie; the songs can run out', () => {
  const S = start([1950, 1960, 1940]);
  play(S, 'right', 'wrong'); apply(S, 0, { type: 'next' });
  play(S, 'wrong', 'right'); apply(S, 0, { type: 'next' });
  play(S, 'wrong', 'wrong'); assert.ok(ends(S), 'the last song'); apply(S, 0, { type: 'next' });
  assert.equal(S.phase, 'over'); assert.equal(S.why, 'songs'); assert.deepEqual(S.scores, [1, 1]); assert.equal(S.win, -1);
  const T = start([1950, 1960, 1940]);
  play(T, 'right', 'wrong'); apply(T, 0, { type: 'next' });
  play(T, 'wrong', 'right'); apply(T, 0, { type: 'next' });
  play(T, 'right', 'wrong'); setYear(T, 2, 1999);                       // now Ann was wrong and Bo right: 1 to 2
  setYear(T, 2, 1940); apply(T, 0, { type: 'next' });
  assert.deepEqual(T.scores, [2, 1]); assert.equal(T.win, 0);
  const U = start([1950, 1960]);
  play(U, 'right', 'right'); apply(U, 0, { type: 'next' }); play(U, 'right', 'wrong'); U.scores = [3, 3]; apply(U, 0, { type: 'next' });
  assert.equal(U.win, 0, 'same points, more lives');
  // New songs arriving (the shell appends them) keep the game going.
  const V = start([1950, 1960]);
  play(V, 'right', 'right'); apply(V, 0, { type: 'next' }); play(V, 'right', 'right'); assert.ok(ends(V));
  V.tracks.push(track(1977, 2)); assert.equal(ends(V), false); apply(V, 0, { type: 'next' }); assert.equal(V.phase, 'listen'); assert.equal(V.round, 2);
});

test('older: a corrected year judges the song on the table again, back and forth', () => {
  const S = start([1950, 1960, 1940, 1970, 1930]);     // the card is 1949
  assert.equal(S.card, 1949);
  play(S, 'right', 'right'); apply(S, 0, { type: 'next' });            // the card is 1950, both on a run of 1
  const r = play(S, 'newer', 'older');                                  // 1960: Ann right (+2), Bo wrong
  assert.deepEqual([S.scores, S.lives, S.streak], [[3, 1], [3, 2], [2, 0]]);
  assert.ok(setYear(S, 1, 1948, true));                                 // in truth older: Bo right (+2), Ann wrong
  assert.deepEqual([S.scores, S.lives, S.streak], [[1, 3], [2, 3], [0, 2]]);
  assert.deepEqual(r.right, [false, true]); assert.ok(r.fixed); assert.equal(r.rel, 'older');
  assert.deepEqual(S.log[1], { title: 'Song 1', artist: 'Artist 1, Guest', year: 1948, note: 'older than 1950', marks: ['0', '+2'] });
  assert.equal(setYear(S, 1, 1948, true), false, 'nothing changed');
  assert.ok(setYear(S, 1, 1950, false));                                // the same year: both right
  assert.deepEqual([S.scores, S.lives, S.streak], [[3, 3], [3, 3], [2, 2]]);
  assert.ok(setYear(S, 1, 1960));
  assert.deepEqual([S.scores, S.lives, S.streak], [[3, 1], [3, 2], [2, 0]]);
  assert.equal(S.log.length, 2);
  // A last life comes back when the year says so, and the game goes on.
  S.result.before.lives = [3, 1]; setYear(S, 1, 1961); assert.equal(S.lives[1], 0); assert.ok(ends(S));
  setYear(S, 1, 1940); assert.equal(S.lives[1], 1); assert.equal(ends(S), false);
  apply(S, 0, { type: 'next' }); assert.equal(S.card, 1940, 'the corrected year is the next card');
  plain(S);
});

test('older: a year that arrives late changes no card on the table and no song that is over', () => {
  const S = start([1950, 1960, 1940, 1970, 1930]);
  play(S, 'right', 'wrong'); apply(S, 0, { type: 'next' });
  const before = JSON.stringify([S.scores, S.lives, S.streak, S.card]);
  assert.ok(setYear(S, 0, 1999)); assert.equal(S.tracks[0].year, 1999); assert.equal(S.log[0].year, 1999);
  assert.equal(JSON.stringify([S.scores, S.lives, S.streak, S.card]), before);
  // A song still to come, and the one playing: only the year is stored, it is judged with it later.
  assert.ok(setYear(S, 3, 1901)); assert.equal(S.tracks[3].year, 1901);
  apply(S, 0, { type: 'heard' }); apply(S, 0, { type: 'pick', choice: 'newer' });
  assert.ok(setYear(S, 1, 1900)); apply(S, 1, { type: 'pick', choice: 'older' });
  assert.ok(setYear(S, 1, 1899)); apply(S, 0, { type: 'judge', round: 1 });
  assert.deepEqual(S.result.right, [false, true]);
  assert.equal(setYear(S, 9, 1980), false); assert.equal(setYear(S, 1, 1899.5), false);
});

test('older: the screen of a locked half does not tell which way, and no song data shows before the reveal', () => {
  const S = start([1950, 1960, 1940, 1970, 1930]);
  S.tracks[0].cover = 'https://covers.example/secret-cover.jpg';
  const html = (parts, ...values) => ({ s: parts.reduce((out, part, i) => out + show(values[i - 1]) + part) });
  const show = v => v && typeof v === 'object' && 's' in v ? v.s : Array.isArray(v) ? v.map(show).join('') : v == null || v === false || v === true ? '' : String(v).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  const none = { s: '' };
  const ctx = { html, state: S, names: S.names, sound: () => ({ playing: true, starting: false }),
    parts: { cover: t => t.cover, upright: none, menu: none, record: () => none, disc: () => none, trouble: () => none, fixYear: () => none, who: (p, score, extra) => html`<i>${score}${extra}</i>`, over: o => html`<main>${o.extra}</main>` } };
  const draw = () => mode.screen(ctx).s;
  const clean = page => { for (const secret of ['Song 0', 'Artist 0', '1950', 'secret-cover']) assert.ok(!page.includes(secret), `${secret} is not on the page`); };
  clean(draw());
  apply(S, 0, { type: 'heard' }); clean(draw());
  const open = draw();
  apply(S, 1, { type: 'pick', choice: 'newer' });
  const far = draw().split('</section>')[0];
  assert.match(far, /Locked/); assert.ok(!/newer|older/i.test(far.replace(/older-[a-z]+|table older/g, '')), 'the locked half names no side');
  clean(draw());
  apply(S, 1, { type: 'change' }); assert.equal(draw(), open, 'after a change of mind the page is as before');
  apply(S, 1, { type: 'pick', choice: 'newer' }); apply(S, 0, { type: 'pick', choice: 'older' });
  const checking = draw(); clean(checking); assert.ok(!/said/.test(checking));
  apply(S, 0, { type: 'judge' });
  const shown = draw();
  for (const text of ['Song 0', 'Artist 0, Guest', '1950', 'secret-cover', 'Ann said <b>older</b>', 'Bo said <b>newer</b>', 'Right', 'Wrong']) assert.ok(shown.includes(text), `${text} at the reveal`);
});
