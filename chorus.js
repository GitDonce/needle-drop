// Where a song's chorus starts. The words of a chorus come back, so timed lyrics give it away. The lyrics are only looked
// at, never kept or shown. Without them it is an educated guess from the length of the song.
import { norm, titleForms, titleOk, artistOk, showTitle } from './match.js?v=202612222016-58420b';

const LYRICS = 'https://lrclib.net/api/search', LEAD_IN = .8;

export function chorusIn(lrc, title, length = 0) {
  const lines = String(lrc ?? '').split('\n').flatMap(line => {
    const marks = [...line.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)], words = norm(line.replace(/\[[^\]]*\]/g, ''));
    return words ? marks.map(m => ({ at: Number(m[1]) * 60 + Number(m[2]), words })) : [];
  }).sort((a, b) => a.at - b.at);
  const names = titleForms(title), named = i => names.some(n => ` ${lines[i].words} `.includes(` ${n} `));
  // Choruses come back with small changes, so lines only have to share most of their words.
  const sets = lines.map(l => new Set(l.words.split(' ')));
  const alike = (i, j) => {
    if (!sets[i] || !sets[j]) return false;
    let same = 0;
    for (const w of sets[i]) if (sets[j].has(w)) same++;
    return same / Math.max(sets[i].size, sets[j].size) >= .6;
  };
  const end = Math.max(length || 0, lines.at(-1)?.at ?? 0);
  let best = null;
  for (let i = 0; i < lines.length; i++) {
    // How many lines from here on are sung again later, and how often does that happen?
    let size = 0, times = 0, free = 0;
    for (let j = i + 1; j < lines.length; j++) {
      if (lines[j].at < Math.max(free, lines[i].at + 15) || !alike(i, j)) continue;
      let n = 1;
      while (n < 8 && i + n < j && lines[i + n].at - lines[i + n - 1].at < 14 && alike(i + n, j + n)) n++;
      size = Math.max(size, n); times++; free = lines[j].at + 12;
    }
    if (size < 2) continue;
    let score = Math.min(times, 3);
    for (let k = 0, hit = false; k < size; k++) { score += 1; if (!hit && named(i + k)) { hit = true; score += 3; } }
    // The first chorus is what we want: not a verse that starts the song, and not the repeats near its end.
    const part = lines[i].at / end;
    score *= part < .1 ? .6 : part < .45 ? 1 : part < .6 ? .7 : .4;
    if (!best || score > best.score * 1.05) best = { score, at: lines[i].at };
  }
  return best ? Math.max(0, Math.round((best.at - LEAD_IN) * 10) / 10) : null;
}

// Pop songs usually get there after about a quarter.
export const guessChorus = length => length ? Math.min(Math.max(Math.round(length * .26), 20), 75) : 45;

// Somewhere in the song, but not in the first moments and not in the fade-out.
export function randomSpot(length = 180, random = Math.random()) {
  const low = Math.min(20, length * .15), high = Math.max(low, Math.min(length - 45, length * .8));
  return Math.round(low + (high - low) * random);
}

// Seconds, or null when nobody knows. Never throws.
export async function findChorus({ title, artists, clip }) {
  const shown = showTitle(title), abort = new AbortController(), timer = setTimeout(() => abort.abort(), 8000);
  try {
    const res = await fetch(`${LYRICS}?${new URLSearchParams({ track_name: shown, artist_name: artists[0] })}`, { signal: abort.signal });
    if (!res.ok) return null;
    const off = r => clip.length ? Math.abs(r.duration - clip.length) : 0;
    const found = (await res.json()).filter(r => r?.syncedLyrics && off(r) <= 4 && titleOk(r.trackName, shown) && artistOk(r.artistName, artists))
      .sort((a, b) => off(a) - off(b)).slice(0, 3);
    for (const r of found) {
      const at = chorusIn(r.syncedLyrics, shown, r.duration);
      if (at !== null && (!clip.length || at < clip.length - 20)) return at;
    }
  } catch { /* offline, or no lyrics there */ } finally { clearTimeout(timer); }
  return null;
}
