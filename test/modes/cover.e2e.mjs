// Browser tests of Blurry cover. Run only these with: ONLY="game cover:" node test/e2e.mjs
export default function ({ test, assert, startMode, Person, signIn, PHONE, TALL, showTitle }) {
  const buzz = p => `.cover-buzz[data-p="${p}"]`, opt = i => `.cover-opt[data-i="${i}"]`;
  const wrongOf = (S, n = 0) => [0, 1, 2, 3].filter(i => i !== S.right && !S.wrong.includes(i))[n];
  const playing = async phone => { await phone.see('#app:not(.settling) .cover-look:not(.cover-quiet)'); return phone.game(); };
  const start = async phone => { await phone.press('.cover-rec .record'); return playing(phone); };
  const slam = async (phone, p) => { await phone.press(buzz(p)); await phone.see('#app:not(.settling) .cover-pick .cover-opt'); return phone.game(); };
  const next = async phone => { await phone.gone('.flash'); await phone.gone('#app.settling'); await phone.press('[data-m="next"]'); return playing(phone); };
  const centre = async (phone, sel) => { const b = await phone.page.locator(sel).first().boundingBox(); return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) }; };
  // What the canvas holds: its size and its different colours.
  const pixels = phone => phone.page.evaluate(() => {
    const c = document.querySelector('.cover-art'), d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, all = new Set();
    for (let i = 0; i < d.length; i += 4) all.add(`${d[i]},${d[i + 1]},${d[i + 2]},${d[i + 3]}`);
    return { size: [c.width, c.height], colours: [...all] };
  });
  // Before the reveal: no picture but the canvas, and neither the title nor the address of the cover anywhere in the page.
  const hidden = async (phone, { titles = true } = {}) => {
    const S = await phone.game(), t = S.tracks[S.round], page = await phone.page.content();
    assert.ok(!await phone.has('main img'), 'no image in the page'); assert.ok(!page.includes('i.scdn.co') && !(t.cover && page.includes(t.cover)), 'no address of a cover');
    if (titles) assert.ok(!page.includes(showTitle(t.title)), 'the title is not in the page');
    assert.ok(!page.includes(String(t.year)), 'the year is not in the page');
    const px = await pixels(phone);
    assert.deepEqual(px.size, [24, 24], 'the canvas holds 24 by 24 points and never more');
    return px;
  };
  const step = (phone, n) => phone.until(n => JSON.parse(sessionStorage.getItem('nd-session')).G.S.step >= n, n);

  test('game cover: a whole game on both sizes of phone, with a lockout, a sharper cover and Play again', { clientId: '' }, async world => {
    for (const device of [{ ...PHONE, viewport: { width: 320, height: 568 } }, TALL]) {       // the smallest phone and a tall one; 360x640 is in the next test
      const phone = await startMode(world, 'cover', { device, options: { goal: 10 } });
      await phone.see('.table.cover.cover-ready'); await phone.look('cover ready');
      assert.ok(!await phone.has('.cover-buzz') && !await phone.has('.cover-opt'), 'nothing to slam before the music');
      let S = await start(phone);
      assert.deepEqual([S.drawn, S.art, S.step], [true, true, 0], 'demo tunes get a drawn cover');
      await phone.wait(250); await phone.look('cover look');
      let px = await hidden(phone);
      assert.ok(px.colours.length > 1 && px.colours.length <= 16, `the first step is 4 by 4 pixels, not ${px.colours.length} colours`);
      // Ann slams: the song stops, only she gets the four titles. A wrong one locks her out and the song goes on for Bo.
      S = await slam(phone, 0);
      assert.deepEqual([S.phase, S.by], ['pick', 0]); await phone.see('.cover-quiet'); await phone.look('cover pick');
      assert.ok(await phone.has('.p0 .cover-opt') && !await phone.has('.p1 .cover-opt'), 'the titles are on the half of the one who slammed');
      await hidden(phone, { titles: false });
      const cut = await phone.page.$$eval('.cover-opt', els => els.filter(el => { const r = el.getBoundingClientRect(), a = el.querySelector('b').getBoundingClientRect(), b = el.querySelector('small').getBoundingClientRect(); return a.top < r.top || b.bottom > r.bottom + .5 || b.top < a.bottom - .5; }).map(el => el.textContent));
      assert.deepEqual(cut, [], 'no title is cut off or lies over its second line');
      await phone.press(opt(wrongOf(S))); await phone.see('.cover-half.p0.cover-out'); S = await playing(phone);
      assert.deepEqual([S.out, S.scores], [[true, false], [0, 0]]); assert.ok(!await phone.has('.flash'), 'a wrong pick does not stop the other player');
      await phone.look('cover locked out');
      { const at = await centre(phone, buzz(0)); await phone.page.touchscreen.tap(at.x, at.y); }
      assert.equal((await phone.game()).phase, 'look', 'locked out means locked out');
      // After five seconds of the song the cover is one step sharper, and worth one point less.
      await step(phone, 1); await phone.wait(150);
      px = await hidden(phone);
      assert.ok(px.colours.length > 4 && px.colours.length <= 36, `the second step is 6 by 6 pixels, not ${px.colours.length} colours`);
      assert.equal(await phone.text('.p1 .cover-pts i'), '4'); await phone.look('cover sharper');
      S = await slam(phone, 1);
      assert.ok(await phone.page.locator(`.p1 ${opt(S.wrong[0])}`).isDisabled(), 'the title that was wrong is gone');
      await phone.press(opt(S.right)); await phone.see('.flash.hit.p1'); await phone.see('.cover-reveal'); S = await phone.game();
      assert.deepEqual([S.result, S.scores], [{ by: 1, pts: 4, why: 'won' }, [0, 4]]);
      await phone.gone('.flash'); await phone.wait(700); await phone.look('cover reveal');
      assert.equal(await phone.text('.answer-text h1'), S.log[0].title); assert.match(await phone.text('.cover-line'), /\+4 Bo got it/);
      // One tap starts the next song. Bo slams at once: five points, twice, and that is the game.
      S = await next(phone); assert.equal(S.round, 1);
      S = await slam(phone, 1); await phone.press(opt(S.right)); await phone.see('.cover-reveal');
      S = await next(phone); S = await slam(phone, 1); await phone.press(opt(S.right)); await phone.see('.cover-reveal'); S = await phone.game();
      assert.deepEqual([S.scores, S.done], [[0, 14], true]);
      await phone.gone('.flash'); await phone.gone('#app.settling'); assert.equal(await phone.text('[data-m="next"]'), 'See who won');
      await phone.press('[data-m="next"]'); await phone.see('.over.p1'); await phone.wait(400); await phone.look('cover over');
      assert.equal(await phone.page.locator('.log li').count(), 3);
      await phone.press('[data-act="start"]'); await phone.see('.table.cover.cover-ready');
      assert.deepEqual((await phone.game()).scores, [0, 0], 'Play again starts a new game');
    }
  });

  test('game cover: two fingers at once, a double tap, too late, reloads, passes and running out of songs', { clientId: '' }, async world => {
    const phone = await startMode(world, 'cover', { options: { goal: 25 } });
    let S = await start(phone);
    // Both slam in the same instant: one of them has it, once. Nobody picks: after six seconds that player is out and the song goes on.
    const cdp = await phone.context.newCDPSession(phone.page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ id: 0, ...await centre(phone, buzz(0)) }, { id: 1, ...await centre(phone, buzz(1)) }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await cdp.detach();
    await phone.see('.cover-pick .cover-opt'); S = await phone.game();
    const first = S.by, second = 1 - first;
    assert.deepEqual([S.phase, S.buzz, await phone.page.locator('.cover-opts').count()], ['pick', 1, 1]);
    await phone.see(`.cover-half.p${first}.cover-out`); S = await playing(phone);
    assert.deepEqual([S.out[first], S.out[second], S.wrong], [true, false, []], 'too late locks out');
    // A double tap on the big button is one slam and picks no title.
    await phone.twice(buzz(second), 120); await phone.see('#app:not(.settling) .cover-pick .cover-opt'); await phone.wait(300); S = await phone.game();
    assert.deepEqual([S.phase, S.by, S.wrong, S.buzz], ['pick', second, [], 2]);
    // A reload while picking: the same four titles, and the pick still counts.
    await phone.page.reload(); await phone.see('.cover-pick .cover-opt'); await phone.wait(300); await phone.look('cover pick after a reload');
    assert.deepEqual((await phone.game()).opts, S.opts);
    assert.ok((await pixels(phone)).colours.length > 1, 'the frozen cover is drawn again');
    await phone.press(opt(S.right)); await phone.see('.cover-reveal'); S = await phone.game();
    assert.equal(S.result.by, second); assert.equal(S.scores[second], S.result.pts);
    const had = S.scores;
    // A reload while the song plays: silence, the cover as it was, and the record carries on.
    S = await next(phone); await step(phone, 1);
    await phone.page.reload(); await phone.see('.cover-look.cover-quiet .cover-rec .record'); await phone.wait(300); await phone.look('cover silent after a reload');
    assert.ok((await pixels(phone)).colours.length > 4, 'the cover is as sharp as before');
    assert.equal(await phone.text('.p0 .cover-say'), 'Tap the record to go on');
    S = await start(phone); assert.deepEqual([S.round, S.step >= 1, S.at >= 5], [1, true, true]);
    // A pass can be taken back. Both pass: skipped, nobody scores.
    await phone.press('.cover-pass[data-p="0"]'); await phone.see('.p0.cover-out'); await phone.look('cover passed');
    assert.match(await phone.text('.p0 .cover-say'), /Skips in \d/);
    await phone.wait(500); await phone.press('.cover-pass[data-p="0"]'); await phone.gone('.p0.cover-out');
    await phone.press('.cover-pass[data-p="0"]'); await phone.press('.cover-pass[data-p="1"]'); await phone.see('.cover-reveal'); S = await phone.game();
    assert.deepEqual([S.result.why, S.scores, S.log.at(-1).note], ['skipped', had, 'skipped']);
    assert.match(await phone.text('.cover-line'), /Skipped/); await phone.wait(700); await phone.look('cover skipped');
    // Both wrong: nobody.
    S = await next(phone);
    S = await slam(phone, 0); await phone.press(opt(wrongOf(S))); await playing(phone);
    S = await slam(phone, 1); await phone.press(opt(wrongOf(S))); await phone.see('.cover-reveal'); S = await phone.game();
    assert.deepEqual([S.result.why, S.scores], ['nobody', had]); await phone.wait(700); await phone.look('cover nobody');
    // The eight demo tunes run out long before 25 points: the game ends with the points there are.
    for (let i = S.round + 1; i < S.tracks.length; i++) { S = await next(phone); await phone.press('.cover-pass[data-p="1"]'); await phone.press('.cover-pass[data-p="0"]'); await phone.see('.cover-reveal'); }
    await phone.gone('#app.settling'); assert.equal(await phone.text('[data-m="next"]'), 'See who won');
    await phone.press('[data-m="next"]'); await phone.see('.over'); await phone.wait(400); await phone.look('cover songs ran out');
    S = await phone.game();
    assert.deepEqual([S.phase, S.log.length, S.done], ['over', 8, false]);
    assert.match(await phone.text('.cover-ran'), /songs ran out/);
  });

  test('game cover: a real cover is only ever big pixels, and covers that do not load are drawn instead', async world => {
    // A cover in four colours, served the way Spotify serves its pictures: readable from another site.
    const quarters = '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300"><rect width="150" height="150" fill="#f00"/><rect x="150" width="150" height="150" fill="#0f0"/><rect y="150" width="150" height="150" fill="#00f"/><rect x="150" y="150" width="150" height="150" fill="#fff"/></svg>';
    const open = async answer => {
      const phone = await Person.open(world, PHONE);
      await phone.context.route('https://i.scdn.co/**', answer);
      await phone.page.goto(world.origin); await phone.see('.modes');
      await phone.type('#name', 'Ann'); await phone.press('[data-act="new"][data-mode="shared"]'); await phone.type('#name1', 'Bo');
      await phone.press('.game[data-id="cover"]'); await phone.see('.game[data-id="cover"][aria-pressed="true"]');
      await phone.press('[data-act="opt"][data-opt="goal"][data-value="10"]');
      await signIn(phone, '[data-act="signin"]', 'ann');
      await phone.press('[data-act="start"]'); await phone.gone('.busy'); await phone.gone('.setup');
      return phone;
    };
    const phone = await open(route => route.fulfill({ contentType: 'image/svg+xml', headers: { 'access-control-allow-origin': '*' }, body: quarters }));
    await phone.see('.table.cover.cover-ready');
    let S = await start(phone);
    assert.deepEqual([S.round, S.drawn, S.art], [0, false, false]); assert.match(S.tracks[0].cover, /^https:\/\/i\.scdn\.co\//);
    await phone.wait(250);
    let px = await hidden(phone);
    assert.deepEqual(px.colours.sort(), ['0,0,255,255', '0,255,0,255', '255,0,0,255', '255,255,255,255'], 'the cover itself, as huge pixels');
    S = await slam(phone, 0); await hidden(phone, { titles: false }); await phone.look('cover pick with Spotify');
    await phone.press(opt(S.right)); await phone.see('.cover-reveal'); S = await phone.game();
    assert.deepEqual(S.scores, [5, 0]);
    assert.equal(await phone.page.getAttribute('.sleeve img', 'src'), S.tracks[0].cover, 'the whole cover only at the reveal');
    S = await next(phone); assert.equal(S.round, 1); await hidden(phone);

    // The same game where no picture loads: the first song is left out without a word, then the game draws its own covers.
    const other = await open(route => route.abort());
    await other.see('.table.cover.cover-ready'); await other.wait(400);
    S = await start(other);
    assert.deepEqual([S.round, S.drawn, S.art, S.log.length, S.phase], [1, true, true, 0, 'look']);
    await other.wait(250); px = await hidden(other);
    assert.ok(px.colours.length > 1 && px.colours.length <= 16); await other.look('cover drawn for Spotify songs');
    S = await slam(other, 1); await other.press(opt(S.right)); await other.see('.cover-reveal');
    assert.deepEqual((await other.game()).scores, [0, 5]);
    // Nobody slams: the cover gets as sharp as it gets, 24 by 24, and the song plays on for as long as they like, until both pass.
    S = await next(other); const round = S.round;
    await other.page.waitForFunction(() => JSON.parse(sessionStorage.getItem('nd-session')).G.S.step === 4, null, { timeout: 26_000 }); await other.wait(200);
    px = await hidden(other); assert.ok(px.colours.length > 36, 'the last step'); assert.equal(await other.text('.p0 .cover-pts'), '1point'); await other.look('cover at its sharpest');
    await other.wait(12_000); S = await other.game(); assert.deepEqual([S.round, S.phase], [round, 'look'], 'still going after more than 30 seconds'); await playing(other);
    await other.press('.cover-pass[data-p="0"]'); await other.press('.cover-pass[data-p="1"]'); await other.see('.cover-reveal'); S = await other.game();
    assert.deepEqual([S.round, S.result, S.scores], [round, { by: null, pts: 0, why: 'skipped' }, [0, 5]]);
  });
}
