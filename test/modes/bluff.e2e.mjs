// Browser tests of Bluff. Run only these with: ONLY="game bluff:" node test/e2e.mjs
export default function ({ test, assert, startMode, PHONE, TALL, showTitle }) {
  const SMALL = { ...PHONE, viewport: { width: 320, height: 568 } };
  const centre = async (phone, sel) => { const b = await phone.page.locator(sel).first().boundingBox(); return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) }; };
  const calm = async phone => { await phone.gone('.flash'); await phone.see('#app:not(.settling)'); };
  // Real multi-touch: every list is what touches the glass at that moment. `lift` takes all fingers off.
  const wires = new WeakMap();
  const touch = async (phone, points, type = 'touchStart') => {
    if (!wires.has(phone)) wires.set(phone, await phone.context.newCDPSession(phone.page));
    await wires.get(phone).send('Input.dispatchTouchEvent', { type, touchPoints: points.map((pt, id) => ({ id, ...pt })) });
  };
  const lift = phone => touch(phone, [], 'touchEnd');
  const hold = async phone => { await calm(phone); const at = await centre(phone, '.bluff-hold'); await touch(phone, [at]); await phone.see('.bluff-pick'); return at; };
  const fakeOf = (S, n = 0) => S.opts.map((_, i) => i).filter(i => i !== S.real)[n];
  const pageText = phone => phone.page.evaluate(() => document.querySelector('#app').outerHTML);
  // Nothing in the page tells the song, or what else was on the liar's cards.
  const hidden = async (phone, shown = []) => {
    const S = await phone.game(), page = await pageText(phone);
    for (const o of S.opts) if (!shown.includes(o.title)) { assert.ok(!page.includes(o.title), `"${o.title}" is not in the page`); assert.ok(!page.includes(o.artist), `"${o.artist}" is not in the page`); }
    assert.ok(!await phone.has('.bluff-pick, .bluff-real'), 'no cards of the liar');
    return S;
  };
  // The liar holds the button and taps a card with another finger: the truth, or the n-th lie.
  const claim = async (phone, truth, n = 0) => {
    let S = await phone.game();
    const at = await hold(phone), i = truth ? S.real : fakeOf(S, n);
    await touch(phone, [at, await centre(phone, `.bluff-pick[data-i="${i}"]`)]); await lift(phone);
    await phone.see('.table.bluff.bluff-ready'); S = await phone.game();
    assert.equal(S.claim, i);
    return S;
  };
  const listen = async phone => { await calm(phone); await phone.press('.bluff-rec .record'); await phone.see('.bluff-guess .bluff-say'); await calm(phone); };
  const say = (phone, p, lie) => phone.press(`.bluff-say[data-p="${p}"][data-lie="${lie ? 1 : 0}"]`);
  const next = async phone => { await calm(phone); await phone.press('[data-m="next"]'); };
  // One whole song. Returns the state at the reveal.
  const song = async (phone, truth, lie, bonus) => {
    let S = await claim(phone, truth);
    await listen(phone);
    await say(phone, 1 - S.liar, lie);
    if (!truth && lie) { await phone.see('.bluff-bonus .bluff-opt'); await calm(phone); S = await phone.game(); await phone.press(`.bluff-opt[data-i="${bonus ? S.real : fakeOf(S, 1) === S.claim ? fakeOf(S, 0) : fakeOf(S, 1)}"]`); }
    await phone.see('.bluff-reveal'); await calm(phone);
    return phone.game();
  };

  test('game bluff: a whole game on a small and a tall phone, with every way a song can end and Play again', { clientId: '' }, async world => {
    for (const device of [TALL, SMALL]) {
      const phone = await startMode(world, 'bluff', { device });
      await phone.see('.table.bluff.bluff-peek.p0 .bluff-seat:not(.far)'); await phone.look('bluff take the phone');
      let S = await hidden(phone);
      assert.match(await phone.text('.bluff-top h1'), /Ann, take the phone/);
      // Ann holds the button: three cards, the real one marked. She lets go: gone again.
      const at = await hold(phone); await phone.look('bluff looking');
      assert.deepEqual(await phone.page.$$eval('.bluff-pick b', els => els.map(e => e.textContent)), S.opts.map(o => o.title));
      assert.equal(await phone.text('.bluff-real b'), showTitle(S.tracks[0].title));
      await lift(phone); await phone.gone('.bluff-pick'); await hidden(phone);
      assert.equal((await phone.game()).phase, 'peek', 'looking is not claiming');
      // She holds again and taps a lie with her other thumb. The table shows only what she said.
      await touch(phone, [at]); await phone.see('.bluff-pick');
      await touch(phone, [at, await centre(phone, `.bluff-pick[data-i="${fakeOf(S)}"]`)]); await lift(phone);
      await phone.see('.table.bluff.bluff-ready'); await calm(phone); await phone.look('bluff the claim');
      S = await hidden(phone, [S.opts[fakeOf(S)].title]);
      assert.deepEqual(await phone.page.$$eval('.bluff-card b', els => els.map(e => e.textContent)), [S.opts[S.claim].title, S.opts[S.claim].title], 'both halves read the claim');
      assert.match(await phone.text('.half.p1 .bluff-says'), /Ann says: this is/);
      assert.ok(!await phone.has('.bluff-say'), 'no True or Lie before the music');
      await listen(phone); await phone.look('bluff true or lie'); await hidden(phone, [S.opts[S.claim].title]);
      assert.ok(!await phone.has('.half.p0 .bluff-say'), 'the liar has no buttons');
      // Bo says Lie: caught, 2 points, and the two other titles for 1 more.
      await say(phone, 1, true); await phone.see('.bluff-bonus .bluff-opt'); await calm(phone); await phone.look('bluff caught');
      assert.deepEqual((await phone.game()).scores, [0, 2]);
      assert.equal(await phone.page.locator('.bluff-opt').count(), 2);
      await phone.press(`.bluff-opt[data-i="${S.real}"]`); await phone.see('.bluff-reveal'); await calm(phone); await phone.wait(900); await phone.look('bluff reveal');
      S = await phone.game();
      assert.deepEqual([S.scores, S.result.kind, S.result.bonus], [[0, 3], 'caught', true]);
      assert.equal(await phone.text('.answer-text h1'), showTitle(S.tracks[0].title));
      assert.match(await phone.text('.bluff-line'), /Ann lied.*Bo saw it and knew the song/);
      // Now Bo is the liar: the phone is turned to him.
      await next(phone); await phone.see('.bluff-peek.p1 .bluff-seat.far'); await calm(phone); await phone.look('bluff the far player'); await hidden(phone);
      await hold(phone); await phone.look('bluff the far player looking'); await lift(phone);
      S = await song(phone, true, true); assert.deepEqual([S.result.kind, S.scores], ['doubted', [0, 5]]);      // Bo tells the truth, Ann says Lie
      await phone.look('bluff it was true');
      if (device === TALL) { await phone.context.close(); continue; }      // the small phone plays to the end
      await next(phone); S = await song(phone, false, false); assert.deepEqual([S.result.kind, S.scores], ['fooled', [3, 5]]);
      await phone.wait(900); await phone.look('bluff fooled');
      await next(phone); S = await song(phone, true, false); assert.deepEqual([S.result.kind, S.scores], ['trusted', [5, 5]]);
      await next(phone); S = await song(phone, false, true, false); assert.deepEqual([S.result.kind, S.result.bonus, S.scores], ['caught', false, [5, 7]]);
      await next(phone); S = await song(phone, false, false); assert.deepEqual([S.result.kind, S.scores], ['fooled', [5, 10]]);
      assert.equal(await phone.text('[data-m="next"]'), 'See who won');
      await next(phone); await phone.see('.over.p1'); await phone.wait(400); await phone.look('bluff over');
      assert.match(await phone.text('.bluff-final p'), /Bo is first to 10/);
      await phone.press('[data-act="start"]'); await phone.see('.table.bluff.bluff-peek');
      assert.deepEqual((await phone.game()).scores, [0, 0], 'Play again starts a new game');
      await phone.context.close();
    }
  });

  test('game bluff: reloads at every step, double taps, two fingers at once, and the songs running out', { clientId: '' }, async world => {
    const phone = await startMode(world, 'bluff');
    await phone.see('.bluff-peek'); let S = await phone.game();
    // A tap on the button is a look as short as the tap. A reload while the cards are up hides them.
    await calm(phone); await phone.twice('.bluff-hold', 120); await phone.gone('.bluff-pick'); await hidden(phone);
    await hold(phone); await phone.page.reload(); await phone.see('.bluff-peek .bluff-hold'); await phone.wait(300); await hidden(phone); await lift(phone);
    assert.deepEqual((await phone.game()).opts, S.opts, 'the same three songs after a reload');
    // Two fingers land on two cards in the same instant: one claim.
    const at = await hold(phone);
    await touch(phone, [at, await centre(phone, `.bluff-pick[data-i="${S.real}"]`), await centre(phone, `.bluff-pick[data-i="${fakeOf(S)}"]`)]); await lift(phone);
    await phone.see('.bluff-ready'); S = await phone.game(); assert.equal(S.claim, S.real);
    // A reload with the claim on the table: still there, silent, and a double tap on the record plays the song once.
    await phone.page.reload(); await phone.see('.bluff-ready .bluff-card'); await hidden(phone, [S.opts[S.claim].title]);
    await calm(phone); await phone.twice('.bluff-rec .record', 150); await phone.see('.bluff-guess .bluff-say'); await phone.see('.record.playing');
    // A reload while judging: the buttons are there without music, and the record plays it again.
    await phone.page.reload(); await phone.see('.bluff-guess .bluff-say'); await phone.look('bluff judging after a reload'); await hidden(phone, [S.opts[S.claim].title]);
    await calm(phone); await phone.press('.bluff-rec .record'); await phone.see('.record.playing');
    // Bo rests a finger on True and lands another on Lie in the same instant: the first counts, once.
    await touch(phone, [await centre(phone, '.bluff-say[data-lie="0"]'), await centre(phone, '.bluff-say[data-lie="1"]')]); await lift(phone);
    await phone.see('.bluff-reveal'); S = await phone.game();
    assert.deepEqual([S.result.kind, S.scores, S.log.length], ['trusted', [0, 2], 1]);
    // A reload at the reveal, then a double tap on Next: one song further.
    await phone.page.reload(); await phone.see('.bluff-reveal'); await calm(phone);
    await phone.twice('[data-m="next"]', 120); await phone.see('.bluff-peek.p1'); S = await phone.game();
    assert.deepEqual([S.round, S.liar, S.phase], [1, 1, 'peek']);
    // Bo lies, Ann double taps Lie: caught once, and the second tap picks no title. A reload in the bonus.
    S = await claim(phone, false); await listen(phone);
    await phone.twice('.bluff-say[data-p="0"][data-lie="1"]', 120); await phone.see('.bluff-bonus .bluff-opt'); await calm(phone);
    S = await phone.game(); assert.deepEqual([S.phase, S.scores], ['bonus', [2, 2]]);
    await phone.page.reload(); await phone.see('.bluff-bonus .bluff-opt'); await phone.look('bluff bonus after a reload');
    await calm(phone); await phone.twice(`.bluff-opt[data-i="${S.real}"]`, 120); await phone.see('.bluff-reveal'); await calm(phone);
    S = await phone.game(); assert.deepEqual([S.scores, S.round], [[3, 2], 1]);
    // Truth and belief until the eight demo tunes run out: nobody reaches 10.
    await next(phone);
    for (let i = S.round + 1; i < S.tracks.length; i++) { S = await song(phone, true, false); if (i + 1 < S.tracks.length) await next(phone); }
    assert.equal(S.log.length, 8); assert.ok(Math.max(...S.scores) < 10);
    assert.equal(await phone.text('[data-m="next"]'), 'See who won');
    await next(phone); await phone.see('.over'); await phone.wait(400); await phone.look('bluff songs ran out');
    assert.match(await phone.text('.bluff-final p'), /songs ran out/);
    assert.equal((await phone.game()).phase, 'over');
  });

  test('game bluff: with Spotify songs the clip starts in the middle of the song, and a caught lie is shown', async world => {
    const phone = await startMode(world, 'bluff', { device: SMALL });
    await phone.see('.bluff-peek'); await hidden(phone);
    await hold(phone); await phone.look('bluff spotify looking'); await lift(phone);
    let S = await claim(phone, false); await calm(phone); await phone.look('bluff spotify claim'); await hidden(phone, [S.opts[S.claim].title]);
    assert.ok(S.from >= 25, `starts at second ${S.from}`);
    await listen(phone); await phone.see('.record.playing'); await hidden(phone, [S.opts[S.claim].title]);
    await say(phone, 1, true); await phone.see('.bluff-bonus .bluff-opt'); await calm(phone); await phone.look('bluff spotify bonus');
    await phone.press(`.bluff-opt[data-i="${S.real}"]`); await phone.see('.bluff-reveal'); await calm(phone); await phone.wait(900); await phone.look('bluff spotify reveal');
    S = await phone.game(); assert.deepEqual([S.scores, S.result.bonus], [[0, 3], true]);
    assert.equal(await phone.text('.answer-text h1'), showTitle(S.tracks[0].title));
  });
}
