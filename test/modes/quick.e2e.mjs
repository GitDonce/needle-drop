// Browser tests of Quick pick. Run only these with: ONLY="game quick:" node test/e2e.mjs
export default function ({ test, assert, startMode, PHONE, TALL }) {
  const opt = (p, i) => `.quick-opt[data-p="${p}"][data-i="${i}"]`;
  const wrongOf = (S, n = 0) => [0, 1, 2, 3].filter(i => i !== S.right)[n];
  const live = phone => phone.see('#app:not(.settling) .quick-pick .quick-opt');       // the titles are there and react
  const start = async phone => { await phone.press('.quick-puck .record'); await live(phone); return phone.game(); };
  const next = async (phone, p = 0) => { await phone.press(`.p${p} .quick-next`); await live(phone); return phone.game(); };
  const centre = async (phone, sel) => { const b = await phone.page.locator(sel).first().boundingBox(); return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) }; };
  // Real multi-touch: every list is what touches the glass at that moment.
  const fingers = async (phone, ...steps) => {
    const cdp = await phone.context.newCDPSession(phone.page);
    for (const points of steps) await cdp.send('Input.dispatchTouchEvent', { type: points.moved ? 'touchMove' : 'touchStart', touchPoints: points.map((pt, id) => ({ id, ...pt })) });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  };

  test('game quick: a whole game on both sizes of phone, with a lockout, a double pull and Play again', { clientId: '' }, async world => {
    for (const device of [PHONE, TALL]) {
      const phone = await startMode(world, 'quick', { device, options: { goal: 4 } });
      await phone.see('.table.quick.quick-ready'); await phone.look('quick ready');
      assert.ok(!await phone.has('.quick-opt'), 'no titles before the music');
      let S = await start(phone);
      await phone.look('quick pick');
      const t = S.tracks[0], page = await phone.page.content();
      assert.ok(!page.includes(String(t.year)), 'the year is not in the page');
      assert.deepEqual(await phone.page.$$eval('.p0 .quick-opt b', els => els.map(e => e.textContent)), await phone.page.$$eval('.p1 .quick-opt b', els => els.map(e => e.textContent)), 'both halves show the same four titles in the same order');
      assert.equal(new Set(S.opts.map(o => o.artist)).size, 4, 'four different artists');
      // Ann taps a wrong title: she is out, nothing covers the screen, and Bo can answer at once.
      await phone.press(opt(0, wrongOf(S))); await phone.see('.quick-half.p0.quick-out');
      assert.ok(!await phone.has('.flash'), 'a wrong tap does not stop the other player');
      await phone.look('quick locked');
      { const at = await centre(phone, opt(0, S.right)); await phone.page.touchscreen.tap(at.x, at.y); }
      assert.equal((await phone.game()).phase, 'pick', 'locked out means locked out');
      await phone.press(opt(1, S.right)); await phone.see('.quick-reveal .quick-answer'); await phone.wait(1500); await phone.look('quick reveal');
      S = await phone.game();
      assert.equal(S.rope, 1); assert.deepEqual(S.won, [0, 1]);
      assert.equal(await phone.text('.p0 .quick-card b'), S.log[0].title);
      // One tap starts the next song. Bo again: two in a row are one pull each, and the game is not over after two songs.
      S = await next(phone, 1);
      assert.equal(S.round, 1); assert.ok(!await phone.has('.quick-roll'), 'one song is no roll yet');
      await phone.press(opt(1, S.right)); await phone.see('.quick-reveal .quick-answer'); await phone.wait(1500);
      S = await phone.game(); assert.deepEqual([S.rope, S.done, S.result.pull], [2, false, 1]);
      assert.equal(await phone.text('.p0 .quick-next'), 'Next song');
      // His third in a row pulls double, all the way.
      S = await next(phone, 1);
      assert.equal(S.round, 2); await phone.see('.p1 .quick-roll'); await phone.look('quick on a roll');
      await phone.press(opt(1, S.right)); await phone.see('.quick-home1.quick-in'); await phone.wait(2000); await phone.look('quick won');
      S = await phone.game();
      assert.equal(S.rope, 4); assert.ok(S.done); assert.equal(S.result.pull, 2);
      await phone.press('.p0 .quick-next'); await phone.see('.over.p1'); await phone.wait(400); await phone.look('quick over');
      assert.deepEqual(S.won, [0, 4]);
      await phone.press('[data-act="start"]'); await phone.see('.table.quick.quick-ready');
      assert.equal((await phone.game()).rope, 0, 'Play again starts a new game');
    }
  });

  test('game quick: two fingers at once, a resting finger, double taps, passes and a reload', { clientId: '' }, async world => {
    const phone = await startMode(world, 'quick', { options: { goal: 7 } });
    let S = await start(phone);
    // Both fingers land in the same instant, Bo on the right title and Ann on a wrong one: Bo has it, once.
    await fingers(phone, [await centre(phone, opt(0, wrongOf(S))), await centre(phone, opt(1, S.right))]);
    await phone.see('.quick-reveal'); S = await phone.game();
    assert.deepEqual([S.result.by, S.won, S.rope], [1, [0, 1], 1]);
    // Both on the right title in the same instant: the first finger wins, and only one of them.
    await phone.wait(1300); S = await next(phone);
    await fingers(phone, [await centre(phone, opt(0, S.right)), await centre(phone, opt(1, S.right))]);
    await phone.see('.quick-reveal'); S = await phone.game();
    assert.deepEqual([S.result.by, S.won, S.rope], [0, [1, 1], 0]);
    // Bo rests a finger on his half; Ann's tap still counts.
    await phone.wait(1300); S = await next(phone);
    const rest = await centre(phone, '.p1 .quick-say');
    await fingers(phone, [rest], [rest, await centre(phone, opt(0, S.right))]);
    await phone.see('.quick-reveal'); S = await phone.game();
    assert.deepEqual([S.result.by, S.rope, S.result.pull], [0, -1, 1], 'two in a row are no double pull yet');
    // A double tap on Next starts one song and picks nothing. Nor does Bo's tap on his own Next button a moment later,
    // where the titles of the new song come up: they stay away until that tap is over.
    await phone.wait(1300);
    const spot = await centre(phone, '.p1 .quick-next');
    const tapped = Date.now(); await phone.twice('.p0 .quick-next', 120);
    // About 0.7, 1.0 and 1.3 s after Ann's tap. On a slow machine a tap that would come later than that is left out.
    for (const at of [700, 1000, 1300]) { await phone.wait(Math.max(0, tapped + at - Date.now())); if (Date.now() - tapped < 1400) await phone.page.touchscreen.tap(spot.x, spot.y); }
    assert.ok(await phone.has('.record.playing'), 'the song plays while the titles wait');
    await live(phone); S = await phone.game();
    assert.deepEqual([S.round, S.phase, S.wrong, S.passed], [3, 'pick', [-1, -1], [false, false]]);
    // A double tap on Pass is one pass: it does not undo itself.
    await phone.twice('.quick-pass[data-p="0"]', 120); await phone.wait(300);
    assert.deepEqual((await phone.game()).passed, [true, false]);
    await phone.wait(300); await phone.press('.quick-pass[data-p="0"]'); await phone.gone('.p0.quick-out');
    // Both pass: skipped, nothing moves. A pass can be taken back first.
    await phone.press('.quick-pass[data-p="0"]'); await phone.see('.p0.quick-out'); await phone.look('quick passed');
    await phone.wait(500); await phone.press('.quick-pass[data-p="0"]'); await phone.gone('.p0.quick-out');
    await phone.press('.quick-pass[data-p="0"]'); await phone.press('.quick-pass[data-p="1"]'); await phone.see('.quick-reveal'); S = await phone.game();
    assert.deepEqual([S.result.why, S.rope, S.log.at(-1).note], ['skipped', -1, 'skipped']);
    await phone.wait(700); await phone.look('quick skipped');
    // Both wrong: nobody. A reload in the middle of the reveal, and again while the titles are up.
    S = await next(phone);
    await phone.press(opt(0, wrongOf(S, 0))); await phone.press(opt(1, wrongOf(S, 1))); await phone.see('.quick-reveal'); await phone.look('quick nobody');
    await phone.page.reload(); await phone.see('.quick-reveal .quick-answer');
    await phone.press('.p0 .quick-next'); await live(phone); S = await phone.game();
    await phone.page.reload(); await phone.see('.quick-pick .quick-opt'); await phone.look('quick after a reload');
    assert.deepEqual((await phone.game()).opts, S.opts, 'the same four titles');
    await phone.press('.quick-puck .record'); await phone.see('.record.playing');
    await phone.press(opt(1, S.right)); await phone.see('.quick-reveal'); S = await phone.game();
    assert.deepEqual([S.result.by, S.rope], [1, 0]);
    // The eight demo tunes run out before the long rope does: the game ends with the record where it is.
    for (let i = S.round + 1; i < S.tracks.length; i++) { await phone.wait(1300); S = await next(phone); await phone.press(opt(i % 2, S.right)); await phone.see('.quick-reveal'); }
    await phone.wait(1300); assert.equal(await phone.text('.p0 .quick-next'), 'See who won');
    await phone.press('.p1 .quick-next'); await phone.see('.over'); await phone.wait(400); await phone.look('quick songs ran out');
    S = await phone.game();
    assert.equal(S.phase, 'over'); assert.equal(S.log.length, 8);
    assert.match(await phone.text('.quick-final p'), /songs ran out/);
  });
}
