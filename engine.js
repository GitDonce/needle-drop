// The rules. State is plain JSON, so it can be saved, restored and sent between phones.
import { norm, titleForms, titleOk, artistOk, showTitle, secondNames } from './match.js?v=202612222256-2c4352';
import { SONGS, GENRES, ANIME } from './songs.js?v=202612222256-2c4352';

export const LADDERS = { easy: [5, 10, 15, 20, 30], normal: [2, 5, 10, 20, 30], hard: [1, 2, 4, 8, 16] };
export const POINTS = [100, 80, 60, 40, 20];   // for the title, and again for the artist
export const yearPoints = off => off === 0 ? 60 : off <= 1 ? 40 : off <= 3 ? 20 : off <= 5 ? 10 : 0;

// Names a player may mean instead of the right answer.
const LISTED = [...SONGS, ...GENRES.flatMap(g => g.songs)];
const TITLES = [...new Set(LISTED.flatMap(s => titleForms(s.title)))], ARTISTS = [...new Set(LISTED.flatMap(s => s.artists.map(norm)))];
const ANIME_TITLES = [...new Set(ANIME.flatMap(s => titleForms(s.title)))], ANIME_NAMES = ANIME.map(s => s.anime.map(norm));

const freshRound = () => ({
  stage: 0, heard: false, turn: null, tried: [], passed: [false, false], done: [false, false], gone: [false, false],
  got: [{}, {}], years: [null, null], yearPts: [0, 0],
});
const floorDecade = y => Math.floor(y / 10) * 10;

// mode 'shared': one phone and buzzers. mode 'duel': two phones, both guess at every clip length.
// race: one part that plays on, and the first right answer takes the song. No year to guess.
export function newGame({ mode, names, tracks, ladder = 'normal', race = false }) {
  return {
    mode, names, tracks, race, ladder: race ? [30] : LADDERS[ladder], scores: [0, 0], round: 0, phase: 'listen',
    r: freshRound(), seq: 0, last: null, log: [],
    yearMin: Math.min(1950, ...tracks.map(t => floorDecade(t.year))), yearMax: new Date().getFullYear(),
  };
}

const has = (S, p, part) => S.r.got[p][part] !== undefined;
const isOpen = (S, p, part) => S.mode === 'shared' ? !has(S, 0, part) && !has(S, 1, part) : !has(S, p, part);
const complete = (S, p) => !isOpen(S, p, 'title') && !isOpen(S, p, 'artist');
const note = (S, what) => { S.last = { seq: ++S.seq, ...what }; };

const credit = t => [t.anime?.[0], t.artists.join(', ')].filter(Boolean).join(', ');

// The guessing is over: on to the year, or straight to the answer.
function finish(S) {
  S.r.turn = null; S.phase = 'year';
  if (S.race) { S.phase = 'reveal'; scoreYears(S); }
}

// Two phones: whoever has both answers, or gave this song up, is through with it. The other one goes on alone.
const through = (S, p) => complete(S, p) || !!S.r.gone?.[p];

function advance(S) {
  const r = S.r;
  if (r.stage + 1 >= S.ladder.length || (through(S, 0) && through(S, 1))) return finish(S);
  r.stage++; r.heard = false; r.turn = null; r.tried = []; r.passed = [false, false];
  r.done = S.mode === 'duel' ? [through(S, 0), through(S, 1)] : [false, false];
  S.phase = 'listen';
}

// After wrong answers the next, longer part follows. The last part goes on until somebody passes.
const isLast = S => S.r.stage + 1 >= S.ladder.length;
function playOn(S) {
  if (!isLast(S) || (complete(S, 0) && complete(S, 1))) return advance(S);
  S.r.turn = null; S.r.tried = []; S.phase = 'listen';
}

function check(S, p, a) {
  const t = S.tracks[S.round], hits = [], pts = POINTS[S.r.stage];
  if (isOpen(S, p, 'title') && [t.title, ...(t.alts ?? [])].some(title => titleOk(a.title, title, t.anime ? ANIME_TITLES : TITLES))) hits.push('title');
  // For an anime song the second answer is the show. Its own other names are no other shows.
  const others = t.anime ? ANIME_NAMES.filter(names => !names.includes(norm(t.anime[0]))).flat() : ARTISTS;
  if (isOpen(S, p, 'artist') && artistOk(a.artist, secondNames(t), others)) hits.push('artist');
  for (const h of hits) { S.r.got[p][h] = pts; S.scores[p] += pts; }
  const tried = !!(String(a.title ?? '').trim() || String(a.artist ?? '').trim());
  note(S, { type: hits.length ? 'hit' : tried ? 'miss' : 'pass', p, hits, pts: pts * hits.length });
}

function scoreYears(S) {
  const r = S.r, y = S.tracks[S.round].year;
  for (const p of [0, 1]) {
    S.scores[p] -= r.yearPts[p];
    r.yearPts[p] = r.years[p] === null ? 0 : yearPoints(Math.abs(r.years[p] - y));
    S.scores[p] += r.yearPts[p];
  }
  const t = S.tracks[S.round];
  S.log[S.round] = { title: showTitle(t.title), artist: credit(t), year: y,
    pts: [0, 1].map(p => (r.got[p].title ?? 0) + (r.got[p].artist ?? 0) + r.yearPts[p]) };
}

function nextSong(S) {
  if (S.round + 1 >= S.tracks.length) { S.phase = 'over'; note(S, { type: 'over' }); return; }
  S.round++; S.r = freshRound(); S.phase = 'listen';
}

// Applies one player's action. Returns false if it does not fit the current state (late or double taps).
export function apply(S, p, a) {
  const r = S.r;
  if (a.round !== S.round || (a.stage !== undefined && a.stage !== r.stage)) return false;
  const shared = S.mode === 'shared';
  r.passed ??= [false, false];   // a game saved before passing existed
  switch (a.type) {
    case 'heard':
      if (S.phase !== 'listen' || r.heard) return false;
      r.heard = true; return true;
    case 'buzz':
      if (!shared || S.phase !== 'listen' || !r.heard || r.passed[p]) return false;
      S.phase = 'answer'; r.turn = p; note(S, { type: 'buzz', p }); return true;
    case 'giveup':
      if (!shared) {   // two phones: no more tries at this song, the other one goes on alone
        r.gone ??= [false, false];
        if (S.phase !== 'listen' || r.gone[p] || complete(S, p)) return false;
        r.gone[p] = r.done[p] = r.passed[p] = true;
        if (through(S, 1 - p)) { finish(S); note(S, { type: 'gaveup' }); } else if (r.done[1 - p]) advance(S); else note(S, { type: 'gone', p });
        return true;
      }
      if (S.phase === 'answer') {   // buzzed, but no idea: the other player answers at once
        if (r.turn !== p || r.tried.length) return false;
        r.tried.push(p); r.passed[p] = true;
        if (r.passed[1 - p]) { finish(S); note(S, { type: 'gaveup' }); } else { r.turn = 1 - p; note(S, { type: 'pass', p, hits: [], pts: 0 }); }
        return true;
      }
      if (S.phase !== 'listen' || !r.heard) return false;   // while listening a second tap takes it back
      r.passed[p] = !r.passed[p];
      if (r.passed[0] && r.passed[1]) { finish(S); note(S, { type: 'gaveup' }); }   // nobody knows it: on to the year
      return true;
    case 'timeup':   // one player passed and the other let the time run out: on to the year
      if (!shared || S.phase !== 'listen' || r.passed[0] === r.passed[1]) return false;
      finish(S); note(S, { type: 'gaveup' });
      return true;
    case 'more': {
      if (!shared || S.phase !== 'listen' || !r.heard) return false;
      const { passed } = r;
      advance(S);
      if (S.phase === 'listen') r.passed = passed;   // who passed is out until they take it back
      return true;
    }
    case 'guess':
      if (shared) {
        if (S.phase !== 'answer' || r.turn !== p) return false;
        // Nothing guessed right after a buzz takes the buzz back: the same clip goes on, and both can still buzz.
        if (!r.tried.length && !String(a.title ?? '').trim() && !String(a.artist ?? '').trim()) {
          S.phase = 'listen'; r.turn = null; note(S, { type: 'cancel', p }); return true;
        }
        check(S, p, a); r.tried.push(p);
        if (complete(S, p) || (S.race && S.last.type === 'hit')) finish(S);
        else if (S.race && !r.passed[1 - p]) playOn(S);                           // wrong: the song goes on for both
        else if (!r.tried.includes(1 - p) && !r.passed[1 - p]) r.turn = 1 - p;   // the other player may steal what is left
        else if (r.passed[1 - p]) finish(S);               // nobody is left to guess
        else playOn(S);
      } else {
        if (S.phase !== 'listen' || r.done[p]) return false;
        check(S, p, a); r.passed[p] = S.last.type === 'pass';
        r.done[p] = !isLast(S) || r.passed[p] || complete(S, p) || r.done[1 - p];     // the last part: try again until one of you is done
        if ((r.done[0] && r.done[1]) || (S.race && S.last.type === 'hit')) S.race ? finish(S) : advance(S);
      }
      return true;
    case 'year': {
      const y = Math.round(Number(a.year));
      if (S.phase !== 'year' || r.years[p] !== null || !Number.isFinite(y)) return false;
      r.years[p] = y;
      if (r.years[1 - p] !== null) {
        S.phase = 'reveal'; scoreYears(S); note(S, { type: 'reveal' });
      }
      return true;
    }
    case 'fixYear': {
      const y = Math.round(Number(a.year));
      if (S.phase !== 'reveal' || !(y >= 1000 && y <= S.yearMax)) return false;
      S.tracks[S.round].year = y; scoreYears(S); return true;
    }
    case 'next':
      if (S.phase !== 'reveal') return false;
      nextSong(S); return true;
    case 'drop': {   // on to the next song at once. Points that were won stay
      if (S.phase !== 'listen' && S.phase !== 'year') return false;
      const t = S.tracks[S.round], title = showTitle(t.title), artist = credit(t);
      S.log[S.round] = { title, artist, year: t.year, pts: [0, 1].map(q => (r.got[q].title ?? 0) + (r.got[q].artist ?? 0)), skipped: true };
      note(S, { type: 'drop', p, title, artist });
      nextSong(S); return true;
    }
    case 'skip': {   // the song will not play: nobody keeps points for it
      if (S.phase !== 'listen' || r.heard) return false;
      const t = S.tracks[S.round];
      for (const q of [0, 1]) S.scores[q] -= (r.got[q].title ?? 0) + (r.got[q].artist ?? 0);
      S.log[S.round] = { title: showTitle(t.title), artist: credit(t), year: t.year, pts: [0, 0], skipped: true };
      nextSong(S); return true;
    }
  }
  return false;
}

// A better release year arrived from a lookup. Ignored once the year has been shown.
export function setYear(S, index, year) {
  if (index < S.round || (index === S.round && ['reveal', 'over'].includes(S.phase))) return false;
  S.tracks[index].year = year; S.yearMin = Math.min(S.yearMin, floorDecade(year)); return true;
}

// What a player's screen may know. me = null is the shared phone.
export function viewFor(S, me) {
  const { tracks, ...rest } = structuredClone(S);
  const t = tracks[S.round], shown = S.phase === 'reveal' || S.phase === 'over';
  if (!shown && me !== null && rest.r.years[1 - me] !== null) rest.r.years[1 - me] = 'locked';
  return { ...rest, me, total: tracks.length, clip: t.clip, anime: !!t.anime,
    track: shown ? { title: showTitle(t.title), artists: t.artists, year: t.year, cover: t.cover ?? null, from: t.from ?? null, anime: t.anime?.[0] ?? null } : null };
}
