// Help with answering: suggestions while typing, and making sense of what was said. No browser APIs except in listen().
import { norm, near, titleForms, titleOk, artistOk, showTitle } from './match.js?v=202612222016-58420b';

const squeeze = s => s.replace(/ /g, '');

// Everything that may be suggested. The songs of this game hide among hundreds of others, so the list gives nothing away.
export function makeCatalogue(songs) {
  const titles = new Map(), artists = new Map();
  for (const { title, artists: names } of songs) {
    const show = showTitle(title), forms = titleForms(title);
    if (forms.length && !titles.has(forms[0])) titles.set(forms[0], { show, forms });
    for (const name of names) {
      const key = norm(name), lead = key.replace(/ and (the|his|her) .+$/, '');
      if (key && !artists.has(key)) artists.set(key, { show: name, forms: [...new Set([key, lead])] });
    }
  }
  return { title: [...titles.values()], artist: [...artists.values()] };
}

// Up to `most` names that fit what was typed so far, in alphabetical order within each kind of fit.
export function suggest(typed, list, most = 4) {
  const q = norm(typed), tight = squeeze(q);
  if (tight.length < 2) return [];
  const rank = ({ forms }) => {
    if (forms.some(f => f.startsWith(q) || squeeze(f).startsWith(tight))) return 0;
    if (forms.some(f => ` ${f}`.includes(` ${q}`))) return 1;
    if (tight.length >= 4 && forms.some(f => near(tight, squeeze(f).slice(0, tight.length)) <= 1)) return 2;
    return 9;
  };
  const found = list.map(item => [rank(item), item.show]).filter(([r]) => r < 9)
    .sort((a, b) => a[0] - b[0] || a[1].localeCompare(b[1])).map(([, show]) => show);
  return found.slice(0, most);
}

const FILLER = /^(um|uh|er|ok|okay|so|well|maybe|i think|i guess|i say|i know|its|it is|it was|this is|that is|thats|song is|title is|song called|called|artist is|singer is|from|by)\s+/;
const BORDER = new Set(['by', 'from', 'and']);
const strip = s => { let t = s; while (FILLER.test(t)) t = t.replace(FILLER, ''); return norm(t); };

// One spoken part against all names. What is right wins over what is merely close to something else.
function match(part, list, right) {
  if (!part) return null;
  const tight = squeeze(part);
  const exact = list.find(item => item.forms.some(f => squeeze(f) === tight));
  if (exact) return { show: exact.show, score: tight.length };
  if (right?.ok(part)) return { show: right.show, score: tight.length - .5 };
  let best = null;
  if (tight.length >= 5) for (const item of list) for (const form of item.forms) {
    const f = squeeze(form);
    if (Math.abs(f.length - tight.length) > 3) continue;
    const off = near(tight, f), score = tight.length - 2 * off;
    if (off < Infinity && (!best || score > best.score)) best = { show: item.show, score };
  }
  return best;
}

export const saysPass = heard => /^(i )?(pass|skip|skip it|dont know|i dont know|no idea|next)$/.test(norm(heard));

// Turns "I think it's Halo by Beyonce" into { title, artist }. `heard` holds the ways the phone understood it, likeliest
// first. Null when no known song or artist was in it.
export function understand(heard, catalogue, track, open = ['title', 'artist']) {
  const right = track && {                                 // unknown on the guest's phone
    title: { show: showTitle(track.title), ok: part => titleOk(part, track.title) },
    artist: { show: track.artists[0], ok: part => artistOk(part, track.artists) },
  };
  let best = null;
  const seen = new Map(), look = (kind, part) => {
    if (!open.includes(kind)) return null;
    const key = `${kind}|${part}`;
    if (!seen.has(key)) seen.set(key, match(part, catalogue[kind], right?.[kind]));
    return seen.get(key);
  };
  heard.slice(0, 5).forEach((line, nth) => {
    const words = strip(norm(line)).split(' ').filter(Boolean).slice(0, 14);
    for (let cut = 0; cut <= words.length; cut++) {
      const border = BORDER.has(words[cut]) && cut > 0;
      for (const skip of border ? [0, 1] : [0]) {
        const a = words.slice(0, cut).join(' '), b = strip(words.slice(cut + skip).join(' '));
        for (const [title, artist] of [[a, b], [b, a]]) {
          const t = look('title', norm(title)), s = look('artist', norm(artist));
          if (!t && !s) continue;
          const left = (t ? 0 : squeeze(title).length) + (s ? 0 : squeeze(artist).length);
          const score = (t?.score ?? 0) + (s?.score ?? 0) - left * .6 - nth * .2;
          if (score > 0 && (!best || score > best.score)) best = { title: t?.show ?? '', artist: s?.show ?? '', score };
        }
      }
    }
  });
  return best && { title: best.title, artist: best.artist };
}

/* ---------- the microphone ---------- */

const Engine = () => globalThis.SpeechRecognition ?? globalThis.webkitSpeechRecognition;
export const canListen = () => !!Engine() && globalThis.isSecureContext !== false;

// Listens to one sentence. onheard(ways, final) may come several times, onfail('blocked' | 'silent') at most once.
// Returns a function that stops it for good.
export function listen({ onheard, onfail, onready }) {
  let over = false, timer = 0, latest = null;
  const ear = new (Engine())();
  Object.assign(ear, { lang: 'en-US', continuous: false, interimResults: true, maxAlternatives: 5 });
  const close = () => { over = true; clearTimeout(timer); try { ear.abort(); } catch { /* already closed */ } };
  const finish = why => {
    if (over) return;
    const last = latest;
    close();
    if (last && why !== 'blocked') onheard(last, true); else onfail(why);
  };
  // Some phones never say that they are done, so silence is measured here as well.
  const patience = ms => { clearTimeout(timer); timer = setTimeout(finish, ms, 'silent'); };
  ear.onresult = e => {
    if (over) return;
    const results = [...e.results], all = results.map(r => r[0].transcript).join(' ').trim();
    if (!all) return;
    latest = [...new Set(results.length === 1 ? [...results[0]].map(r => r.transcript.trim()).filter(Boolean) : [all])];
    if (results.every(r => r.isFinal)) return finish('done');
    onheard(latest, false); patience(1800);
  };
  ear.onstart = () => { if (!over) onready?.(); };
  ear.onerror = e => finish(/not-allowed|service-not-allowed|audio-capture/.test(e.error) ? 'blocked' : 'silent');
  ear.onend = () => finish('silent');
  try { ear.start(); patience(8000); } catch { queueMicrotask(() => finish('blocked')); }
  return close;
}
