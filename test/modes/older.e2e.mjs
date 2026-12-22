// Browser tests of Older or newer. Run only these with: ONLY="game older:" node test/e2e.mjs
export default function ({ test, assert, startMode, PHONE, TALL }) {
  const rel = (S, i = S.round) => S.tracks[i].year < S.card ? 'older' : 'newer';
  const other = c => c === 'older' ? 'newer' : 'older';
  const pick = (phone, p, choice) => phone.press(`.older-pick.${choice}[data-p="${p}"]`);
  // Nothing on the page may give the song or a locked answer away.
  const secret = async (phone, S) => {
    const t = S.tracks[S.round], page = (await phone.page.content()).toLowerCase();
    assert.ok(!page.includes(t.title.toLowerCase()) && !page.includes(t.artists[0].toLowerCase()), 'no title or artist before the reveal');
    const mid = await phone.page.locator('main').innerHTML();
    if (t.year !== S.card) assert.ok(!mid.includes(String(t.year)), 'no year before the reveal');
  };

  test('game older: a whole game on both sizes of phone, secret picks, one reveal for both', { clientId: '' }, async world => {
    for (const device of [PHONE, TALL]) {
      const phone = await startMode(world, 'older', { device });
      await phone.see('.table.older'); await phone.look('older ready');
      let S = await phone.game();
      assert.equal(S.round, 0); assert.deepEqual(S.lives, [3, 3]);
      assert.equal(await phone.text('.older-card b:last-child'), String(S.card));
      assert.ok(!await phone.has('.older-pick'), 'no picking before the music');
      await phone.press('.record'); await phone.see('.older-pick'); await phone.look('older picking');
      await secret(phone, S);
      // Ann is always right, Bo always wrong: Bo is out after three songs.
      for (let song = 0; song < 3; song++) {
        S = await phone.game();
        const right = rel(S);
        await pick(phone, 1, other(right));
        await phone.see('.half.p1 .locked'); assert.ok(await phone.has('.older-pick[data-p="0"]'));
        const far = await phone.page.locator('.half.p1').innerHTML();
        assert.ok(!/older|newer/i.test(far.replace(/older-[a-z]+/g, '')), 'a locked half does not say which');
        await secret(phone, S);
        if (!song) await phone.look('older one locked');
        await pick(phone, 0, right);
        await phone.see('.older-card.new'); await phone.wait(2500); await phone.look(`older reveal ${song}`);
        const now = await phone.game();
        assert.equal(now.phase, 'reveal'); assert.deepEqual(now.result.right, [true, false]);
        assert.deepEqual(now.lives, [3, 2 - song]); assert.deepEqual(now.streak, [song + 1, 0]);
        assert.equal(await phone.text('.half.p0 .older-stamp b'), 'Right'); assert.equal(await phone.text('.half.p1 .older-stamp b'), 'Wrong');
        assert.equal(await phone.text('.half.p0 .older-name b'), now.log[song].title);
        assert.equal(await phone.text('.older-card.new b:last-child'), String(now.tracks[song].year));
        await phone.press('.half.p0 [data-m="next"]');
        if (song < 2) { await phone.see('.older-pick'); assert.equal((await phone.game()).card, now.tracks[song].year, 'the song is the next card'); }
      }
      await phone.see('.over.p0'); await phone.look('older over');
      S = await phone.game();
      assert.deepEqual(S.scores, [6, 0]); assert.equal(S.win, 0); assert.equal(S.why, 'lives');
      assert.match(await phone.text('.older-why'), /Bo ran out of lives\. Ann is still standing/);
      await phone.press('[data-act="start"]'); await phone.see('.table.older');
      assert.equal((await phone.game()).round, 0, 'Play again starts a new game');
      await phone.page.close();
    }
  });

  test('game older: change of mind, both pass, reload, wrong year, and the songs run out', { clientId: '' }, async world => {
    const phone = await startMode(world, 'older');
    await phone.press('.record'); await phone.see('.older-pick');
    // A lock can be taken back as long as the other one is still thinking.
    await pick(phone, 0, 'older'); await phone.see('.half.p0 .locked');
    // The second tap of a double tap does not take it back; a tap a moment later does.
    await phone.press('[data-m="change"][data-p="0"]'); assert.equal((await phone.game()).picks[0], 'older');
    await phone.wait(500);
    await phone.press('[data-m="change"][data-p="0"]'); await phone.see('.older-pick[data-p="0"]');
    // Both pass: the song is skipped, nobody loses anything, and the card stays.
    const card = (await phone.game()).card;
    await phone.press('[data-m="pass"][data-p="0"]'); await phone.see('.half.p0 [data-m="pass"]'); await phone.look('older one passed');
    // A double tap on Pass is one pass: it does not land on Undo and take itself back.
    await phone.wait(500); await phone.press('[data-m="pass"][data-p="0"]'); await phone.see('.older-pick[data-p="0"]');
    await phone.twice('.half.p0 [data-m="pass"]', 120); await phone.wait(300);
    assert.deepEqual((await phone.game()).passed, [true, false]);
    // Bo answers instead of passing too: the song is played, Ann's pass is off and she is asked again. Nothing hangs.
    assert.match(await phone.text('.half.p1 .older-ask'), /Ann passed/);
    await pick(phone, 1, 'older'); await phone.see('.half.p1 .locked'); await phone.see('.older-pick[data-p="0"]');
    let T = await phone.game(); assert.deepEqual([T.phase, T.picks, T.passed], ['listen', [null, 'older'], [false, false]]);
    assert.match(await phone.text('.half.p0 .older-ask'), /Bo is locked/);
    assert.ok(!await phone.has('.half.p0 [data-m="pass"]') && !await phone.has('.half.p1 [data-m="pass"]'), 'no passing once somebody has answered');
    await phone.look('older pass turned down');
    await phone.wait(500); await phone.press('[data-m="change"][data-p="1"]'); await phone.see('.older-pick[data-p="1"]');
    await phone.press('[data-m="pass"][data-p="0"]'); await phone.see('.half.p0 .ready');
    await phone.press('[data-m="pass"][data-p="1"]'); await phone.see('.older-stamp.skip'); await phone.look('older skipped');
    let S = await phone.game();
    assert.equal(S.log[0].note, 'skipped'); assert.deepEqual(S.lives, [3, 3]);
    await phone.press('.half.p1 [data-m="next"]'); await phone.see('.older-pick');
    assert.equal((await phone.game()).card, card);
    // A reload with one answer locked: it is still locked and still secret, and the record starts the song again.
    S = await phone.game();
    await pick(phone, 1, rel(S)); await phone.see('.half.p1 .locked');
    await phone.page.reload(); await phone.see('.half.p1 .locked'); await phone.see('.older-pick[data-p="0"]'); await phone.look('older after reload');
    await phone.press('.record');
    await pick(phone, 0, rel(S)); await phone.see('.older-card.new'); await phone.wait(2300);
    S = await phone.game();
    assert.deepEqual(S.result.right, [true, true]); assert.deepEqual(S.scores, [1, 1]);
    // "Wrong year?" until the song lands on the other side of the card: both are wrong now.
    const t = S.tracks[S.round], steps = Math.abs(t.year - S.card) + 1, n = t.year >= S.card ? '-1' : '1';
    for (let i = 0; i < steps; i++) await phone.press(`[data-act="fixyear"][data-n="${n}"]`);
    await phone.until(() => JSON.parse(sessionStorage.getItem('nd-session')).G.S.result.right.every(x => !x));
    S = await phone.game();
    assert.deepEqual(S.lives, [2, 2]); assert.deepEqual(S.scores, [0, 0]);
    assert.equal(await phone.text('.half.p0 .older-stamp b'), 'Wrong'); await phone.look('older corrected');
    // A reload at the reveal, then on to the last song: the game ends when the songs are gone.
    await phone.page.reload(); await phone.see('.older-stamp.wrong'); await phone.look('older reveal after reload');
    for (;;) {
      S = await phone.game();
      if (S.phase === 'over') break;
      if (S.phase === 'reveal') { await phone.press('.half.p0 [data-m="next"]'); await phone.wait(500); continue; }
      await phone.see('.older-pick[data-p="0"]');
      await pick(phone, 0, rel(S)); await pick(phone, 1, rel(S)); await phone.see('.older-card.new'); await phone.wait(2300);
    }
    await phone.see('.over'); await phone.look('older out of songs');
    assert.equal(S.why, 'songs'); assert.equal(S.round, S.tracks.length - 1);
    assert.match(await phone.text('.older-why'), /No songs left/);
  });
}
