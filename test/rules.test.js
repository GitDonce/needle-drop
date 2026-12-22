import test from 'node:test';
import assert from 'node:assert/strict';
import { titleOk, artistOk } from '../public/match.js';
import { newGame, apply, viewFor, setYear } from '../public/engine.js';

test('typos and decorations are accepted', () => {
  for (const [g, t] of [
    ['bohemain rapsody', 'Bohemian Rhapsody - Remastered 2011'], ['satisfaction', "(I Can't Get No) Satisfaction - Mono Version"],
    ['i cant get no satisfaction', "(I Can't Get No) Satisfaction"], ['smells like ten spirit', 'Smells Like Teen Spirit'],
    ['dont stop me now', "Don't Stop Me Now"], ['umbrela', 'Umbrella (feat. JAY-Z)'], ['deja vu', 'Déjà Vu'], ['halo', 'Halo'],
    ['wonderwal', 'Wonderwall - Remastered'], ['stairway to heven', 'Stairway to Heaven'], ['1999', '1999'], ['live forever', 'Live Forever'],
    ['fur elise', 'Für Elise'], ['heroes', '"Heroes" - 2017 Remaster'],
  ]) assert.ok(titleOk(g, t), `${g} ~ ${t}`);
  for (const [g, a] of [['beatels', ['The Beatles']], ['rihana', ['Rihanna']], ['beyonce', ['Beyoncé']], ['kesha', ['Ke$ha']], ['pink', ['P!nk']],
    ['jayz', ['Rihanna', 'JAY-Z']], ['micheal jakson', ['Michael Jackson']], ['presly', ['Elvis Presley']], ['guns and roses', ["Guns N' Roses"]],
    ['ac dc', ['AC/DC']], ['simon and garfunkel', ['Simon & Garfunkel']], ['queen and david bowie', ['Queen', 'David Bowie']], ['bob marly', ['Bob Marley & The Wailers']], ['florence', ['Florence + The Machine']]])
    assert.ok(artistOk(g, a), `${g} ~ ${a}`);
});

test('different answers are not typos', () => {
  for (const [g, t] of [['', 'Hello'], ['help', 'Hello'], ['dumb', 'Numb'], ['1979', '1999'], ['yellow', 'Hello'], ['thriller', 'Billie Jean'], ['the', 'The Wall']])
    assert.ok(!titleOk(g, t), `${g} !~ ${t}`);
  for (const [g, a] of [['', ['Queen']], ['prince', ['Queen']], ['u3', ['U2']], ['the', ['The Beatles']], ['oasis', ['Blur']]])
    assert.ok(!artistOk(g, a), `${g} !~ ${a}`);
});

test('another well-known name does not count as a typo', () => {
  const pairs = [['Purple Haze', 'Purple Rain'], ['Love Yourself', 'Lose Yourself'], ['Loser', 'Closer'], ['Take Me Out', 'Wake Me Up']];
  const S = (title, artist) => { const g = newGame({ mode: 'duel', names: ['A', 'B'], tracks: [{ title, artists: [artist], year: 2000, clip: {} }] }); return g; };
  const points = (title, artist, guess) => { const g = S(title, artist); apply(g, 0, { type: 'guess', round: 0, stage: 0, ...guess }); return g.scores[0]; };
  for (const [a, b] of [...pairs, ...pairs.map(p => [...p].reverse())]) assert.equal(points(b, 'Nobody', { title: a }), 0, `${a} is not ${b}`);
  for (const [a, b] of [['Eagles', 'The Beatles'], ['The Beatles', 'Eagles'], ['The Animals', 'Glass Animals']]) assert.equal(points('X', b, { artist: a }), 0, `${a} is not ${b}`);
  assert.equal(points('Purple Rain', 'The Beatles', { title: 'purpel rain', artist: 'beatels' }), 200, 'typos still count');
  assert.equal(points('X', 'Glass Animals', { artist: 'glas animals' }), 100);
});

const T = [{ title: 'Yellow', artists: ['Coldplay'], year: 2000, clip: {} }, { title: 'Halo', artists: ['Beyoncé'], year: 2008, clip: {} }];
const game = mode => newGame({ mode, names: ['A', 'B'], tracks: structuredClone(T) });

test('shared phone: buzz, steal, longer clip, year', () => {
  const S = game('shared'), a = (p, x) => apply(S, p, { round: S.round, ...x });
  assert.equal(a(0, { type: 'buzz' }), false, 'no buzzing before the music');
  a(0, { type: 'heard' }); a(0, { type: 'buzz' });
  assert.equal(a(1, { type: 'buzz' }), false);
  a(0, { type: 'guess', title: 'yelow', artist: 'oasis' });
  assert.deepEqual([S.scores, S.phase, S.r.turn], [[100, 0], 'answer', 1]);
  a(1, { type: 'guess', title: '', artist: 'radiohead' });
  assert.deepEqual([S.phase, S.r.stage], ['listen', 1]);
  a(0, { type: 'heard' }); a(1, { type: 'buzz' }); a(1, { type: 'guess', artist: 'cold play' });
  assert.deepEqual([S.scores, S.phase], [[100, 80], 'year']);
  a(0, { type: 'year', year: 2001 }); a(1, { type: 'year', year: 2000 });
  assert.deepEqual([S.scores, S.phase], [[140, 140], 'reveal']);
  a(0, { type: 'fixYear', year: 2001 });
  assert.deepEqual(S.scores, [160, 120]);
  a(0, { type: 'next' });
  assert.equal(apply(S, 0, { type: 'next', round: 0 }), false, 'a double tap does not skip a song');
  assert.deepEqual([S.round, S.phase], [1, 'listen']);
  for (let i = 0; i < 5; i++) { a(0, { type: 'heard' }); a(0, { type: 'more' }); }
  assert.equal(S.phase, 'year');
  a(0, { type: 'year', year: 1990 }); a(1, { type: 'year', year: 1990 }); a(0, { type: 'next' });
  assert.equal(S.phase, 'over'); assert.equal(S.log.length, 2);
});

test('two phones: both guess per clip and score independently', () => {
  const S = game('duel'), a = (p, x) => apply(S, p, { round: S.round, stage: S.r.stage, ...x });
  a(0, { type: 'guess', title: 'yellow', artist: 'coldplay' });
  assert.equal(S.phase, 'listen');
  assert.equal(a(0, { type: 'guess', title: 'yellow' }), false, 'one try per clip');
  a(1, { type: 'guess', title: 'yellow' });
  assert.deepEqual([S.scores, S.r.stage, S.r.done], [[200, 100], 1, [true, false]]);
  assert.equal(apply(S, 1, { type: 'guess', round: 0, stage: 0, artist: 'coldplay' }), false, 'late message ignored');
  a(1, { type: 'guess', artist: 'coldplay' });
  assert.deepEqual([S.scores, S.phase], [[200, 180], 'year']);
});

test('a song that will not play can be skipped, and its points go too', () => {
  const S = game('shared'), a = (p, x) => apply(S, p, { round: S.round, stage: S.r.stage, ...x });
  a(0, { type: 'heard' });
  assert.equal(a(0, { type: 'skip' }), false, 'it did play');
  a(0, { type: 'buzz' }); a(0, { type: 'guess', title: 'yellow' }); a(1, { type: 'guess' });
  assert.deepEqual([S.scores, S.phase, S.r.stage], [[100, 0], 'listen', 1]);
  assert.equal(a(0, { type: 'skip' }), true);
  assert.deepEqual([S.scores, S.round, S.phase, S.r.heard], [[0, 0], 1, 'listen', false]);
  a(0, { type: 'skip' });
  assert.equal(S.phase, 'over');
  assert.deepEqual(S.log.map(s => [s.title, s.pts, s.skipped]), [['Yellow', [0, 0], true], ['Halo', [0, 0], true]]);
  assert.ok(viewFor(S, null).track);
});

test('the other phone is not sent the answer or the rival year early', () => {
  const S = game('duel');
  const v = viewFor(S, 1);
  assert.equal(v.track, null); assert.ok(!JSON.stringify(v).includes('Coldplay'));
  S.phase = 'year'; apply(S, 0, { type: 'year', round: 0, year: 1987 });
  assert.equal(viewFor(S, 1).r.years[0], 'locked');
  assert.equal(setYear(S, 0, 1999), true); S.phase = 'reveal'; assert.equal(setYear(S, 0, 1998), false);
});

test('shared phone: a buzz can be taken back, by both, and the same clip goes on', () => {
  const S = game('shared'), a = (p, x) => apply(S, p, { round: S.round, ...x });
  a(0, { type: 'heard' });
  for (const p of [0, 1, 0]) {
    a(p, { type: 'buzz' }); assert.equal(a(p, { type: 'guess', title: ' ', artist: '' }), true);
    assert.deepEqual([S.round, S.phase, S.r.stage, S.r.heard, S.r.turn, S.r.tried, S.r.passed, S.last.type], [0, 'listen', 0, true, null, [], [false, false], 'cancel']);
  }
  a(1, { type: 'buzz' }); a(1, { type: 'guess', title: 'yellow' }); assert.equal(S.scores[1], 100, 'worth as much as before');
});

test('shared phone: when both pass it goes on to the year, and points already won stay', () => {
  const S = game('shared'), a = (p, x) => apply(S, p, { round: S.round, ...x });
  assert.equal(a(0, { type: 'giveup' }), false, 'not before the music');
  a(0, { type: 'heard' }); a(0, { type: 'giveup' });
  assert.equal(a(0, { type: 'buzz' }), false, 'a player who passed is out');
  a(0, { type: 'giveup' }); assert.equal(S.r.passed[0], false, 'taken back');
  a(0, { type: 'giveup' }); a(1, { type: 'buzz' }); a(1, { type: 'guess', title: 'wrong' });
  assert.deepEqual([S.round, S.r.stage, S.phase, S.scores], [0, 0, 'year', [0, 0]], 'one pass and one miss: nobody is left');
  a(0, { type: 'year', year: 2000 }); a(1, { type: 'year', year: 1970 }); assert.deepEqual([S.phase, S.scores], ['reveal', [60, 0]]); a(0, { type: 'next' });
  a(0, { type: 'heard' }); a(0, { type: 'buzz' }); a(0, { type: 'guess', title: 'halo' }); a(1, { type: 'guess' });
  assert.deepEqual([S.round, S.r.stage], [1, 1]);
  a(0, { type: 'heard' }); a(0, { type: 'giveup' }); a(1, { type: 'giveup' });
  assert.deepEqual([S.round, S.phase, S.scores], [1, 'year', [160, 0]]);
});

test('shared phone: whoever passed stays out while the song goes on, until they take it back', () => {
  const S = game('shared'), a = (p, x) => apply(S, p, { round: S.round, ...x });
  a(0, { type: 'heard' }); a(1, { type: 'giveup' }); a(0, { type: 'more' }); a(0, { type: 'heard' });
  assert.deepEqual([S.r.stage, S.r.passed, a(1, { type: 'buzz' })], [1, [false, true], false]);
  a(1, { type: 'giveup' }); assert.equal(a(1, { type: 'buzz' }), true); a(1, { type: 'guess', title: 'wrong' }); a(0, { type: 'guess' });
  a(0, { type: 'heard' }); a(1, { type: 'giveup' }); a(0, { type: 'more' }); a(0, { type: 'heard' }); a(0, { type: 'giveup' }); assert.deepEqual([S.last.type, S.phase], ['gaveup', 'year']);
});

test('one pass and no answer in time: on to the year', () => {
  const S = game('shared'), a = (p, x) => apply(S, p, { round: S.round, ...x });
  a(0, { type: 'heard' }); assert.equal(a(1, { type: 'timeup' }), false, 'nobody passed');
  a(0, { type: 'giveup' }); a(0, { type: 'giveup' }); assert.equal(a(1, { type: 'timeup' }), false, 'taken back');
  a(0, { type: 'giveup' }); a(1, { type: 'buzz' }); assert.equal(a(1, { type: 'timeup' }), false, 'someone is answering'); a(1, { type: 'guess' });
  assert.equal(a(1, { type: 'timeup' }), true); assert.deepEqual([S.phase, S.last.type], ['year', 'gaveup']);
});

test('two phones: a pass is known to the other phone, a real guess is not a pass', () => {
  const S = game('duel'), a = (p, x) => apply(S, p, { round: S.round, ...x });
  a(0, { type: 'heard' }); a(0, { type: 'guess', title: '', artist: '' }); assert.deepEqual(viewFor(S, 1).r.passed, [true, false]);
  a(1, { type: 'guess', title: 'nope' }); assert.deepEqual([S.r.stage, S.r.passed], [1, [false, false]]);
  a(1, { type: 'heard' }); a(1, { type: 'guess', title: 'nope' }); assert.deepEqual(viewFor(S, 0).r.passed, [false, false]);
});

test('anime songs: the show is the second answer, under any of its names, and the title in any spelling', () => {
  const tracks = [{ title: 'Gurenge', alts: ['Red Lotus'], artists: ['LiSA'], anime: ['Demon Slayer', 'Kimetsu no Yaiba'], year: 2019, clip: {} }, { title: 'Halo', artists: ['Beyoncé'], year: 2008, clip: {} }];
  const S = newGame({ mode: 'duel', names: ['A', 'B'], tracks, ladder: 'normal' }), a = (p, x) => apply(S, p, { round: S.round, ...x });
  assert.equal(viewFor(S, 1).anime, true); assert.ok(!/Demon|Gurenge|LiSA|Kimetsu/.test(JSON.stringify(viewFor(S, 1))), 'nothing gives it away');
  a(0, { type: 'heard' }); a(0, { type: 'guess', title: 'gurenje', artist: 'LiSA' }); a(1, { type: 'guess', title: 'red lotus', artist: 'kimetsu no yaeba' });
  assert.deepEqual(S.scores, [100, 200], 'the singer is not the show');
  a(0, { type: 'guess', artist: 'demon slayer' }); assert.equal(S.phase, 'year');
  a(0, { type: 'year', year: 2019 }); a(1, { type: 'year', year: 1990 });
  assert.equal(viewFor(S, 1).track.anime, 'Demon Slayer'); assert.equal(S.log[0].artist, 'Demon Slayer, LiSA');
  a(0, { type: 'next' }); assert.equal(viewFor(S, 1).anime, false);
});

test('a remastered song counts with and without the words in brackets', () => {
  const title = 'Running Up That Hill (A Deal with God) - Remastered';
  for (const guess of ['running up that hill', 'Running Up That Hill (A Deal With God)', title, 'runing up that hil a deal with god']) assert.ok(titleOk(guess, title), guess);
  assert.ok(!titleOk('a deal with god', title));
});
