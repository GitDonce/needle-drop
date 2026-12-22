import test from 'node:test';
import assert from 'node:assert/strict';
import { TUNES, readVoice, demoTracks, demoPlayer, stringSample, sfx, burst, haptic } from '../public/sound.js';
import { titleOk, artistOk } from '../public/match.js';

const idOf = title => Object.keys(TUNES).find(id => TUNES[id].title === title);
const melodyOf = title => readVoice(TUNES[idOf(title)].melody).notes;

test('eight tracks in the shape the game expects', () => {
  const tracks = demoTracks();
  assert.deepEqual(tracks.map(t => [t.title, t.artists[0], t.year]), [
    ['Ode to Joy', 'Ludwig van Beethoven', 1824], ['Für Elise', 'Ludwig van Beethoven', 1810],
    ['Eine kleine Nachtmusik', 'Wolfgang Amadeus Mozart', 1787], ['In the Hall of the Mountain King', 'Edvard Grieg', 1875],
    ['Jingle Bells', 'James Lord Pierpont', 1857], ['Silent Night', 'Franz Xaver Gruber', 1818],
    ['The Entertainer', 'Scott Joplin', 1902], ['William Tell Overture', 'Gioachino Rossini', 1829],
  ]);
  for (const t of tracks) {
    assert.equal(t.cover, null); assert.equal(t.clip.kind, 'demo');
    assert.ok(!titleOk(t.clip.id, t.title), 'the clip id does not reveal the answer');
    assert.ok(titleOk(t.title, t.title) && artistOk(t.artists[0].split(' ').at(-1), t.artists));
  }
  tracks[0].year = 1; tracks[0].clip.id = 'x';
  assert.equal(demoTracks()[0].year, 1824, 'changing a track does not change the next game');
});

test('every bar is full and both hands line up', () => {
  for (const t of Object.values(TUNES)) {
    const melody = readVoice(t.melody), bass = readVoice(t.bass);
    assert.deepEqual(melody.bars, bass.bars, t.title);
    const [first, last] = [melody.bars[0], melody.bars.at(-1)];
    assert.ok(melody.bars.slice(1, -1).every(b => b === t.bar), t.title);
    assert.ok((first === t.bar && last === t.bar) || first + last === t.bar, `${t.title}: loops in time`);
    assert.equal(melody.notes[0].at, 0, `${t.title}: starts at second 0`);
    assert.ok(melody.units * 60 / t.bpm / t.beat > 10, `${t.title}: long enough`);
  }
});

// Written separately from the tunes: semitones above or below the first note, and lengths in units.
test('openings match the known melodies', () => {
  const known = {
    'Ode to Joy': [[0, 0, 1, 3, 3, 1, 0, -2, -4, -4, -2, 0, 0, -2, -2], [1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1.5, 0.5, 2]],
    'Für Elise': [[0, -1, 0, -1, 0, -5, -2, -4, -7, -16, -12, -7, -5, -12, -8, -5, -4], [1, 1, 1, 1, 1, 1, 1, 1, 2, 1, 1, 1, 2, 1, 1, 1, 2]],
    'Eine kleine Nachtmusik': [[0, -5, 0, -5, 0, -5, 0, 4, 7, 5, 2, 5, 2, 5, 2, -1, 2, -5], [2, 1, 2, 1, 1, 1, 1, 1, 2, 2, 1, 2, 1, 1, 1, 1, 1, 2]],
    'In the Hall of the Mountain King': [[0, 2, 3, 5, 7, 3, 7, 6, 2, 6, 5, 1, 5, 0, 2, 3, 5, 7, 3, 7, 12, 10, 7, 3, 7, 10], [1, 1, 1, 1, 1, 1, 2, 1, 1, 2, 1, 1, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 4]],
    'Jingle Bells': [[0, 0, 0, 0, 0, 0, 0, 3, -4, -2, 0, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, -2, -2, 0, -2, 3], [1, 1, 2, 1, 1, 2, 1, 1, 1.5, 0.5, 4, 1, 1, 1.5, 0.5, 1, 1, 1, 0.5, 0.5, 1, 1, 1, 1, 2, 2]],
    'Silent Night': [[0, 2, 0, -3, 0, 2, 0, -3, 7, 7, 4, 5, 5, 0, 2, 2, 5, 4, 2, 0, 2, 0, -3], [1.5, 0.5, 1, 3, 1.5, 0.5, 1, 3, 2, 1, 3, 2, 1, 3, 2, 1, 1.5, 0.5, 1, 1.5, 0.5, 1, 3]],
    'The Entertainer': [[0, 1, 2, 10, 2, 10, 2, 10, 10, 12, 13, 14, 10, 12, 14, 9, 12, 10], [1, 1, 1, 2, 1, 2, 1, 6, 1, 1, 1, 1, 1, 1, 2, 1, 2, 6]],
    'William Tell Overture': [[0, 0, 0, 0, 0, 0, 0, 0, 5, 7, 9, 0, 0, 0, 0, 0, 0, 5, 5, 9, 7, 4, 0, 0], [1, 1, 2, 1, 1, 2, 1, 1, 2, 2, 2, 1, 1, 2, 1, 1, 2, 1, 1, 2, 2, 2, 1, 1]],
  };
  for (const [title, [steps, lengths]] of Object.entries(known)) {
    const notes = melodyOf(title).slice(0, steps.length);
    assert.deepEqual(notes.map(n => n.pitches[0] - notes[0].pitches[0]), steps, title);
    assert.deepEqual(notes.map(n => n.len), lengths, title);
  }
});

test('the string sounds at the right pitch, starts at once and stays in range', () => {
  const rate = 44100;
  for (const pitch of [45, 57, 69, 81, 88]) {
    const s = stringSample(pitch, rate), hz = 440 * 2 ** ((pitch - 69) / 12);
    const strength = f => {
      let re = 0, im = 0;
      for (let i = 0; i < 22050; i++) { re += s[i] * Math.cos(2 * Math.PI * f * i / rate); im += s[i] * Math.sin(2 * Math.PI * f * i / rate); }
      return Math.hypot(re, im);
    };
    const cents = [-60, -40, -20, 0, 20, 40, 60], best = cents.toSorted((a, b) => strength(hz * 2 ** (b / 1200)) - strength(hz * 2 ** (a / 1200)))[0];
    assert.equal(best, 0, `pitch ${pitch}`);
    assert.ok(s.every(v => Number.isFinite(v) && Math.abs(v) <= 1.0001));
    assert.ok(s.subarray(0, rate * 0.02).some(v => Math.abs(v) > 0.3), 'no slow fade in');
  }
});

// A stand-in for the browser's audio clock.
class FakeContext {
  static state = 'running'; static made = [];
  state = FakeContext.state; sampleRate = 8000; destination = {}; begun = performance.now(); sources = [];
  constructor() { FakeContext.made.push(this); }
  get currentTime() { return this.state === 'running' ? (performance.now() - this.begun) / 1000 : 0; }
  resume() { return new Promise(() => {}); }
  #param = () => ({ value: 0, setValueAtTime() {}, linearRampToValueAtTime() {}, setTargetAtTime() {}, cancelScheduledValues() {}, exponentialRampToValueAtTime() {} });
  #node = extra => ({ connect() {}, disconnect() {}, gain: this.#param(), frequency: this.#param(), ...extra });
  createGain() { return this.#node(); }
  createConvolver() { return this.#node(); }
  createDynamicsCompressor() { return this.#node(); }
  createBufferSource() { const s = this.#node({ start: at => { s.at = at; }, stop() {} }); this.sources.push(s); return s; }
  createBuffer(channels, length) { const data = Array.from({ length: channels }, () => new Float32Array(length)); return { getChannelData: i => data[i] }; }
}
const useContext = state => { FakeContext.state = state; FakeContext.made.forEach(c => { c.state = 'closed'; }); globalThis.AudioContext = FakeContext; };
const wait = ms => new Promise(done => setTimeout(done, ms));
const clip = demoTracks()[0].clip;
const recorder = () => { const seen = []; return { seen, onstart: () => seen.push(['start', performance.now()]), onend: () => seen.push(['end', performance.now()]) }; };

test('without audio support: a readable error, and effects stay quiet', async () => {
  delete globalThis.AudioContext;
  await assert.rejects(demoPlayer().prepare(), /cannot play/);
  await assert.rejects(demoPlayer().play(clip, 1), /cannot play/);
  await sfx('hit'); burst(null); haptic(20);
});

test('player: starts, ends on time, stop cancels, last play wins', async () => {
  useContext('running');
  const player = demoPlayer();
  await player.prepare();

  const a = recorder();
  await player.play(clip, 0.4, a);
  assert.deepEqual(a.seen.map(x => x[0]), ['start']);
  await wait(550);
  assert.deepEqual(a.seen.map(x => x[0]), ['start', 'end']);
  assert.ok(Math.abs(a.seen[1][1] - a.seen[0][1] - 400) < 80);

  const b = recorder();
  await player.play(clip, 0.3, b); await player.stop(); await wait(400);
  assert.deepEqual(b.seen.map(x => x[0]), ['start'], 'no onend after stop');

  const c = recorder(), d = recorder(), e = recorder();
  const starting = player.play(clip, 0.2, c); player.stop(); await starting; await wait(300);
  assert.deepEqual(c.seen, [], 'stopped before it started');

  await Promise.all([player.play(clip, 0.2, d), player.play(clip, 0.2, e)]); await wait(350);
  assert.deepEqual([d.seen.length, e.seen.map(x => x[0])], [0, ['start', 'end']]);
  await assert.rejects(player.play({ kind: 'spotify', uri: 'x' }, 1), /does not exist/);
});

test('a clip longer than the tune loops without a gap', async () => {
  useContext('running');
  const player = demoPlayer(), long = demoTracks()[7].clip;
  await player.play(long, 30);
  const starts = FakeContext.made.at(-1).sources.map(s => s.at).sort((x, y) => x - y);
  assert.ok(starts.at(-1) - starts[0] > 29);
  assert.ok(starts.every((at, i) => !i || at - starts[i - 1] < 0.45));
  await player.stop();
});

test('sound that is blocked by the browser is reported, not left hanging', async () => {
  useContext('suspended');
  const player = demoPlayer(), seen = recorder();
  await assert.rejects(player.play(clip, 1, seen), /did not start/);
  assert.deepEqual(seen.seen, []);
});
