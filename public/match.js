// Typo-tolerant answer checking. No browser APIs, so tests can import it.
const SPECIAL = { 'ł': 'l', 'ø': 'o', 'ß': 'ss', 'æ': 'ae', 'œ': 'oe', 'đ': 'd', 'ð': 'd', 'þ': 'th', 'ı': 'i' };

export function norm(text) {
  return String(text ?? '').toLowerCase()
    .replace(/[łøßæœđðþı]/g, c => SPECIAL[c])
    .normalize('NFD').replace(/\p{M}/gu, '')
    .replace(/\$/g, 's')                       // Ke$ha, A$AP
    .replace(/(\p{L})!(?=\p{L})/gu, '$1i')    // P!nk
    .replace(/&|\+/g, ' and ')
    .replace(/['’‘`´.]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim().replace(/^(the|a|an) (?=.)/, '');
}

// Edit distance where swapping two neighbouring letters counts as one mistake.
export function distance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}

const allowed = n => n <= 3 ? 0 : n <= 5 ? 1 : n <= 8 ? 2 : n <= 13 ? 3 : Math.floor(n / 4);

const squeeze = s => s.replace(/ /g, '');

// How many mistakes separate a guess from an answer. Infinity when it is no longer a typo.
export const near = (guess, answer) => mistakes(guess, answer);
function mistakes(guess, answer) {
  const g = squeeze(guess), a = squeeze(answer);
  if (!g || !a) return Infinity;
  if (g === a) return 0;
  if (/^\d+$/.test(a)) return Infinity;                 // "1979" is not a typo of "1999"
  if (a.length <= 5 && g[0] !== a[0]) return Infinity;  // "Numb" is not a typo of "Dumb"
  const n = distance(g, a);
  return n <= allowed(a.length) ? n : Infinity;
}

// "Eagles" is two letters away from "Beatles", but whoever types it means the Eagles.
function meansAnother(guess, best, others) {
  if (!best) return false;
  const g = squeeze(guess);
  return others.some(other => { const o = squeeze(other); return o && Math.abs(o.length - g.length) < best && distance(g, o) < best; });
}

const EXTRA = /\b(remaster(ed)?|version|edit|mix|remix|live|mono|stereo|feat|ft|featuring|with|from|single|radio|acoustic|deluxe|bonus|soundtrack|re-?recorded|anniversary|explicit|original)\b|\b(19|20)\d\d\b/i;

export function titleForms(title) {
  // "Song - 2011 Remaster" -> "Song"
  const parts = title.split(/\s[-–—]\s/);
  while (parts.length > 1 && EXTRA.test(parts.at(-1))) parts.pop();
  const base = parts.join(' - ');
  const cleaned = base.replace(/[([]([^)\]]*)[)\]]/g, (all, inner) => EXTRA.test(inner) ? ' ' : all)
    .replace(/\s(feat|ft)\.?\s.*$/i, '');
  const noBrackets = cleaned.replace(/[([][^)\]]*[)\]]/g, ' ');
  return [...new Set([cleaned, noBrackets, base, title].map(norm).filter(Boolean))];
}

export const showTitle = title => {
  const parts = title.split(/\s[-–—]\s/);
  while (parts.length > 1 && EXTRA.test(parts.at(-1))) parts.pop();
  return parts.join(' - ');
};

// What the second answer of a song is: its artist, or for an anime song the show.
export const secondNames = track => track.anime ?? track.artists;

// `others` are normalised names of other songs (or artists): a guess that is nearer to one of those does not count.
export function titleOk(guess, title, others = []) {
  const g = norm(guess), best = Math.min(...titleForms(title).map(f => mistakes(g, f)));
  return best < Infinity && !meansAnother(g, best, others);
}

export function artistOk(guess, artists, others = []) {
  const g = norm(guess), best = artistMistakes(g, artists);
  return best < Infinity && !meansAnother(g, best, others);
}

function artistMistakes(g, artists) {
  if (!g) return Infinity;
  const sorted = s => s.split(' ').sort().join(' ');
  const everyone = artists.length > 1 ? mistakes(sorted(g.replace(/\band\b/g, ' ').replace(/ +/g, ' ').trim()), sorted(artists.map(norm).join(' '))) : Infinity;
  return Math.min(everyone, ...artists.map(name => {
    const a = norm(name), words = a.split(' ');
    const lead = a.replace(/ and (the|his|her) .+$/, '');   // "Bob Marley" for "Bob Marley & The Wailers"
    const surname = words.length > 1 && words.at(-1).length >= 5 ? mistakes(g, words.at(-1)) + .5 : Infinity;   // "Presley", "Mozart"; a full name counts for more
    return Math.min(mistakes(g, a), mistakes(g, lead), mistakes(sorted(g), sorted(a)), surname);
  }));
}
