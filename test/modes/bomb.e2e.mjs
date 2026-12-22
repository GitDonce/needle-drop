// Browser tests of Bomb. Run only these with: ONLY="game bomb:" node test/e2e.mjs
export default function ({ test, assert, startMode, PHONE, TALL }) {
  const SMALL = { ...PHONE, viewport: { width: 320, height: 568 } };
  const opt = i => `.bomb-opt[data-i="${i}"]`;
  const wrongOf = (S, n = 0) => [0, 1, 2, 3].filter(i => i !== S.right)[n];
  const live = phone => phone.see('#app:not(.settling) .bomb-live .bomb-opt');        // the song sounds, the titles react
  // A finger does not wait until a shaking title stands still.
  const tap = async (phone, sel) => { const b = await phone.page.locator(sel).first().boundingBox(); await phone.page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); };
  const light = async phone => { await phone.press('.bomb-ball'); await live(phone); return phone.game(); };
  // The fuse is 20 to 45 seconds: the tests cut it short in the saved game and reload, as a player may at any moment.
  const fuse = async (phone, ms) => {
    await phone.page.evaluate(ms => { const all = JSON.parse(sessionStorage.getItem('nd-session')); all.G.S.left = ms; sessionStorage.setItem('nd-session', JSON.stringify(all)); }, ms);
    await phone.page.reload(); await phone.see('.table.bomb');
  };
  const holderHas = async (phone, S) => {
    assert.equal(await phone.page.locator(`.half.p${S.holder} .bomb-opt`).count(), 4, 'the holder has four titles');
    assert.equal(await phone.page.locator(`.half.p${1 - S.holder} .bomb-opt`).count(), 0, 'the other player has none');
  };

  test('game bomb: a whole game on three sizes of phone: passes, a wrong title, two booms and Play again', { clientId: '' }, async world => {
    for (const device of [SMALL, PHONE, TALL]) {
      const phone = await startMode(world, 'bomb', { device, options: { lives: 2 } });
      await phone.see('.table.bomb.bomb-cue'); await phone.look('bomb ready');
      assert.ok(!await phone.has('.bomb-opt'), 'no titles before the music');
      let S = await light(phone);
      await holderHas(phone, S); await phone.look('bomb titles');
      const page = await phone.page.content();
      assert.ok(!page.includes(String(S.tracks[0].year)), 'the year is not in the page');
      assert.ok(!page.includes(String(S.left)), 'the fuse is not in the page');
      assert.deepEqual(await phone.page.$$eval('.bomb-opt b', els => els.map(e => e.textContent)), S.opts.map(o => o.title));
      // A wrong title: it goes, 3 seconds burn, and the same player still holds the bomb. A double tap counts once.
      const first = S.holder, left = S.left;
      await phone.twice(opt(wrongOf(S)), 120); await phone.see('.bomb-opt.bomb-no'); await phone.see('.bomb-cut'); await phone.look('bomb wrong');
      S = await phone.game();
      assert.deepEqual([S.holder, S.gone.length, S.round], [first, 1, 0]);
      assert.ok(S.left <= left - 3000 && S.left > left - 6000, `3 seconds burnt once: ${left} to ${S.left}`);
      // The right title: the bomb slides over and the next song starts by itself, with new titles for the other player.
      await phone.twice(opt(S.right), 120); await live(phone); S = await phone.game();
      assert.deepEqual([S.holder, S.round, S.passes[first], S.gone], [1 - first, 1, 1, []]);
      await holderHas(phone, S); await phone.see('.bomb-safe'); await phone.wait(600); await phone.look('bomb passed');
      const burning = S.left; await phone.wait(1300);
      assert.ok((await phone.game()).left < burning, 'the fuse burns while the song sounds');
      // The fuse is nearly gone: faster ticks, then it blows up on the holder.
      await fuse(phone, 6500);
      assert.ok(!await phone.has('.bomb-opt'), 'after a reload the titles wait for the music');
      const waited = (await phone.game()).left; await phone.wait(700);
      assert.equal((await phone.game()).left, waited, 'nothing burns in silence');
      await phone.look('bomb after a reload');
      await light(phone); await phone.page.waitForSelector('.bomb-l3', { timeout: 20_000 }); await phone.look('bomb any moment');
      await phone.see('.bomb-reveal .bomb-answer'); S = await phone.game();
      assert.deepEqual([S.result, S.lives[1 - first], S.lives[first]], [{ why: 'boom', by: 1 - first }, 1, 2]);
      await phone.see('.flash'); await phone.gone('.flash'); await phone.wait(900); await phone.look('bomb boom');
      assert.equal(await phone.text(`.p${first} .bomb-card b`), S.log.at(-1).title);
      assert.equal(await phone.text('.p0 .bomb-next'), 'Next bomb');
      // The loser holds the next bomb first. A double tap on the button starts one song.
      await phone.twice(`.p${1 - first} .bomb-next`, 120); await live(phone); S = await phone.game();
      assert.deepEqual([S.holder, S.round, S.bombs, S.gone], [1 - first, 2, 2, []]);
      assert.ok(S.left > 15_000, 'a new fuse');
      // The last life.
      await fuse(phone, 1200); await light(phone);
      await phone.see('.bomb-reveal .bomb-answer'); await phone.gone('.flash'); await phone.wait(900);
      assert.equal(await phone.text('.p1 .bomb-next'), 'See who won'); await phone.look('bomb last life');
      await phone.press('.p0 .bomb-next'); await phone.see(`.over.p${first}`); await phone.wait(400); await phone.look('bomb over');
      assert.match(await phone.text('.bomb-final p'), /last bomb blew up on/);
      S = await phone.game(); assert.equal(S.lives[1 - first], 0);
      await phone.press('[data-act="start"]'); await phone.see('.table.bomb.bomb-cue');
      assert.deepEqual((await phone.game()).lives, [2, 2], 'Play again starts a new game');
    }
  });

  test('game bomb: the other player cannot tap, a reload, a wrong title that sets it off, and the songs run out', { clientId: '' }, async world => {
    const phone = await startMode(world, 'bomb', { options: { lives: 5 } });
    let S = await light(phone);
    // The player without the bomb taps all over their half, and on the bomb: nothing happens.
    const half = await phone.page.locator(`.half.p${1 - S.holder}`).boundingBox(), ball = await phone.page.locator('.bomb-ball').boundingBox();
    for (const [x, y] of [[.5, .3], [.6, .5], [.7, .7]]) await phone.page.touchscreen.tap(half.x + half.width * x, half.y + half.height * y);
    await phone.page.touchscreen.tap(ball.x + ball.width / 2, ball.y + ball.height / 2);
    let now = await phone.game();
    assert.deepEqual([now.holder, now.round, now.gone, now.phase], [S.holder, 0, [], 'hot']);
    // A reload in the middle of a song: the same titles, and it goes on from a tap on the bomb.
    await phone.page.reload(); await phone.see('.table.bomb.bomb-hot'); assert.ok(!await phone.has('.bomb-opt'));
    now = await light(phone); assert.deepEqual(now.opts, S.opts, 'the same four titles');
    // Two wrong titles with little fuse left: the second one sets it off.
    await fuse(phone, 5000); S = await light(phone);
    await tap(phone, opt(wrongOf(S, 0))); await phone.see('.bomb-opt.bomb-no');
    assert.equal((await phone.game()).phase, 'hot');
    await tap(phone, opt(wrongOf(S, 1))); await phone.see('.bomb-reveal .bomb-answer'); now = await phone.game();
    assert.deepEqual([now.result.by, now.lives[S.holder]], [S.holder, 4]);
    await phone.gone('.flash'); await phone.wait(900); await phone.look('bomb set off');
    // A reload at the reveal, then on. The eight demo tunes run out before the lives do.
    await phone.page.reload(); await phone.see('.bomb-reveal .bomb-answer');
    await phone.press('.p0 .bomb-next'); await live(phone); S = await phone.game();
    assert.equal(S.holder, now.result.by, 'the loser holds first');
    for (let i = S.round; i < S.tracks.length - 1; i++) { await phone.press(opt(S.right)); await live(phone); S = await phone.game(); assert.equal(S.round, i + 1); }
    await phone.look('bomb last song');
    await phone.press(opt(S.right)); await phone.see('.over'); await phone.wait(400); await phone.look('bomb songs ran out');
    S = await phone.game();
    assert.deepEqual([S.phase, S.log.length, S.result], ['over', 8, { why: 'dry' }]);
    assert.match(await phone.text('.bomb-final p'), /songs ran out/);
    assert.ok(await phone.has(`.over.p${1 - now.result.by}`), 'more lives wins');
  });
}
