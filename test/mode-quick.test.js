// Rules of Quick pick, without a browser. Run with: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import { newGame, apply, setYear, options, songs, distractors, winner, ROLL } from '../public/modes/quick.js';
import { SONGS } from '../public/songs.js';
import { norm, showTitle } from '../public/match.js';

const track = (title, artist, year) => ({ title, artists: [].concat(artist), year, cover: null, clip: { kind: 'spotify', uri: title } });
const tracks = n => Array.from({ length: n }, (_, i) => track(`Song ${i}`, `Artist ${i}`, 1960 + i * 3));
const start = (n = 12, goal = 3) => newGame({ names: ['Ann', 'Bo'], tracks: tracks(n), options: { goal }, now: 2026 });
const wrong = (S, n = 0) => [0, 1, 2, 3].filter(i => i !== S.right)[n];
// One whole song: the music starts, `p` taps the right title, and the next song is put on.
const win = (S, p) => { assert.ok(apply(S, 0, { type: 'heard', round: S.round })); assert.ok(apply(S, p, { type: 'pick', i: S.right })); const r = S.result; apply(S, 0, { type: 'next' }); return r; };

test('quick: four titles with the right one among them, and nothing counts before the music', () => {
  const S = start();
  assert.equal(S.phase, 'ready'); assert.equal(S.opts.length, 4);
  assert.deepEqual(S.opts[S.right], { title: 'Song 0', artist: 'Artist 0' });
  assert.ok(S.opts.every(o => Object.keys(o).join() === 'title,artist'), 'only what is shown is stored');
  assert.equal(apply(S, 0, { type: 'pick', i: S.right }), false, 'not before the music');
  assert.equal(apply(S, 0, { type: 'pass' }), false);
  assert.ok(apply(S, 0, { type: 'heard', round: 0 })); assert.equal(S.phase, 'pick');
  assert.equal(apply(S, 0, { type: 'heard', round: 0 }), false);
  assert.equal(apply(S, 2, { type: 'pick', i: S.right }), false, 'only two players');
  assert.equal(apply(S, 0, { type: 'pick', i: 7 }), false); assert.equal(apply(S, 0, { type: 'pick' }), false);
  assert.equal(JSON.stringify(S), JSON.stringify(structuredClone(S)), 'the state is plain data');
});

test('quick: the first right tap wins the song, and the second one is too late', () => {
  const S = start();
  apply(S, 0, { type: 'heard' });
  assert.ok(apply(S, 1, { type: 'pick', i: S.right }));
  assert.equal(apply(S, 0, { type: 'pick', i: S.right }), false, 'the other finger landed later');
  assert.deepEqual([S.phase, S.result, S.rope, S.won], ['reveal', { by: 1, pull: 1, why: 'won' }, 1, [0, 1]]);
  assert.deepEqual(S.log[0], { title: 'Song 0', artist: 'Artist 0', year: 1960, note: '', marks: [0, 1] });
});

test('quick: a wrong tap locks that player out, strikes the title for both, and the other can still win', () => {
  const S = start();
  apply(S, 0, { type: 'heard' });
  const no = wrong(S);
  assert.ok(apply(S, 0, { type: 'pick', i: no })); assert.equal(S.phase, 'pick'); assert.deepEqual(S.wrong, [no, -1]);
  assert.equal(apply(S, 0, { type: 'pick', i: S.right }), false, 'locked out');
  assert.equal(apply(S, 0, { type: 'pass' }), false, 'nothing left to pass');
  assert.equal(apply(S, 1, { type: 'pick', i: no }), false, 'that title is gone');
  assert.ok(apply(S, 1, { type: 'pick', i: S.right })); assert.equal(S.result.by, 1);
  // Both wrong: nobody, and the rope stays.
  apply(S, 0, { type: 'next' }); apply(S, 0, { type: 'heard' });
  apply(S, 0, { type: 'pick', i: wrong(S, 0) }); apply(S, 1, { type: 'pick', i: wrong(S, 1) });
  assert.deepEqual([S.phase, S.result, S.rope, S.log[1].note, S.log[1].marks], ['reveal', { by: null, pull: 0, why: 'nobody' }, 1, 'nobody', [0, 0]]);
});

test('quick: the third in a row pulls double, a lost song ends the roll, and the rope stops at its end', () => {
  const S = start(12, 6);
  assert.equal(ROLL, 3);
  assert.equal(win(S, 0).pull, 1); assert.equal(win(S, 0).pull, 1, 'two in a row are not a roll yet'); assert.equal(win(S, 0).pull, 2); assert.equal(S.rope, -4);
  assert.equal(win(S, 1).pull, 1, 'the roll starts again for the other player'); assert.equal(S.rope, -3);
  assert.equal(win(S, 0).pull, 1); assert.equal(win(S, 0).pull, 1); assert.equal(S.rope, -5);
  // Nobody gets one: the roll is gone.
  apply(S, 0, { type: 'heard' }); apply(S, 0, { type: 'pass' }); apply(S, 1, { type: 'pick', i: wrong(S) });
  assert.equal(S.result.why, 'nobody'); apply(S, 0, { type: 'next' });
  assert.equal(win(S, 0).pull, 1); assert.equal(S.rope, -6);
  assert.deepEqual([S.phase, S.done, winner(S), S.won], ['over', true, 0, [7, 1]]);
  assert.equal(S.won[1] - S.won[0], S.rope, 'the numbers are the pulls');
  // A double pull one step from the end only moves one step.
  const T = start(12, 3); win(T, 1); win(T, 1); assert.deepEqual([T.rope, T.done, T.phase], [2, false, 'ready']);
  assert.equal(win(T, 1).pull, 1); assert.deepEqual([T.rope, T.done, T.phase, T.won, T.log.at(-1).marks], [3, true, 'over', [0, 3], [0, 1]]);
});

test('quick: no rope on the setup screen is over before each player could have had a song', () => {
  for (const { value } of options[0].choices) {
    const S = start(12, value);
    let n = 0;
    while (S.phase !== 'over') { win(S, 0); n++; }
    assert.ok(n >= 3, `${value} pulls take ${n} songs at the least`);
  }
  assert.deepEqual(options[0].choices.map(c => c.value), [4, 5, 7]); assert.equal(options[0].default, 5);
});

test('quick: two passes skip the song, a pass can be taken back, and a song that will not play can be skipped', () => {
  const S = start(12, 6);
  win(S, 0);                                                   // Ann is on a roll
  apply(S, 0, { type: 'heard' });
  assert.ok(apply(S, 0, { type: 'pass' })); assert.equal(S.phase, 'pick');
  assert.equal(apply(S, 0, { type: 'pick', i: S.right }), false, 'passed is out');
  assert.ok(apply(S, 0, { type: 'pass' })); assert.deepEqual(S.passed, [false, false]);
  apply(S, 0, { type: 'pass' }); assert.ok(apply(S, 1, { type: 'pass' }));
  assert.deepEqual([S.phase, S.result.why, S.rope, S.log[1].note], ['reveal', 'skipped', -1, 'skipped']);
  apply(S, 0, { type: 'next' });
  assert.ok(apply(S, 0, { type: 'skip' }), 'before any sound'); assert.equal(S.result.why, 'skipped');
  assert.equal(apply(S, 0, { type: 'skip' }), false);
  apply(S, 0, { type: 'next' });
  assert.equal(win(S, 0).pull, 1); assert.equal(win(S, 0).pull, 2, 'a skipped song does not end a roll');
});

test('quick: a late callback or tap for the song before does nothing', () => {
  const S = start();
  win(S, 0);
  assert.equal(S.round, 1);
  assert.equal(apply(S, 0, { type: 'heard', round: 0 }), false);
  assert.equal(S.phase, 'ready');
  assert.equal(apply(S, 0, { type: 'next' }), false, 'a second tap on Next');
});

test('quick: when the songs run out the record stays where it is', () => {
  const S = start(3, 6);
  win(S, 0); win(S, 1); win(S, 1);
  assert.deepEqual([S.phase, S.done, S.rope, winner(S), S.log.length], ['over', false, 1, 1, 3]);
  const T = start(2, 6); win(T, 0); win(T, 1);
  assert.deepEqual([T.phase, winner(T)], ['over', -1], 'in the middle is a tie');
  assert.equal(apply(T, 0, { type: 'next' }), false);
});

test('quick: years are stored, also in the song list', () => {
  const S = start();
  win(S, 0);
  assert.ok(setYear(S, 0, 1955)); assert.equal(S.tracks[0].year, 1955); assert.equal(S.log[0].year, 1955);
  assert.ok(setYear(S, 5, 1999, true)); assert.equal(S.tracks[5].year, 1999);
  assert.ok(!setYear(S, 5, 1999)); assert.ok(!setYear(S, 99, 1999));
});

test('quick: the wrong titles are from the same era, never by an artist of the song, never the same title', () => {
  const real = [track('Billie Jean - Remastered 2011', 'Michael Jackson', 1982), track('Under Pressure', ['Queen', 'David Bowie'], 1981),
    track('Hound Dog', 'Elvis Presley', 1956), track('Blinding Lights', 'The Weeknd', 2019), track('Hey Jude', 'The Beatles', 1968)];
  for (let run = 0; run < 40; run++) {
    const S = newGame({ names: ['Ann', 'Bo'], tracks: real, options: { goal: 3 }, now: 2026 });
    for (let i = 0; i < real.length; i++) {
      S.round = i;
      const t = real[i], three = distractors(S, i);
      assert.equal(three.length, 3);
      assert.equal(new Set(three.map(o => norm(o.artist.split(', ')[0]))).size, 3, 'three different artists');
      for (const o of three) {
        const song = [...real, ...SONGS].find(s => showTitle(s.title) === o.title && s.artists.slice(0, 2).join(', ') === o.artist);
        assert.ok(song, `${o.title} is a real song`);
        assert.ok(!song.artists.some(a => t.artists.includes(a)), `${o.title} is not by ${t.artists}`);
        assert.notEqual(norm(o.title), norm(showTitle(t.title)));
        assert.ok(Math.abs(song.year - t.year) <= 8, `${o.title} (${song.year}) is near ${t.year}`);
        assert.ok(!/remaster/i.test(o.title));
      }
    }
  }
  // Another version of the same song, and other songs by the artist, in the pool: never offered.
  const twins = [track('Yesterday', 'The Beatles', 1965), track('Yesterday - Live', 'Some Band', 1965), track('Help!', 'The Beatles', 1965), track('Duet', ['Someone', 'The Beatles'], 1965)];
  for (let run = 0; run < 30; run++) for (const o of distractors({ tracks: twins, round: 0 }, 0)) { assert.notEqual(o.title, 'Yesterday'); assert.ok(!o.artist.includes('Beatles')); }
  // The right title is not always in the same place.
  const places = new Set(Array.from({ length: 60 }, () => start().right));
  assert.equal(places.size, 4);
  // With a fixed chance the deal is the same.
  const fixed = () => { let n = 1; return newGame({ names: ['A', 'B'], tracks: real, options: { goal: 3 } }, () => (n = n * 16807 % 2147483647) / 2147483647); };
  assert.deepEqual(fixed().opts, fixed().opts);
});

test('quick: the choices on the setup screen', () => {
  assert.ok(options.length <= 2 && options.every(o => o.choices.length >= 3 && o.choices.length <= 4 && o.choices.some(c => c.value === o.default)));
  assert.ok(songs.min >= 2 && songs.first <= 20);
});

test('quick: demo tunes get their wrong titles from the other demo tunes, not from pop songs', async () => {
  const { demoTracks } = await import('../public/sound.js');
  const tunes = demoTracks(), own = new Set(tunes.map(t => showTitle(t.title)));
  for (let run = 0; run < 20; run++) {
    const S = newGame({ names: ['Ann', 'Bo'], tracks: demoTracks(), options: { goal: 6 }, now: 2026 });
    for (let i = 0; i < tunes.length; i++) {
      S.round = i;
      const three = distractors(S, i);
      assert.equal(three.length, 3);
      for (const o of three) assert.ok(own.has(o.title), `${o.title} is a demo tune`);
    }
  }
});
