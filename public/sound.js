// Demo tunes, sound effects, confetti and vibration. Everything is synthesised here; there are no audio files.

// ---------------------------------------------------------------- tunes
// "C5:2" is a note lasting 2 units, no number means 1. "C3+E3" is a chord, "r" a rest, "-" holds the previous note,
// "|" a bar line. `bar` is units per bar, `beat` units per metronome beat. A short first bar is completed by the last one.

const octaveUp = text => text.replace(/([A-G]#?)(\d)/g, (all, name, octave) => `${all}+${name}${+octave + 1}`);

const ODE_A = 'F#4 F#4 G4 A4 | A4 G4 F#4 E4 | D4 D4 E4 F#4';
const ODE_BASS_A = 'D3+A3:2 D3+A3:2 | A2+E3:2 A2+G3:2 | D3+A3:2 A2+G3:2';

const ELISE_A = 'E5 D#5 E5 B4 D5 C5 | A4:2 r C4 E4 A4 | B4:2 r E4 G#4 B4 | C5:2 r E4 E5 D#5 | '
  + 'E5 D#5 E5 B4 D5 C5 | A4:2 r C4 E4 A4 | B4:2 r E4 C5 B4';
const ELISE_BASS_A = 'r:6 | A2 E3 A3 r:3 | E2 E3 G#3 r:3 | A2 E3 A3 r:3 | r:6 | A2 E3 A3 r:3 | E2 E3 G#3 r:3';

const KING_A = 'B2 C#3 D3 E3 F#3 D3 F#3:2 | F3 C#3 F3:2 E3 C3 E3:2 | B2 C#3 D3 E3 F#3 D3 F#3 B3 | A3 F#3 D3 F#3 A3:4';
const KING_B = 'F#3 G#3 A#3 B3 C#4 A#3 C#4:2 | D4 A#3 D4:2 C#4 A#3 C#4:2 | F#3 G#3 A#3 B3 C#4 A#3 C#4:2 | D4 A#3 D4:2 C#4:4';
const KING_BASS_A = 'B1+B2:2 F#2:2 B1+B2:2 F#2:2 | '.repeat(2) + 'B1+B2:2 F#2:2 B1+B2:2 F#2:2 | D2+D3:2 A2:2 D2+D3:4';
const KING_BASS_B = Array(4).fill('F#2+F#3:2 C#3:2 F#2+F#3:2 C#3:2').join(' | ');

const JINGLE_A = 'B4 B4 B4:2 | B4 B4 B4:2 | B4 D5 G4:1.5 A4:0.5 | B4:4 | C5 C5 C5:1.5 C5:0.5 | C5 B4 B4 B4:0.5 B4:0.5';
const [JG, JC, JD, JA] = ['G2 D3+B3 D3 D3+B3', 'C3 E3+G3 G2 E3+G3', 'D3 F#3+C4 A2 F#3+C4', 'A2 E3+C#4 E3 E3+C#4'];

const RAG_A = 'E4 C5:2 E4 C5:2 E4 C5 | -:5 C5+C6 D5+D6 D#5+D#6 | E5+E6 C5+C6 D5+D6 E5+E6:2 B4+B5 D5+D6:2';
const RAG_BASS_A = 'C3:2 E3+G3+C4:2 G2:2 E3+G3+A#3:2 | F2:2 A3+C4:2 E2:2 G3+C4:2 | G2:2 E3+G3+C4:2 G2:2 F3+G3+B3:2';

const TELL_A = 'B4:2 B4 B4 B4:2 B4 B4 | E5:2 F#5:2 G#5:2 B4 B4 | B4:2 B4 B4 B4:2 E5 E5 | G#5:2 F#5:2 D#5:2 B4 B4 | '
  + 'B4:2 B4 B4 B4:2 B4 B4 | E5:2 F#5:2 G#5:2 E5 G#5 | B5:4 - A5 G#5 F#5 | E5:2 G#5:2 E5:2';
const [TE, TB] = ['E3:2 G#3+B3:2 E3:2 G#3+B3:2', 'B2:2 F#3+A3:2 B2:2 F#3+A3:2'];
const TELL_BASS_A = [TE, TE, TE, TB, TE, TE, 'B2:2 E3+G#3:2 B2:2 F#3+A3:2', 'E3:2 G#3+B3:2 E3:2'].join(' | ');

const NIGHT = { C: 'C3 G3 E3', G: 'G2 D3 F3', F: 'F2 C3 A3' };

export const TUNES = {
  d1: {
    title: 'Ode to Joy', artist: 'Ludwig van Beethoven', year: 1824, bar: 4, beat: 1, bpm: 138,
    melody: `${ODE_A} | F#4:1.5 E4:0.5 E4:2 | ${ODE_A} | E4:1.5 D4:0.5 D4:2 | `
      + 'E4 E4 F#4 D4 | E4 F#4:0.5 G4:0.5 F#4 D4 | E4 F#4:0.5 G4:0.5 F#4 E4 | D4 E4 A3 F#4 | '
      + '- F#4 G4 A4 | A4 G4 F#4 E4 | D4 D4 E4 F#4 | E4:1.5 D4:0.5 D4:2',
    bass: `${ODE_BASS_A} | D3+A3:2 A2+E3:2 | ${ODE_BASS_A} | A2+G3:2 D3+A3:2 | `
      + 'A2+E3:2 D3+A3:2 | A2+E3:2 D3+A3:2 | A2+E3:2 D3+A3 E3+G#3 | B2+F#3 E3+G#3 A2:2 | '
      + `${ODE_BASS_A} | A2+G3:2 D3+A3:2`,
  },
  d2: {
    title: 'Für Elise', artist: 'Ludwig van Beethoven', year: 1810, bar: 6, beat: 4, bpm: 72,
    melody: `E5 D#5 | ${ELISE_A} | A4:2 r B4 C5 D5 | E5:3 G4 F5 E5 | D5:3 F4 E5 D5 | C5:3 E4 D5 C5 | `
      + `B4:2 r E4 E5 E4 | E5 E5 E6 D#5 E5 D#5 | E5 D#5 E5 D#5 E5 D#5 | ${ELISE_A} | A4:2 r:2`,
    bass: `r:2 | ${ELISE_BASS_A} | A2 E3 A3 r:3 | C3 G3 C4 r:3 | G2 G3 B3 r:3 | A2 E3 A3 r:3 | `
      + `E2 E3 E4 r:3 | r:6 | r:6 | ${ELISE_BASS_A} | A2 E3 A3 r`,
  },
  d3: {
    title: 'Eine kleine Nachtmusik', artist: 'Wolfgang Amadeus Mozart', year: 1787, bar: 8, beat: 2, bpm: 138,
    melody: 'G5:2 r D5 G5:2 r D5 | G5 D5 G5 B5 D6:2 r:2 | C6:2 r A5 C6:2 r A5 | C6 A5 F#5 A5 D5:2 r:2 | '
      + 'G5 r G5:3 B5 A5 G5 | G5 F#5 F#5:3 A5 C6 F#5 | A5 G5 G5:3 B5 A5 G5 | G5 F#5 F#5:3 A5 C6 F#5 | '
      + 'G5 G5 F#5 E5:0.5 F#5:0.5 G5 G5 A5 G5:0.5 A5:0.5 | B5 B5 C6 B5:0.5 C6:0.5 D6:2 r:2 | '
      + 'D5:4 E5:4 | C5:2 C5:2 B4:2 B4:2 | A4:2 A4:2 G4 F#4 E4 F#4 | G4 r A4 r B4 r r:2',
    bass: 'G3+G4:2 r D3+D4 G3+G4:2 r D3+D4 | G3+G4 D3+D4 G3+G4 B3+B4 D4:2 r:2 | '
      + 'C4+C5:2 r A3+A4 C4+C5:2 r A3+A4 | C4+C5 A3+A4 F#3+F#4 A3+A4 D3+D4:2 r:2 | '
      + 'G3 G3 G3+B3 G3 G3+B3 G3 G3+B3 G3 | G3 G3 G3+C4 G3 G3+C4 G3 G3+C4 G3 | '.repeat(2)
      + 'G3 G3 A3 A3 B3 B3 F#3 F#3 | G3 G3 A3 A3 B3:2 r:2 | r:8 | D3:4 E3:4 | C3:2 C3:2 D3:2 D3:2 | B2 r D3 r G3 r r:2',
  },
  d4: {
    title: 'In the Hall of the Mountain King', artist: 'Edvard Grieg', year: 1875, bar: 8, beat: 2, bpm: 138,
    melody: octaveUp([KING_A, KING_A, KING_B, KING_B].join(' | ')),
    bass: [KING_BASS_A, KING_BASS_A, KING_BASS_B, KING_BASS_B].join(' | '),
  },
  d5: {
    title: 'Jingle Bells', artist: 'James Lord Pierpont', year: 1857, bar: 4, beat: 1, bpm: 192,
    melody: `${JINGLE_A} | B4 A4 A4 B4 | A4:2 D5:2 | ${JINGLE_A} | D5 D5 C5 A4 | G4:4`,
    bass: [JG, JG, JG, JG, JC, JG, JA, JD, JG, JG, JG, JG, JC, JG, JD, 'G2 D3+B3 G2:2'].join(' | '),
  },
  d6: {
    title: 'Silent Night', artist: 'Franz Xaver Gruber', year: 1818, bar: 3, beat: 1, bpm: 112,
    melody: 'G4:1.5 A4:0.5 G4 | E4:3 | G4:1.5 A4:0.5 G4 | E4:3 | D5:2 D5 | B4:3 | C5:2 C5 | G4:3 | '
      + 'A4:2 A4 | C5:1.5 B4:0.5 A4 | G4:1.5 A4:0.5 G4 | E4:3 | '.repeat(2)
      + 'D5:2 D5 | F5:1.5 D5:0.5 B4 | C5:3 | E5:3 | C5 G4 E4 | G4:1.5 F4:0.5 D4 | C4:3 | -:3',
    bass: [...'CCCCGGCCFFCCFFCCGGCCCGCC'].map(chord => NIGHT[chord]).join(' | '),
  },
  d7: {
    title: 'The Entertainer', artist: 'Scott Joplin', year: 1902, bar: 8, beat: 4, bpm: 84,
    melody: `D4 D#4 | ${RAG_A} | C5+C6:6 D4 D#4 | E4 C5:2 E4 C5:2 E4 C5 | -:6 A4+A5 G4+G5 | `
      + `F#4+F#5 A4+A5 C5+C6 E5+E6:2 D5+D6 C5+C6 A4+A5 | D5+D6:6 D4 D#4 | ${RAG_A} | C5+C6:6 C5+C6 D5+D6 | `
      + 'E5+E6 C5+C6 D5+D6 E5+E6:2 C5+C6 D5+D6 C5+C6 | '.repeat(2) + 'E5+E6 C5+C6 D5+D6 E5+E6:2 B4+B5 D5+D6:2 | C5+C6:6',
    bass: `r:2 | ${RAG_BASS_A} | C3:2 E3+G3+C4:2 E3+G3:2 B2+G3:2 | `
      + 'C3:2 E3+G3+C4:2 G2:2 E3+G3+A#3:2 | F2:2 A3+C4:2 E2+E3:2 D#2+D#3:2 | '
      + `D2+D3:2 F#3+A3+C4:2 D3:2 F#3+A3+C4:2 | G3+B3:2 G2:2 A2:2 B2:2 | ${RAG_BASS_A} | C3:2 E3+G3+C4:2 C3+G3:2 r:2 | `
      + 'C2+C3:2 C3+G3:2 A#1+A#2:2 C3+G3:2 | A1+A2:2 A2+C3+F3:2 G#1+G#2:2 G#2+C3+F3:2 | '
      + 'G2:2 E3+G3+C4:2 G2:2 F3+G3+B3:2 | C3+G3:2 G2:2 C3:2',
  },
  d8: {
    title: 'William Tell Overture', artist: 'Gioachino Rossini', year: 1829, bar: 8, beat: 4, bpm: 152,
    melody: `B4 B4 | ${TELL_A} ${octaveUp(`B4 B4 | ${TELL_A}`)}`,
    bass: `r:2 | ${TELL_BASS_A} r:2 | ${TELL_BASS_A}`,
  },
};

const STEPS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const midi = name => {
  const [, letter, sharp, octave] = /^([A-G])(#?)(\d)$/.exec(name);
  return STEPS[letter] + (sharp ? 1 : 0) + 12 * (Number(octave) + 1);
};

// "C5:2 | r D5" -> { notes: [{ at, len, pitches, strong }], bars: [units in each bar], units }
export function readVoice(text) {
  const notes = [], bars = [];
  let at = 0;
  for (const bar of text.split('|')) {
    const start = at;
    for (const token of bar.trim().split(/\s+/)) {
      const [name, len = 1] = token.split(':'), units = Number(len);
      if (name === '-') notes.at(-1).len += units;
      else if (name !== 'r') notes.push({ at, len: units, pitches: name.split('+').map(midi), strong: at === start });
      at += units;
    }
    bars.push(at - start);
  }
  return { notes, bars, units: at };
}

const scores = new Map();
function scoreOf(id) {
  if (!scores.has(id)) {
    const tune = TUNES[id], unit = 60 / tune.bpm / tune.beat, melody = readVoice(tune.melody), bass = readVoice(tune.bass);
    const timed = (voice, level) => voice.notes.map(n => ({
      at: n.at * unit, len: n.len * unit, pitches: n.pitches, level: level * (n.strong ? 1 : 0.86) / Math.sqrt(n.pitches.length),
    }));
    scores.set(id, { secs: melody.units * unit, notes: [...timed(melody, 0.5), ...timed(bass, 0.27)] });
  }
  return scores.get(id);
}

// Fresh objects every time, because the game may correct a track's year. Ids do not give the title away.
export const demoTracks = () => Object.entries(TUNES).map(([id, t]) => (
  { title: t.title, artists: [t.artist], year: t.year, cover: null, clip: { kind: 'demo', id } }));

// ---------------------------------------------------------------- instrument
// One struck string: a stack of slightly stretched overtones, the high ones fading first.
export function stringSample(pitch, rate) {
  const base = 440 * 2 ** ((pitch - 69) / 12);
  const ring = Math.min(2.2, 1.1 * Math.sqrt(262 / base));
  const out = new Float32Array(Math.ceil(rate * Math.min(3, ring * 3)));
  for (let n = 1; n <= 12; n++) {
    const freq = base * n * Math.sqrt(1 + 0.0003 * n * n);
    if (freq > rate * 0.42) break;
    const level = Math.abs(Math.sin(Math.PI * n * 0.13)) / n ** 1.15;
    const fade = Math.exp(-(1 + 0.4 * (n - 1)) / (ring * rate)), turn = 2 * Math.PI * freq / rate;
    const k1 = 2 * fade * Math.cos(turn), k2 = fade * fade;
    let before = 0, now = level * fade * Math.sin(turn);
    for (let i = 1; i < out.length; i++) {
      out[i] += now;
      const next = k1 * now - k2 * before;
      before = now; now = next;
    }
  }
  const attack = rate * 0.003, release = rate * 0.05;
  let peak = 0;
  for (let i = 0; i < out.length; i++) {
    out[i] *= Math.min(1, i / attack, (out.length - i) / release);
    peak = Math.max(peak, Math.abs(out[i]));
  }
  return out.map(v => v / peak);
}

// ---------------------------------------------------------------- audio context
const sleep = ms => new Promise(done => setTimeout(done, ms));
let ctx = null, strings = new Map(), echo = null;

// Safe to call on every tap: browsers only let sound start from one.
function wake() {
  if (!ctx || ctx.state === 'closed') {
    const Context = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (!Context) throw new Error('This browser cannot play the demo tunes. Try a newer one.');
    try { ctx = new Context(); } catch { throw new Error('The sound could not be started. Close other tabs and try again.'); }
    strings = new Map(); echo = null;
  }
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
  return ctx;
}

// Lets demo tunes play with the iPhone's mute switch on. Handed back afterwards, as it would pause a Spotify app on the same phone.
function claimSpeaker(on) {
  try { if (navigator.audioSession) navigator.audioSession.type = on ? 'playback' : 'auto'; } catch { /* not supported */ }
}

function stringBuffer(pitch) {
  if (!strings.has(pitch)) {
    const data = stringSample(pitch, ctx.sampleRate), buffer = ctx.createBuffer(1, data.length, ctx.sampleRate);
    buffer.getChannelData(0).set(data);
    strings.set(pitch, buffer);
  }
  return strings.get(pitch);
}

function echoBuffer() {
  if (!echo) {
    const length = Math.ceil(ctx.sampleRate * 0.9);
    echo = ctx.createBuffer(2, length, ctx.sampleRate);
    for (const side of [0, 1]) {
      const data = echo.getChannelData(side);
      for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3;
    }
  }
  return echo;
}

// Everything in one clip runs through one of these, so a single fade silences notes and echo together.
function makeBus() {
  const input = ctx.createGain(), room = ctx.createConvolver(), wet = ctx.createGain();
  const limit = ctx.createDynamicsCompressor(), out = ctx.createGain();
  room.buffer = echoBuffer(); wet.gain.value = 0.16;
  input.connect(limit); input.connect(room); room.connect(wet); wet.connect(limit);
  limit.connect(out); out.connect(ctx.destination);
  return { input, out };
}

function strike(bus, pitch, at, len, level) {
  const source = ctx.createBufferSource(), gain = ctx.createGain();
  source.buffer = stringBuffer(pitch);
  gain.gain.setValueAtTime(level, at);
  gain.gain.setTargetAtTime(0, at + len, 0.07);
  source.connect(gain); gain.connect(bus.input);
  source.start(at); source.stop(at + len + 0.5);
}

// ---------------------------------------------------------------- player
const LEAD = 0.06, FADE = 0.03, START_MS = 2500;

// play() resolves once the clip is sounding, or quietly if it was stopped or replaced first.
export function demoPlayer() {
  let current = null;

  function cut(run) {
    if (run === current) { current = null; claimSpeaker(false); }
    run.live = false;
    if (!run.bus) return;
    const gain = run.bus.out.gain, now = ctx.currentTime;
    gain.cancelScheduledValues(now); gain.setTargetAtTime(0, now, 0.005);
    setTimeout(() => run.bus.out.disconnect(), 60);
  }

  async function finish(run, onend) {
    while (run.live && ctx.state === 'running' && ctx.currentTime < run.end) {
      await sleep(Math.min(200, Math.max(5, (run.end - ctx.currentTime) * 1000)));
    }
    if (!run.live) return;
    cut(run);             // also reached when a phone call or a locked screen halts the audio
    onend?.();
  }

  return {
    async prepare() {
      wake();
      const pitches = new Set(Object.keys(TUNES).flatMap(id => scoreOf(id).notes.flatMap(n => n.pitches)));
      let since = Date.now();
      for (const pitch of pitches) {
        stringBuffer(pitch);
        if (Date.now() - since > 12) { await sleep(0); since = Date.now(); }
      }
      echoBuffer();
    },

    async play(clip, secs, { onstart, onend, from = 0 } = {}) {
      if (current) cut(current);
      if (clip?.kind !== 'demo' || !Object.hasOwn(TUNES, clip.id)) throw new Error('That demo tune does not exist.');
      if (!(secs > 0)) throw new Error('That clip has no length.');
      const run = current = { live: true, bus: null, end: 0 };
      try {
        claimSpeaker(true);
        wake();
        const giveUp = Date.now() + START_MS;
        while (run.live && ctx.state !== 'running') {
          if (Date.now() > giveUp) throw new Error('The sound did not start. Tap the record to try again.');
          await sleep(15);
        }
        if (!run.live) return;

        const score = scoreOf(clip.id);
        for (const n of score.notes) if (n.at < from + secs) n.pitches.forEach(stringBuffer);   // before the clock is read
        run.bus = makeBus();
        const start = ctx.currentTime + LEAD, end = start + secs, lag = ctx.outputLatency || 0;
        for (let pass = start - from; pass < end; pass += score.secs) for (const n of score.notes) {
          if (pass + n.at >= start - .001 && pass + n.at < end) for (const pitch of n.pitches) strike(run.bus, pitch, pass + n.at, n.len, n.level);
        }
        run.bus.out.gain.setValueAtTime(1, Math.max(start, end - FADE));
        run.bus.out.gain.linearRampToValueAtTime(0, end);
        run.end = end + lag;

        const stuck = Date.now() + START_MS;
        while (run.live && ctx.currentTime < start + lag) {
          if (Date.now() > stuck) throw new Error('The sound did not start. Tap the record to try again.');
          await sleep(10);
        }
        if (!run.live) return;
        onstart?.();
        finish(run, onend);
      } catch (error) {
        if (!run.live) return;
        cut(run);
        throw error;
      }
    },

    async stop() { if (current) cut(current); },
  };
}

// ---------------------------------------------------------------- effects
function sweep(bus, type, from, to, at, len, level) {
  const osc = ctx.createOscillator(), soft = ctx.createBiquadFilter(), gain = ctx.createGain();
  osc.type = type; soft.type = 'lowpass'; soft.frequency.value = 1800;
  osc.frequency.setValueAtTime(from, at); osc.frequency.exponentialRampToValueAtTime(to, at + len);
  gain.gain.setValueAtTime(0, at);
  gain.gain.linearRampToValueAtTime(level, at + 0.012);
  gain.gain.setValueAtTime(level, at + len * 0.6);
  gain.gain.linearRampToValueAtTime(0, at + len);
  osc.connect(soft); soft.connect(gain); gain.connect(bus.input);
  osc.start(at); osc.stop(at + len);
}

const roll = (bus, at, gap, len, pitches) => pitches.forEach((p, i) => strike(bus, p, at + i * gap, len, 0.4));
const EFFECTS = {
  buzz(bus, at, player) {
    const f = player === 1 ? 330 : 196;
    sweep(bus, 'sawtooth', f, f, at, 0.32, 0.22); sweep(bus, 'square', f * 1.5, f * 1.5, at, 0.32, 0.1);
  },
  hit(bus, at) { roll(bus, at, 0.075, 0.5, [72, 76, 79, 84]); },
  miss(bus, at) { sweep(bus, 'triangle', 233, 208, at, 0.2, 0.4); sweep(bus, 'triangle', 185, 123, at + 0.22, 0.42, 0.4); },
  reveal(bus, at) { roll(bus, at, 0.05, 1.2, [60, 64, 67, 71, 74]); },
  tick(bus, at) { strike(bus, 91, at, 0.08, 0.3); },
  place(bus, at) { sweep(bus, 'triangle', 160, 90, at, 0.12, 0.45); strike(bus, 67, at + 0.03, 0.3, 0.35); },
  lock(bus, at) { strike(bus, 79, at, 0.1, 0.3); strike(bus, 84, at + 0.07, 0.18, 0.3); },
  pull(bus, at) { sweep(bus, 'sawtooth', 110, 196, at, 0.22, 0.2); strike(bus, 55, at + 0.2, 0.35, 0.45); },
  win(bus, at) { roll(bus, at, 0.12, 0.3, [67, 72, 76]); roll(bus, at + 0.36, 0, 0.2, [79]); roll(bus, at + 0.6, 0.015, 1.6, [60, 72, 76, 79, 84]); },
};

export async function sfx(name, player = 0) {
  if (!Object.hasOwn(EFFECTS, name)) return;
  try {
    wake();
    const late = Date.now() + 300;
    while (ctx.state !== 'running') {
      if (Date.now() > late) return;       // better silent than late
      await sleep(15);
    }
    const bus = makeBus();
    EFFECTS[name](bus, ctx.currentTime + 0.01, player);
    setTimeout(() => bus.out.disconnect(), 3500);
  } catch { /* the game goes on without effects */ }
}

export function burst(element, color = '#ffd23f') {
  if (!element?.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const box = element.getBoundingClientRect(), layer = document.createElement('div');
  layer.setAttribute('aria-hidden', 'true');
  layer.style.cssText = 'position:fixed;inset:0;overflow:hidden;pointer-events:none;z-index:9999';
  const colors = [color, color, '#ffd23f', '#ffffff'];
  const flights = Array.from({ length: 36 }, (_, i) => {
    const piece = document.createElement('i'), size = 7 + Math.random() * 8;
    piece.style.cssText = `position:absolute;left:${box.left + box.width / 2}px;top:${box.top + box.height / 2}px;`
      + `width:${size}px;height:${size * (i % 3 ? 0.55 : 1)}px;border-radius:${i % 3 ? '1px' : '50%'}`;
    piece.style.background = colors[i % colors.length];
    layer.append(piece);
    const angle = Math.random() * Math.PI * 2, reach = 70 + Math.random() * 150;
    const x = Math.cos(angle) * reach, y = Math.sin(angle) * reach - 60, spin = (Math.random() - 0.5) * 900;
    return piece.animate([
      { transform: 'translate(-50%, -50%) scale(0.4)', opacity: 1, easing: 'cubic-bezier(.15,.7,.4,1)' },
      { transform: `translate(${x}px, ${y}px) rotate(${spin * 0.6}deg)`, opacity: 1, offset: 0.45, easing: 'cubic-bezier(.5,0,.9,.6)' },
      { transform: `translate(${x * 1.25}px, ${y + 260}px) rotate(${spin}deg)`, opacity: 0 },
    ], { duration: 1000 + Math.random() * 500, fill: 'both' }).finished;
  });
  document.body.append(layer);
  Promise.allSettled(flights).then(() => layer.remove());
}

export function haptic(ms) {
  try { navigator.vibrate?.(ms); } catch { /* not allowed here */ }
}
