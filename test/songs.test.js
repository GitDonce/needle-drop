import test from 'node:test';
import assert from 'node:assert/strict';
import { ANIME_TOP } from '../public/anime.js';
import { SONGS, GENRES, ANIME, songKey, pickHits, pickYears, pickGenres, pickAnime, mixPools } from '../public/songs.js';
import { titleOk, artistOk } from '../public/match.js';

const decadeOf = s => Math.floor(s.year / 10) * 10;
const countBy = (list, f) => list.reduce((m, x) => ({ ...m, [f(x)]: (m[f(x)] ?? 0) + 1 }), {});
const repeat = fn => { for (let i = 0; i < 200; i++) fn(); };
const DECADES = [1950, 1960, 1970, 1980, 1990, 2000, 2010, 2020];

test('every song is well formed and can be guessed', () => {
  for (const s of SONGS) {
    assert.ok(s.title && s.artists.length && s.artists.every(a => a && a === a.trim()), s.title);
    assert.ok(Number.isInteger(s.year) && s.year >= 1950 && s.year <= 2026, `${s.title} ${s.year}`);
    assert.ok(titleOk(s.title, s.title), s.title);
    for (const a of s.artists) assert.ok(artistOk(a, s.artists), a);
    assert.ok(artistOk(s.artists.join(' and '), s.artists), s.artists.join());
  }
});

test('genre and anime songs are well formed, unique and can be guessed', () => {
  const known = new Map(SONGS.map(s => [songKey(s), s.year]));
  assert.equal(GENRES.length, 12); assert.equal(new Set(GENRES.map(g => g.id)).size, 12);
  for (const list of [...GENRES.map(g => g.songs), ANIME]) {
    assert.ok(list.length >= 30, `${list.length} songs`); assert.equal(new Set(list.map(songKey)).size, list.length, 'no song twice');
    for (const s of list) {
      assert.ok(s.title && s.artists.length && s.artists.every(Boolean) && s.year >= 1950 && s.year <= 2026, JSON.stringify(s));
      assert.ok(titleOk(s.title, s.title) && s.artists.every(a => artistOk(a, s.artists)), s.title);
      if (!s.anime) assert.equal(s.year, known.get(songKey(s)) ?? s.year, `${s.title}: the year differs from the main list`);
      else assert.ok(s.anime.every(a => a && artistOk(a, s.anime)) && s.alts.every(Boolean), s.title);
    }
  }
});

test('genres take turns, avoided songs come last, and nothing comes twice', () => repeat(() => {
  const [a, b] = GENRES, picked = pickGenres(10, [a.id, b.id]), of = g => picked.filter(s => g.songs.includes(s)).length;
  assert.equal(picked.length, 10); assert.equal(new Set(picked.map(songKey)).size, 10); assert.ok(Math.abs(of(a) - of(b)) <= 1, `${of(a)} and ${of(b)}`);
  const old = new Set(a.songs.slice(0, -4).map(songKey)); assert.deepEqual(new Set(pickGenres(4, [a.id], old)), new Set(a.songs.slice(-4)));
  assert.equal(pickAnime(12).length, 12); assert.ok(pickAnime(2000).every(s => s.best) && pickAnime(2000).length > 350); assert.equal(pickAnime(2000, new Set(), true).length, ANIME.length);
  assert.deepEqual(ANIME_TOP.trim().split('\n').filter(name => !ANIME.some(s => s.anime[0] === name)), [], 'every show on the list has a song'); assert.deepEqual(pickGenres(5, []), []);
}));

test('titles and artists match the way Spotify tends to write them', () => {
  for (const [title, artist, ours] of [
    ['Sunflower - Spider-Man: Into the Spider-Verse', 'Post Malone', 'Sunflower (Spider-Man: Into the Spider-Verse)'],
    ['Rock Around The Clock', 'Bill Haley & His Comets', 'Rock Around the Clock'],
    ['Three Little Birds', 'Bob Marley & The Wailers', 'Three Little Birds'],
    ["Rocket Man (I Think It's Going To Be A Long, Long Time)", 'Elton John', 'Rocket Man'],
    ['Stayin\' Alive - From "Saturday Night Fever" Soundtrack', 'Bee Gees', "Stayin' Alive"],
    ['My Heart Will Go On - Love Theme from "Titanic"', 'Céline Dion', 'My Heart Will Go On'],
    ['sunflower', 'post malone', 'Sunflower (Spider-Man: Into the Spider-Verse)'],
  ]) {
    const song = SONGS.find(s => s.title === ours);
    assert.ok(titleOk(title, song.title) || titleOk(song.title, title), title);
    assert.ok(artistOk(artist, song.artists), artist);
  }
});

test('each decade has enough songs and there are about 60 hits', () => {
  const counts = countBy(SONGS.filter(s => !s.hits), decadeOf);
  assert.deepEqual(Object.keys(counts).map(Number), DECADES);
  for (const d of DECADES) assert.ok(counts[d] >= 25 && counts[d] <= 35, `${d}: ${counts[d]}`);
  const hits = SONGS.filter(s => s.hits).length;
  assert.ok(hits >= 55 && hits <= 75, String(hits));
});

test('no duplicates', () => {
  assert.equal(new Set(SONGS.map(songKey)).size, SONGS.length);
});

test('pickHits gives different hits and leaves avoided ones for last', () => {
  const hits = SONGS.filter(s => s.hits);
  repeat(() => {
    const picked = pickHits(15);
    assert.equal(new Set(picked).size, 15);
    assert.ok(picked.every(s => s.hits));
  });
  const first = pickHits(15);
  for (const avoid of [new Set(first), new Set(first.map(songKey))]) {
    const rest = pickHits(hits.length, avoid);
    assert.equal(rest.length, hits.length);
    assert.ok(rest.slice(0, -15).every(s => !first.includes(s)));
  }
  assert.equal(pickHits(1000).length, hits.length);
  assert.deepEqual(pickHits(0), []);
});

test('pickYears is spread evenly, also when only the first few are used', () => {
  repeat(() => {
    const picked = pickYears(20);
    assert.equal(new Set(picked).size, 20);
    for (let k = 1; k <= 20; k++) {
      const counts = countBy(picked.slice(0, k), decadeOf);
      const perDecade = DECADES.map(d => counts[d] ?? 0);
      assert.ok(Math.max(...perDecade) - Math.min(...perDecade) <= 1, `${k}: ${perDecade}`);
    }
  });
});

test('pickYears stays in its range', () => {
  const range = (from, to) => { const y = pickYears(1000, from, to).map(s => s.year); return [Math.min(...y), Math.max(...y)]; };
  assert.deepEqual(range(1980, 1989), [1980, 1989]);
  assert.deepEqual(range(1980, 1980), [1980, 1989]);   // one decade named by its start
  assert.deepEqual(range(1980, 1990), [1980, 1999]);
  assert.deepEqual(range(1950, 2026), [1950, 2026]);
  assert.deepEqual(range(2020, 2020), [2020, 2026]);
  assert.deepEqual(range(1999, 1970), [1970, 1999]);   // swapped by mistake
  assert.equal(pickYears(1000).length, SONGS.length);
  assert.ok(pickYears(15, 1950, 1959).length === 15);
});

test('pickYears repeats an avoided song only when the range is used up', () => {
  const eighties = pickYears(1000, 1980, 1989), played = new Set(eighties.slice(0, -5));
  repeat(() => {
    const picked = pickYears(10, 1980, 1989, played);
    assert.equal(new Set(picked).size, 10);
    assert.ok(picked.slice(0, 5).every(s => !played.has(s)));
    assert.ok(pickYears(5, 1950, 2026, played).every(s => !played.has(s)));
  });
});

test('once a pool is used up, the songs of the latest game still do not come back', () => {
  const play = pick => {
    let used = [], last = [];
    for (let g = 0; g < 20; g++) {
      const now = pick(new Set(used)).map(songKey);
      assert.deepEqual(now.filter(k => last.includes(k)), [], `game ${g + 1}`);
      used = [...used.filter(k => !now.includes(k)), ...now].slice(-150); last = now;
    }
  };
  play(avoid => pickHits(23, avoid).slice(0, 15));
  play(avoid => pickYears(18, 1980, 1989, avoid).slice(0, 10));
});

const track = (title, artist, year = 2000, uri = title) => ({ title, artists: [].concat(artist), year, cover: null, clip: { kind: 'spotify', uri } });
const pool = (name, count) => Array.from({ length: count }, (_, i) => track(`${name} ${i}`, `Artist ${name}`));

test('mixPools starts with shared songs, matched across releases', () => {
  const a = [...pool('anna', 10), track('Heroes - 2017 Remaster', 'David Bowie', 2017, 'a1'), track('Umbrella (feat. JAY-Z)', ['Rihanna', 'JAY-Z'], 2007)];
  const b = [track('"Heroes"', 'David Bowie', 1977, 'b1'), track('Umbrella', 'Rihanna', 2008), ...pool('ben', 10)];
  repeat(() => {
    const mix = mixPools(a, b, 10);
    assert.equal(mix.length, 10);
    assert.deepEqual(mix.map(t => t.from === 'both'), [true, true, ...Array(8).fill(false)]);
    assert.deepEqual(mix.slice(0, 2).map(t => t.year).sort(), [1977, 2007]);
    assert.deepEqual(countBy(mix.slice(2), t => t.from), { 0: 4, 1: 4 });
  });
  assert.equal(a[10].from, undefined);
  assert.equal(a[10].year, 2017);
});

test('mixPools alternates, labels the owner and gives both players the odd song equally often', () => {
  let extraForA = 0;
  const a = pool('anna', 40), b = pool('ben', 6);
  for (let i = 0; i < 2000; i++) {
    const mix = mixPools(a, b, 5);
    for (let k = 1; k < mix.length; k++) assert.notEqual(mix[k].from, mix[k - 1].from);
    for (const t of mix) assert.equal(t.artists[0], t.from === 0 ? 'Artist anna' : 'Artist ben');
    extraForA += mix[0].from === 0;
  }
  assert.ok(extraForA > 850 && extraForA < 1150, String(extraForA));
  assert.ok(new Set(Array.from({ length: 200 }, () => mixPools(a, b, 1)[0].title)).size > 10);
});

test('mixPools takes new songs first and still knows that an old one is shared', () => {
  const both = pool('both', 8), a = [...pool('anna', 50), ...both], b = [...pool('ben', 16), ...both.map(t => ({ ...t, clip: { uri: 'other' } }))];
  repeat(() => {
    const first = mixPools(a, b, 15), avoid = new Set(first.map(songKey)), second = mixPools(a, b, 15, avoid);
    assert.equal(first.filter(t => t.from === 'both').length, 8);
    assert.equal(second.length, 15);
    assert.ok(second.every(t => !avoid.has(songKey(t))), 'ben has enough new songs');
    assert.ok(Math.abs(countBy(second, t => t.from)[0] - 7.5) < 1);
    const all = mixPools(a, b, 100, avoid);
    assert.equal(all.length, 74); assert.ok(all.slice(-8).every(t => t.from === 'both'));
  });
});

test('mixPools falls back to the other list and never repeats a song', () => {
  const a = pool('anna', 20), b = pool('ben', 2);
  assert.deepEqual(countBy(mixPools(a, b, 10), t => t.from), { 0: 8, 1: 2 });
  assert.deepEqual(countBy(mixPools([], b, 10), t => t.from), { 1: 2 });
  assert.deepEqual(countBy(mixPools(a, undefined, 5), t => t.from), { 0: 5 });
  assert.deepEqual(mixPools([], [], 5), []);
  const twice = [track('Halo', 'Beyoncé'), track('Halo - Live', 'Beyonce')];
  assert.equal(mixPools(twice, [], 5).length, 1);
  assert.equal(mixPools(twice, twice, 5).length, 1);
  assert.equal(mixPools([track('Halo', 'Beyoncé')], [track('Halo', 'Depeche Mode')], 5).length, 2);
  assert.equal(mixPools([track('???', '!!!')], [track('+/-', '...')], 5).length, 2);
});

test('pickHits can spread the hits over the decades for the games about years', () => {
  const hits = SONGS.filter(s => s.hits), decades = new Set(hits.map(s => Math.floor(s.year / 10)));
  for (let run = 0; run < 50; run++) {
    const picked = pickHits(12, new Set(), true);
    assert.equal(new Set(picked).size, 12);
    assert.equal(new Set(picked.slice(0, decades.size).map(s => Math.floor(s.year / 10))).size, decades.size, 'the first songs are one from each decade');
  }
  const close = spread => { let n = 0; for (let run = 0; run < 300; run++) { const l = pickHits(12, new Set(), spread); for (let i = 1; i < l.length; i++) if (Math.abs(l[i].year - l[i - 1].year) <= 2) n++; } return n; };
  assert.ok(close(true) * 3 < close(false), 'far fewer neighbours within two years of each other');
  assert.equal(pickHits(1000, new Set(), true).length, hits.length);
  // Songs that were played keep coming last.
  const first = pickHits(15, new Set(), true), rest = pickHits(hits.length, new Set(first), true);
  assert.ok(rest.slice(0, hits.length - 15).every(s => !first.includes(s)));
});
