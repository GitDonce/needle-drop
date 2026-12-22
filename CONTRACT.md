# Needle Drop: the contract between the game shell and a game mode

Every game other than Classic is four files: `public/modes/<id>.js` (rules and screens), `public/modes/<id>.css`,
`test/mode-<id>.test.js` (rules, `npm test`) and `test/modes/<id>.e2e.mjs` (browser). Today `<id>` is `timeline`, `bid`, `quick`
or `older`. A new game also needs an entry in `public/modes/index.js`: name, the one-line rule and picture of its card (`line`, `art`)
and the longer rule shown under "How to play" (`how`). A game file never imports `app.js`: what it needs comes through `ctx`.

What the shell (`public/app.js`, section "other games") already does, so a game does not build it again: the "Which game?" picker,
names, song pools, sign-in, where the sound plays, the menu (leave, change sound), wake lock, loading the game's file and CSS only
when it is picked, finding songs, topping them up, looking up first release years, saving after every action, bringing the game
back after a reload, the sound and confetti of the end screen, Play again / Switch game / Songs / Home.

## 1. What `public/modes/<id>.js` exports

```js
export const options = [ ... ]            // optional: your own choices on the setup screen
export const songs = { first, low, more, min }   // optional: how many songs you need
export function newGame({ names, tracks, options, now }) -> S        // required
export function apply(S, player, action) -> truthy when it counted   // required, pure
export function setYear(S, index, year, byHand) -> truthy if anything changed   // required for year games
export function addTracks(S, tracks)      // optional: default is S.tracks.push(...tracks)
export function scene(S) -> string        // optional: default `${S.round}|${S.phase}`
export function screen(ctx) -> markup     // required: the whole <main>…</main>
export const actions = { name(ctx, el) }  // what taps do
export function enter(ctx, { resumed })   // optional: runs once when the game opens, also after a reload
```

Imports allowed at the top of your file: `../match.js` (norm, titleOk, artistOk, showTitle), `../songs.js` (SONGS, songKey),
`../html.js` (html, yes). Nothing else: your file must load in node for the unit tests (no `document`, `window`, `app.js`,
`sound.js`, `spotify.js` at import time; inside `screen`, `actions` and `enter` the browser is there).

### The state `S`: plain JSON, and three fields the shell reads
`S` is saved with `JSON.stringify` after every action and read back after a reload, so: no functions, Dates, Maps, Sets, undefined
holes or DOM nodes in it. The shell relies on exactly this:

- `S.tracks`: the songs, in playing order. The shell APPENDS to it (topping up) and sets `yearChecked`/`year` on its entries.
  Never reorder, remove or replace entries: indexes are identities (`ctx.play(index)`, `setYear(S, index)`).
- `S.round`: index in `S.tracks` of the song on the table now. Songs after it are unheard. `S.tracks.length - S.round - 1` songs are left.
- `S.phase`: a string; `'over'` when the game has ended (then nothing is topped up any more).

A track is `{ title, artists: [..], year, cover: url|null, clip: {…}, from?: 0|1|'both', fixedYear?, yearChecked? }`.
Show titles with `showTitle(t.title)` (drops "- Remastered 2011"). `from` exists in the pool "Both of you": whose most played it is.
`newGame` gets `names` (two cleaned names, player 0 sits at the near side and is tomato, player 1 at the far side, cobalt, upside down),
`tracks` (at least `songs.min`), `options` (`{ key: value }` for each of your options, always valid) and `now` (this year).
Use `Math.random` freely in `newGame`/`apply` if you need chance (distractors, who starts); take an optional `rand` argument so tests can fix it.

### `apply(S, player, action)`
Like `engine.js`: change `S` in place, return truthy if the action was legal and changed something, falsy otherwise (then nothing is
saved or drawn). No browser, no timers, no sound in it. Put `round: S.round` in actions that come from timers or from callbacks
and reject them when it no longer matches, as the example in section 5 does: a late callback must not hit the next song.

### `options` (setup shows only these, plus songs and sound; "How many?" and "How hard?" are Classic's)
```js
export const options = [
  { key: 'goal', title: 'How many cards?', default: 7, hint: 'optional small line under it',
    choices: [{ value: 5, label: '5', small: 'quick' }, { value: 7, label: '7' }, { value: 10, label: '10', small: 'long' }] },
];
```
Values are numbers or strings. The pick is remembered on the phone per game. At most two options, three or four choices each: the owner wants no setup. None is fine.

### `songs`
Defaults `{ first: 12, low: 5, more: 8, min: 2, spread: false }` (`spread: true` for a game about years: Big hits then come one from each decade in turn, not mostly from the last few years): start with `first` songs; when fewer than `low` are left after an action, `more`
are fetched quietly and appended; with fewer than `min` at the start the game does not start ("too few songs").
Ask for what one game can use: every Big hits / Through the years song costs two Spotify searches, so `first` above 20 makes the start slow.
Demo tunes are only 8 songs and are never topped up: your game MUST end gracefully (go to `'over'` with the standings) when it needs
a song and `S.round + 1 >= S.tracks.length`. `ctx.left` is the number of unheard songs, `ctx.dry` is true when no more will come.

## 2. The context `ctx` (same object for the whole game; a new one after a reload)

| | |
|---|---|
| `ctx.state` | `S` (read it; change it only through `ctx.act`) |
| `ctx.act(player, action)` | runs `apply`. If truthy: saves, draws, tops up; when `scene(S)` changed it also blocks taps for 450 ms and scrolls to the top. Returns what `apply` returned. |
| `ctx.local` | plain JSON object of yours for things that are not rules but must survive a reload (a secret pick not locked yet, a deadline as `Date.now()` number). Call `ctx.update()` after changing it. |
| `ctx.update()` | save and draw again |
| `ctx.names`, `ctx.id`, `ctx.now` | `['Ann','Bo']`, your id, this year |
| `ctx.pool` | `{ id: 'hits'|'both'|'years'|'mine'|'demo', name: 'Big hits' }` for a clue like "from Big hits" |
| `ctx.left`, `ctx.dry` | see above |
| `ctx.html` | the template tag (same as `import { html } from '../html.js'`) |
| `ctx.parts` | ready-made pieces, section 4 |
| `ctx.play(index, secs, { from = 0, onstart, onend })` | plays `S.tracks[index]` for `secs` seconds starting at second `from`. Returns false if nothing was started (Spotify still loading, or a clip is just starting). `onstart` when sound really begins, `onend` when the `secs` are over (not after `ctx.stop()`). |
| `ctx.stop()` | silence, now |
| `ctx.playOn(index, { from = 0, again = 0, onstart })` | for a song that plays until somebody decides: to its end, then again from `again`, as long as the phase is not `reveal`. Use this wherever players may think as long as they like |
| `stuck(S)` | optional export: true while both players may be stuck on the song. `parts.menu` then carries a Skip button too, which runs `skip` and `next`. Not for a moment in which a skip would dodge a loss |
| `waiting(S)`, `actions.timeup(ctx, p)`, `ctx.hurry` | optional export and action: `waiting` says who is still to answer after the other one passed (0, 1 or -1). That player then has 5 seconds, `ctx.hurry` shows them, `timeup` runs when they are over |
| `ctx.sound()` | `{ index, playing, starting, warming, error, part (0..1), left (whole seconds), at (second of the song) }` |
| `ctx.heard(index)` | how many seconds of that song were heard since the page opened (to carry on where it stopped: `from: ctx.heard(i)`) |
| `ctx.flash(player, kind, big, small, { ms = 1250, far })` | the full-screen stamp. `kind` is `'hit'`, `'miss'` or `'pass'`; colour of `player`; `far: true` turns it for player 1. Blocks taps while it shows. |
| `ctx.toast(text)` | small black note at the top |
| `ctx.sfx(name, player)` | `'buzz'` (pitch per player), `'hit'`, `'miss'`, `'reveal'`, `'win'`, and new: `'tick'`, `'place'`, `'lock'`, `'pull'` |
| `ctx.haptic(ms)`, `ctx.confetti(elementOrSelector, color)`, `ctx.tints[p]` | vibration; confetti; the confetti colour that shows on player p's half |
| `ctx.say(text)` | for screen readers |
| `ctx.calm()` | true when the phone asks for reduced motion (CSS animations are already switched off by style.css; this is for JS-driven motion) |
| `ctx.settle(ms)` | block taps for a moment by hand |
| `ctx.after(ms, fn)`, `ctx.every(ms, fn)`, `ctx.cancel(id)` | timers that die with the game. NEVER use bare setTimeout/setInterval: they would fire into the next game. |
| `ctx.yearKnown(index)` | true when that song's first release year is settled |
| `ctx.yearReady(index, ms = 2500)` | promise: true as soon as it is settled, false after `ms` (then use the year you have) |
| `ctx.chorus(index)` | plays the best part of a song. When `S.phase` turns to `'reveal'` the shell does this by itself after 0.7 s (if auto play is on) |
| `ctx.typed()`, `ctx.asking` | for `parts.typing`: the text in the field now; true while the phone asks for the microphone (let your clock wait) |
| `ctx.best(key, score)` | reads or raises a best score that is kept on the phone |
| `ctx.fixYear(index, year)` | what "Wrong year?" calls; you normally only place `parts.fixYear(index)` |
| `ctx.again()`, `ctx.setup()`, `ctx.leave()`, `ctx.menu()` | Play again, back to setup, home, open the menu (the `parts.over` and `parts.menu` buttons do this already) |
| `ctx.alive` | false once the game was left; check it after your own `await` |

## 3. Screens and taps

`screen(ctx)` returns ONE `<main>` built with `html`. It is called on every draw (often: after each action, while music plays at
its start and end, when a year arrives) and must only read: no side effects, no `ctx.act` inside it. Values in `${}` are escaped;
nest `html` for markup; arrays are joined; `false`, `null`, `undefined` draw nothing (so `${cond && html`…`}` works, but `${0 && …}` draws 0).
The page is patched in place, so give elements that come and go a stable `data-key="…"` (inputs keep their text and focus that way, animations do not restart).

Taps:
- `<button data-m="name" data-p="1">` calls `actions.name(ctx, el)` on click. Read your own `data-*` from `el`.
- Add `data-now` and it fires when the finger LANDS (pointerdown) instead. Use it for everything two players may press at the same
  time or race for (answers in Quick pick, secret picks in Older or newer, "I know it"): with one finger resting on the glass a second
  finger makes no click at all. Do NOT use `data-now` on a button that starts music.
- Music may only start inside a click handler (`data-m` without `data-now`), directly, before any `await`. So the tap that ends one step
  starts the next clip: `next(ctx) { if (ctx.act(0, { type: 'next' })) ctx.play(ctx.state.round, 30); }`.
  After a reload, after a failure, or when `ctx.play` returned false there is silence: every listening screen needs a way to
  start the music by a tap (usually `parts.record`), and must make sense while silent.
- `<form data-m="name">` calls `actions.name(ctx, form)` on submit (Enter or its button). Read inputs with `form.querySelector`.
- `data-act="menu"`, `"start"` (Play again), `"tosetup"`, `"leave"`, `"fixyear"` belong to the shell; you get them through `ctx.parts`.
- A disabled button does nothing. While taps are blocked (`settle`, flash) nothing fires. Do not give your elements the class `half live`
  unless they should stay tappable during a block, like Classic's buzzers.

Effects belong in the action, after `ctx.act` said yes (they then run once, never again after a reload):
```js
pick(ctx, el) {
  const p = Number(el.dataset.p);
  if (!ctx.act(p, { type: 'pick', i: Number(el.dataset.i) })) return;
  const S = ctx.state;
  if (S.last.right) { ctx.stop(); ctx.sfx('hit'); ctx.haptic(60); ctx.flash(p, 'hit', 'Yes', '+1', { far: p === 1 }); }
  else { ctx.sfx('miss'); ctx.haptic(20); }
}
```
Something that must happen later without a tap (auto reveal, a countdown that runs out): `ctx.after(ms, () => ctx.act(p, { type, round }))`.
Timers are not saved. After a reload `enter(ctx, { resumed: true })` runs: restart there whatever was pending (compare `ctx.local` deadlines with `Date.now()`).

Live progress while music plays, without drawing the whole screen each frame: the shell updates, every frame,
`#left` (text: seconds left), `#arc` (in `parts.record`), and sets the CSS variable `--part` (0 to 1) on every element that has the attribute `data-part`.
So a bar is `<i class="x-bar" data-part></i>` with `.x-bar { transform: scaleX(var(--part, 0)); transform-origin: left; }`.

### Rules every game follows (from MODES.md; the reviewer checks them)
- Before the reveal, never put title, artist, cover or year of the song on the table into the page: not in text, attributes, `aria-label`, `data-*`, class names or image URLs. (Quick pick's four titles with their artists are the exception by design: nothing may tell which of the four is right.)
- A skip: when both players pass, and "Skip song" in `parts.trouble` when the song will not play. A skipped song scores nothing and its title is shown.
- An end screen with winner, song list and Play again: `parts.over`. When `S.phase` turns to `'over'` the shell plays the winning sound, vibrates, throws the confetti and announces the winner, as in Classic: a game adds nothing of its own there.
- Words are the same in every game: "Pass" and "Undo" for a player who gives a song up ("Skips if NAME passes too"), "Skip song" only in the trouble box, the toast "Song skipped", "Next song" and "See who won" on the button that ends a reveal.
- A double tap must never count twice. A change of scene blocks taps for 450 ms by itself; where the scene stays (a pick that only locks one half, a Pass that turns into Undo, a record that plays and stops) the game guards the second tap itself, without blocking the other player.
- Works after a reload at every step (reload in your browser test at an awkward moment and go on).
- 360x640 and 390x844 without anything cut off or scrolling sideways, buttons at least 44x44 px: `phone.look('name')` in the browser test checks this for everything inside `<main class="table …">`. Put `${parts.upright}` first inside `<main>`: it is the "Turn the phone upright" notice.
- The far player reads upside down: put the class `far` on what is theirs (it rotates 180 degrees), or use `<section class="half p1">` inside `<main class="table">`, which is already turned. `.p0` paints tomato with ink text, `.p1` cobalt with white text.
- Look: use the CSS variables of style.css (`--tomato --cobalt --ink --yellow --paper --mist --soft --display --body --pop`), `.btn`, `.btn.big/.small/.plain/.ghost`, `.row`, `.sheet`, `.bar`, `.hint`, `.count`, `.clock`, `.who`, `.locked`. Start every class of your own with your id (`.timeline-row`, `.bid-step`). No emoji, no slogans, no all-caps letter-spaced labels. One strong central picture of your own.
- Years. For a year game the judged year must be the first release. `t.fixedYear` songs (built-in lists) are right as they are; for the others the shell asks MusicBrainz in the background (about one song per second: the song a game waits for, then the one on the table, then songs before it that lie open as first cards, then those to come), sets `t.yearChecked` and, if the year differs, calls YOUR `setYear(S, index, year, false)`. You must write `S.tracks[index].year = year` yourself there and re-judge whatever was already decided with the old year (or return false and leave everything if you decide it is too late to change, e.g. a clue is already on screen). Before you JUDGE a song by its year, wait: `await ctx.yearReady(i)` (at most 2.5 s, usually 0) and only then `ctx.act(…judge…)`; show "Checking the year" meanwhile. Keep `parts.fixYear(index)` on the reveal: it calls `setYear(S, index, year, true)`, and the song must be judged again (points, cards, lives move).

## 4. `ctx.parts`

| | |
|---|---|
| `parts.upright` | the landscape notice |
| `parts.menu` | the round menu button (leave the game, change sound). Every playing screen needs it somewhere. |
| `parts.record({ m = 'play', small = 'Play', big = '', inviting = false, label = 'Play the song', ring = true })` | the record as a button that calls `actions[m]`. Shows Cueing / Listen and the seconds by itself. Give it a width in your CSS (inside `.deck` it is `--rec` wide). |
| `parts.disc({})`, `parts.arm` | the bare record picture and tone arm, for decoration |
| `parts.trouble({ again = 'play', skip = 'skip' })` | nothing, or the box "the music did not start" with Try again (`actions[again]`), Change sound, Skip song (`actions[skip]`; pass `skip: ''` to leave it out). Put it on every screen where music can start. |
| `parts.who(player, score, extra)` | name and big number of a player |
| `parts.cover(track)` | REVEAL ONLY: the address of the cover if it is safe to show, else null (for a small cover of the game's own) |
| `parts.sleeve(track)` | REVEAL ONLY: cover (or a drawn sleeve) with the record; wrap it in `<div class="sleeve-wrap">` for the two-colour backdrop |
| `parts.answer(track, { year = true })` | REVEAL ONLY: title, artists, whose song it was, and the yellow year |
| `parts.fixYear(index)` | "Wrong year?" with - and + |
| `parts.field(id, label, attrs)`, `parts.guessAttrs('go')` | a labelled text input; `attrs` is `html` markup of attributes, `guessAttrs` gives the no-autocorrect set |
| `parts.over({ win, scores, songs, heading = 'The songs', extra })` | the whole end screen. `win`: 0, 1 or -1 (tie). `scores`: the two big numbers. `songs`: `[{ title, artist, year, note, marks: [a, b] }]` (marks are the two small coloured chips, optional). `extra`: markup above the list. |

## 5. Worked example (a small game, "first to know 3 songs", that is not in the picker)

```js
import { showTitle } from '../match.js';
export const options = [{ key: 'goal', title: 'First to?', default: 3, choices: [{ value: 3, label: '3', small: 'songs' }, { value: 5, label: '5', small: 'songs' }] }];
export const songs = { first: 8, low: 4, more: 6, min: 2 };

export function newGame({ names, tracks, options }) {
  return { names, tracks, round: 0, phase: 'listen', goal: options.goal, scores: [0, 0], heard: false, passed: [false, false], won: null, log: [] };
}
export function apply(S, p, a) {
  if (a.round !== undefined && a.round !== S.round) return false;
  const t = S.tracks[S.round], reveal = won => { S.won = won; S.phase = 'reveal'; S.log.push({ title: showTitle(t.title), artist: t.artists.join(', '), year: t.year, note: won === null ? 'skipped' : '', marks: [0, 1].map(q => q === won ? 1 : 0) }); return true; };
  switch (a.type) {
    case 'heard': if (S.phase !== 'listen' || S.heard) return false; S.heard = true; return true;
    case 'know': if (S.phase !== 'listen' || !S.heard || S.passed[p]) return false; S.scores[p]++; return reveal(p);
    case 'pass': if (S.phase !== 'listen' || !S.heard) return false; S.passed[p] = !S.passed[p]; return S.passed[0] && S.passed[1] ? reveal(null) : true;
    case 'skip': return S.phase === 'listen' && !S.heard && reveal(null);
    case 'next':
      if (S.phase !== 'reveal') return false;
      if (Math.max(...S.scores) >= S.goal || S.round + 1 >= S.tracks.length) { S.phase = 'over'; return true; }   // also ends when the songs run out
      Object.assign(S, { round: S.round + 1, phase: 'listen', heard: false, passed: [false, false], won: null }); return true;
  }
  return false;
}
export function setYear(S, index, year) { S.tracks[index].year = year; if (S.log[index]) S.log[index].year = year; return true; }

export function screen(ctx) {
  const { html, parts, state: S, names } = ctx, t = S.tracks[S.round];
  if (S.phase === 'over') return parts.over({ win: S.scores[0] === S.scores[1] ? -1 : S.scores[0] > S.scores[1] ? 0 : 1, scores: S.scores, songs: S.log });
  if (S.phase === 'reveal') return html`<main class="reveal" data-key="reveal${S.round}">
    <div class="sleeve-wrap">${parts.sleeve(t)}</div>
    <div class="sheet">${parts.answer(t)}<div class="row tools">${parts.fixYear(S.round)}</div></div>
    <footer class="bar"><button class="btn big" data-m="next">Next song</button></footer></main>`;
  const half = p => html`<section class="half p${p}" data-key="half${p}" aria-label="${names[p]}">
    <div class="mid">${S.heard && !S.passed[p] && html`<button class="btn big" data-m="know" data-p="${p}" data-now>I know it</button>`}
      ${S.heard && html`<button class="btn small plain" data-m="pass" data-p="${p}" data-now>${S.passed[p] ? 'Undo' : 'Pass'}</button>`}</div>
    ${parts.who(p, S.scores[p])}</section>`;
  return html`<main class="table quick">${parts.upright}${half(1)}${half(0)}
    <div class="deck">${parts.menu}${parts.record({ small: S.heard ? 'Again' : 'Play', big: '30s', inviting: !S.heard })}<span class="count">${S.round + 1}</span></div>
    ${parts.trouble({ again: 'play', skip: 'skip' })}</main>`;
}

export const actions = {
  play(ctx) { const round = ctx.state.round; if (ctx.state.phase === 'listen') ctx.play(round, 30, { onstart: () => ctx.act(0, { type: 'heard', round }) }); },
  know(ctx, el) { const p = Number(el.dataset.p); if (!ctx.act(p, { type: 'know' })) return; ctx.stop(); ctx.sfx('hit'); ctx.flash(p, 'hit', 'Got it', '+1', { far: p === 1 }); },
  pass(ctx, el) { if (ctx.act(Number(el.dataset.p), { type: 'pass' }) && ctx.state.phase === 'reveal') ctx.stop(); },
  skip(ctx) { ctx.stop(); ctx.act(0, { type: 'skip' }); },
  next(ctx) { ctx.stop(); if (ctx.act(0, { type: 'next' }) && ctx.state.phase !== 'over') actions.play(ctx); },   // the same tap starts the next song
};
```
Waiting for a year before judging (Timeline, Older or newer, and Bid before it shows the decade):
```js
async lock(ctx, el) {                                   // data-now: the second secret pick
  if (!ctx.act(Number(el.dataset.p), { type: 'pick', older: el.dataset.older === '1' })) return;
  const S = ctx.state, round = S.round;
  if (S.phase !== 'checking') return;                   // apply moved there when both had picked
  await ctx.yearReady(round);
  ctx.act(0, { type: 'judge', round });                 // a dead game or another round is refused by ctx.act / your apply
}
export function enter(ctx) { if (ctx.state.phase === 'checking') ctx.yearReady(ctx.state.round).then(() => ctx.act(0, { type: 'judge', round: ctx.state.round })); }
```

## 6. Tests

- `test/mode-<id>.test.js`: node tests of `newGame`/`apply`/`setYear` (a whole game, the skip, running out of songs, a year correction that flips a result, state stays plain JSON). `npm test` runs all `test/*.test.js`; `test/modes.test.js` also checks your exports.
- `test/modes/<id>.e2e.mjs`: `export default function (kit)`, and inside `kit.test('game <id>: …', { clientId: '' }, async world => { … })`. Names start with `game <id>:`; run yours alone with `ONLY="game <id>:" node test/e2e.mjs` (about 15 s; SHOTS=folder saves a screenshot at every `look`). `{ clientId: '' }` means demo tunes (8 songs, year unknown to nobody); leave it out for the fake Spotify with Big hits.
  kit: `test, assert, Person, PHONE (360x640), TALL (390x844), COMPUTER, SONGS, norm, titleOk, artistOk, showTitle, typo, signIn, heardClips, checkClips, wholeClip` and
  `startMode(world, id, { device, names, options })` which returns a `phone` already inside your game.
  phone: `press(sel)` (a real touch tap), `see(sel)`, `gone(sel)`, `text(sel)`, `type(sel, value)`, `has(sel)`, `wait(ms)`, `until(fn, arg)`, `twice(sel)` (double tap), `look(name)` (layout check, call it on every screen and on both sizes), `game()` (your saved `S`: use it to know the answer), `page` (Playwright).
- Before you finish run: `npm test`, the game's own browser tests, and `ONLY="games:" node test/e2e.mjs` (the shell's tests; they start `quick` and `timeline` and only need: `<main>` not of class `wait`, a state with `tracks`, `round`, `phase`).
  Never run the whole browser suite in one process; at most 4 processes at once.
- `test/e2e.mjs` itself has one test per game named `hosted game <id>: …`: a full game to the end screen from the static subfolder with the fake Spotify, with a reload, a song that will not play and double taps, and a check at every step that the page does not name the song. `ONLY="game <id>:"` runs these too. A new game gets one as well.

## 7. Per game: what to watch, and what was decided

- Timeline: turn-based, so turn the whole screen for player 1 (`far` on the main content) instead of two halves. Start cards can be the first two entries of `S.tracks` (then `S.round` starts at 2; the shell still looks up their years, and calls `setYear` for indexes below `S.round` too). Judge only after `yearReady`. `setYear` after the judgement must move the card (keep/steal/discard decided again); equal years are right on either side. Stealing needs no music, so `data-m` is enough. `songs`: about `{ first: 16, low: 6, more: 8, min: 4 }`.
- Bid: the decade clue needs the settled year BEFORE it is shown: show the clue only once `ctx.yearKnown(S.round)` or `yearReady` resolved, and let `setYear` return false for a song whose clue was shown. The "Prove it" tap (a click, by the other player) starts `ctx.play(round, bid)`; `onend` opens the typing. Use a `<form data-m="answer">` with `parts.field` and `titleOk`/`artistOk` from match.js. An open keyboard leaves about 300 px of height: keep the form at the top. `ctx.pool.name` and `track.from` give the "which pool" clue.
- Quick pick: answers are `data-now` buttons on both halves (same four, the far half turned). Choose the distractors inside the rules, when the song comes up, from `SONGS` (songs.js, has years) and the other `S.tracks`: near in year, different first artist, different title; store only titles/artists you would show. The tap on "Next" (a click) does `act(next)` and `ctx.play` in one go; let the song go on during the short reveal if you like (`ctx.stop()` is yours to call). No year judging, so no waiting; still store years in `setYear`.
- Older or newer: both picks are `data-now` and secret: after a pick show only "Locked" on that half, never which. When both are in, wait for `yearReady`, then reveal both at once. The first card can be `S.tracks[0]` shown without playing (`S.round` starts at 1). `setYear` at the reveal re-judges lives and streaks; same year is right for both.

Decisions that are not obvious from the rules above:
- Timeline: 5 or 7 cards (more do not fit one line of 44 px gaps on a 360 px phone). Equal turns: when player 0 fills the row first, player 1 still gets a turn; both full is a tie. A full row steals no more. A song that was heard cannot be skipped from the trouble box, only passed.
- Bid: rungs are 10, 7, 5, 3, 2, 1 seconds for 1 to 6 points. Every rung has two ends, each a button of the player it faces, and only the end of the player whose turn it is takes a bid: nobody can bid for the other. Passing is only possible before the first bid. 25 seconds to type, 5 more for the far player, who has to turn the phone first. A first release year that arrives after the decade clue was shown is kept (`S.late`) and used from the reveal on.
- Quick pick: from the third song in a row a player pulls double, so that even players do not go back and forth for ever (from the second, a game was over after two or three songs). Ropes are 4, 5 or 7 pulls. The number beside a name counts pulls. Demo tunes get their wrong titles from the other demo tunes. After a tap on "Next song" the titles of the new song stay away for 1.2 s while it already plays, for both players alike: each half has its own Next button where the titles will be, and the second player's tap on it must not count as an answer.
- Older or newer: whoever loses the last life loses the game, whatever the points. The points decide when both go out on the same song or the songs run out (equal points: more lives). A pass only asks to skip: both pass and the song is skipped, an answer of the other player turns the pass down (the passer is asked again), and nobody can pass once the other has answered, so the song is always either judged or skipped. The first card is the middle year of the songs to come, not a song.
- Timeline: a year that is corrected at the reveal and turns a right card into a wrong one opens no steal: the year is on the screen by then, and every year fits somewhere in a row.
