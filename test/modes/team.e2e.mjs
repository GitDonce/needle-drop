// Browser tests of Together. Run only these with: ONLY="game team:" node test/e2e.mjs
export default function ({ test, assert, startMode, PHONE, TALL, showTitle }) {
  const SMALL = { ...PHONE, viewport: { width: 320, height: 568 } };
  const opt = (p, i) => `.team-opt[data-p="${p}"][data-i="${i}"]`;
  const rightOf = (S, p) => p === S.titleBy ? S.tright : S.yright;
  const wrongOf = (S, p) => (rightOf(S, p) + 1) % 4;
  const live = phone => phone.see('#app:not(.settling) .team-ask .team-opt');          // the questions are there and react
  const start = async phone => { await phone.press('.team-rec .record'); await live(phone); return phone.game(); };
  const next = async (phone, p = 0) => { await phone.press(`.p${p} .team-next`); await live(phone); return phone.game(); };
  const reveal = async phone => { await phone.see('.team-reveal .team-answer'); await phone.gone('#app.settling'); return phone.game(); };
  // Both answer: `a` and `b` say whether player 0 and 1 are right.
  const both = async (phone, S, a, b) => { await phone.press(opt(0, a ? rightOf(S, 0) : wrongOf(S, 0))); await phone.press(opt(1, b ? rightOf(S, 1) : wrongOf(S, 1))); return reveal(phone); };
  const centre = async (phone, sel) => { const b = await phone.page.locator(sel).first().boundingBox(); return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) }; };
  const fingers = async (phone, points) => {            // real multi-touch: all of them land in the same instant
    const cdp = await phone.context.newCDPSession(phone.page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: points.map((pt, id) => ({ id, ...pt })) });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await cdp.detach();
  };
  const best = phone => phone.page.evaluate(() => JSON.parse(localStorage.getItem('nd-best') ?? '{}').team ?? 0);
  // Nothing on a half tells which option is the right one: every button has the same attributes but its number (a pick that is locked is yellow, right or wrong).
  const plain = async phone => assert.ok(await phone.page.evaluate(() => [0, 1].every(p => new Set([...document.querySelectorAll(`.team-opt[data-p="${p}"]:not(.team-on)`)].map(el =>
    [el.className, el.disabled, ...[...el.attributes].filter(a => !['data-i', 'data-key'].includes(a.name)).map(a => `${a.name}=${a.value}`)].join(' '))).size === 1)), 'the right option looks like the others');

  test('game team: a whole game on three sizes of phone, to the end of the songs, with a record and Play again', { clientId: '' }, async world => {
    for (const device of [SMALL, PHONE, TALL]) {
      const phone = await startMode(world, 'team', { device });
      await phone.see('.table.team.team-ready'); await phone.look('team ready');
      assert.ok(!await phone.has('.team-opt'), 'no questions before the music');
      assert.equal(await phone.page.locator('.team-heart.team-full').count(), 3);
      let S = await start(phone);
      await phone.look('team questions'); await plain(phone);
      // One half has the four titles, the other the four years.
      const tp = S.titleBy, yp = 1 - tp;
      assert.deepEqual(await phone.page.$$eval(`.p${tp} .team-opt b`, els => els.map(e => e.textContent)), S.topts.map(o => o.title));
      assert.deepEqual(await phone.page.$$eval(`.p${yp} .team-opt b`, els => els.map(e => Number(e.textContent))), S.yopts);
      assert.equal(await phone.text(`.p${tp} .team-say`), 'Which song?'); assert.equal(await phone.text(`.p${yp} .team-say`), 'Which year?');
      assert.ok(S.yopts.every((y, i) => !i || y - S.yopts[i - 1] >= 3), 'the years lie apart');
      const html = await phone.page.content();
      assert.ok(!html.includes('<img') || !S.tracks[0].cover, 'no cover before the reveal');
      // The first locks, sees it, and the other still has the time. Then both are right.
      await phone.press(opt(0, rightOf(S, 0))); await phone.see('.p0 .team-opt.team-on');
      assert.equal(await phone.text('.p0 .team-say'), 'Locked. Help Bo!'); assert.equal((await phone.game()).phase, 'ask');
      await phone.look('team one locked'); await plain(phone);
      await phone.press(opt(1, rightOf(S, 1))); S = await reveal(phone); await phone.wait(600); await phone.look('team both right');
      assert.equal(S.result.why, 'both'); assert.ok(S.score >= 200 && S.score <= 300, `two right answers with a little for speed: ${S.score}`);
      assert.equal(await phone.text('.p0 .team-stamp'), 'Both right!'); assert.equal(await phone.text('.p1 .team-card b'), showTitle(S.tracks[0].title));
      assert.equal(Number(await phone.text('.p0 .team-tally b')), S.score);
      // The questions swap. One right: points once, the combo is gone.
      S = await next(phone, 1);
      assert.deepEqual([S.round, S.titleBy, S.combo], [1, yp, 2]); assert.equal(await phone.text(`.p${yp} .team-say`), 'Which song?');
      await phone.see('.team-x'); await phone.look('team combo');
      const before = S.score;
      S = await both(phone, S, true, false); await phone.wait(600); await phone.look('team one right');
      assert.deepEqual([S.result.why, S.combo, S.hearts], ['one', 1, 3]); assert.ok(S.score - before >= 100 && S.score - before <= 150);
      // None right: a heart is gone.
      S = await next(phone, 0); S = await both(phone, S, false, false); await phone.see('.team-seam.team-hit'); await phone.wait(700); await phone.look('team heart gone');
      assert.deepEqual([S.result.why, S.hearts], ['none', 2]); assert.equal(await phone.page.locator('.team-heart.team-full').count(), 2);
      assert.equal(await phone.text('.p1 .team-stamp'), 'Missed');
      // Song four, then the boss: half the time, double points.
      S = await next(phone, 1); S = await both(phone, S, true, true);
      await phone.press('.p0 .team-next'); await phone.see('.team-ready .team-bossy'); S = await live(phone).then(() => phone.game());
      assert.deepEqual([S.round, S.boss, S.secs, S.combo], [4, true, 6, 2]); await phone.see('.team-seam.team-boss'); await phone.look('team boss');
      const atBoss = S.score;
      S = await both(phone, S, true, true); assert.equal(S.result.mult, 4); assert.ok(S.score - atBoss >= 800);
      await phone.wait(600); await phone.look('team boss won');
      // The eight demo tunes run out: the end screen is for the team.
      for (let i = S.round + 1; i < S.tracks.length; i++) { S = await next(phone, i % 2); S = await both(phone, S, true, true); }
      assert.equal(S.hearts, 3, 'three in a row gave the heart back');
      assert.equal(await phone.text('.p0 .team-next'), 'See your score');
      await phone.press('.p1 .team-next'); await phone.see('.over.tie.team-over'); await phone.wait(400); await phone.look('team over');
      S = await phone.game();
      assert.deepEqual([S.phase, S.end, S.log.length], ['over', 'songs', 8]);
      assert.equal(Number(await phone.text('.over h1 span:first-child')), S.score); assert.equal(await phone.text('.over h1 span:last-child'), 'New record!');
      assert.match(await phone.text('.team-end'), /songs ran out/); assert.equal(await best(phone), S.score);
      assert.deepEqual(await phone.page.$$eval('.final b', els => els.map(e => Number(e.textContent))), S.got);
      assert.equal(await phone.page.locator('.log li').count(), 8);
      await phone.page.reload(); await phone.see('.over.team-over'); assert.equal(await phone.text('.over h1 span:last-child'), 'New record!', 'still the new record after a reload');
      // Play again: the record to beat is on the table, and a worse game is no record.
      const record = S.score;
      await phone.press('[data-act="start"]'); await phone.see('.table.team.team-ready');
      assert.match(await phone.text('.p0 .team-wait'), new RegExp(`Your record: ${record}`));
      S = await start(phone);
      for (let i = 0; i < 3; i++) { S = await both(phone, S, false, false); if (i < 2) S = await next(phone); }
      assert.deepEqual([S.hearts, S.done], [0, true]); assert.equal(await phone.text('.p0 .team-stamp'), 'Game over');
      await phone.wait(600); await phone.look('team no hearts');
      await phone.press('.p0 .team-next'); await phone.see('.over.team-over'); await phone.wait(400); await phone.look('team over without a record');
      assert.equal(await phone.text('.over h1 span:last-child'), 'points'); assert.match(await phone.text('.team-end'), /hearts are gone/);
      assert.equal(await best(phone), record);
    }
  });

  test('game team: the time runs out, also through a reload; two fingers at once, double taps and a corrected year', { clientId: '' }, async world => {
    const phone = await startMode(world, 'team');
    let S = await start(phone);
    // One answers, then the page is reloaded: the same questions, the lock is still there, and the time went on.
    await phone.twice(opt(1, rightOf(S, 1)), 120); await phone.see('.p1 .team-opt.team-on');
    assert.equal((await phone.game()).phase, 'ask', 'a double tap is one pick');
    await phone.page.reload(); await phone.see('.team-ask .team-opt'); await phone.see('.p1 .team-opt.team-on'); await phone.look('team after a reload');
    const T = await phone.game();
    assert.deepEqual([T.topts, T.yopts, T.picks], [S.topts, S.yopts, [null, rightOf(S, 1)]]);
    assert.ok(!await phone.has('.record.playing'), 'silent after a reload');
    await phone.press('.team-rec .record'); await phone.see('.record.playing');                   // the music comes back
    assert.equal((await phone.game()).phase, 'ask');
    await phone.page.waitForSelector('.team-reveal .team-answer', { timeout: 14_000 }); S = await phone.game();
    assert.deepEqual([S.result.why, S.picks[0], S.hearts], ['one', null, 3], 'no answer is a wrong answer');
    assert.equal(await phone.text('.p0 .team-said'), 'No answer'); await phone.wait(600); await phone.look('team time up');
    // A double tap on Next starts one song and picks nothing.
    await phone.see('#app:not(.settling) .p0 .team-next'); await phone.twice('.p0 .team-next', 120); await live(phone); S = await phone.game();
    assert.deepEqual([S.round, S.phase, S.picks], [1, 'ask', [null, null]]);
    // Both fingers land in the same instant, both right: judged once.
    await fingers(phone, [await centre(phone, opt(0, rightOf(S, 0))), await centre(phone, opt(1, rightOf(S, 1)))]);
    S = await reveal(phone);
    assert.deepEqual([S.result.why, S.streak, S.log.length], ['both', 1, 2]);
    // "Wrong year?" at the reveal: far enough off, and the year player was wrong after all. Back again, and the points are back.
    const score = S.score, year = S.tracks[1].year, yp = 1 - S.titleBy;
    assert.ok(await phone.has('.p0 .fix') && !await phone.has('.p1 .fix'));
    const far = S.yopts[S.yright === 0 ? 1 : S.yright - 1], step = far > year ? 1 : -1;
    for (let y = year; y !== far; y += step) await phone.press(`.fix [data-n="${step}"]`);
    await phone.until(([y]) => JSON.parse(sessionStorage.getItem('nd-session')).G.S.tracks[1].year === y, [far]); S = await phone.game();
    assert.deepEqual([S.result.why, S.result.right[yp], S.streak], ['one', false, 0]); assert.ok(S.score < score);
    assert.equal(await phone.text('.p0 .team-stamp'), 'One right'); await phone.look('team year corrected');
    for (let y = far; y !== year; y -= step) await phone.press(`.fix [data-n="${-step}"]`);
    await phone.until(([y]) => JSON.parse(sessionStorage.getItem('nd-session')).G.S.tracks[1].year === y, [year]); S = await phone.game();
    assert.deepEqual([S.result.why, S.score, S.streak], ['both', score, 1]);
    // A reload at the reveal, and on: nobody answers the next two songs and the last one, the hearts are gone.
    await phone.page.reload(); await phone.see('.team-reveal .team-answer');
    S = await next(phone, 1); assert.equal(S.round, 2);
    S = await both(phone, S, false, false); S = await next(phone); S = await both(phone, S, false, false); S = await next(phone);
    assert.deepEqual([S.hearts, S.boss, S.secs], [1, true, 6]);
    await phone.page.waitForSelector('.team-reveal .team-answer', { timeout: 9_000 }); S = await phone.game();     // the boss takes the last heart by time alone
    assert.deepEqual([S.result.why, S.hearts, S.done, S.picks], ['none', 0, true, [null, null]]);
    await phone.see('#app:not(.settling) .p1 .team-next'); await phone.wait(600); await phone.twice('.p1 .team-next', 120); await phone.see('.over.team-over'); await phone.wait(400); await phone.look('team hearts gone');
    S = await phone.game();
    assert.deepEqual([S.phase, S.end, S.log.length], ['over', 'hearts', 5]); assert.equal(await best(phone), S.score);
    assert.ok(await phone.has('[data-act="start"]') && await phone.has('[data-act="tosetup"]') && await phone.has('[data-act="leave"]'), 'Play again, Change game and Home');
  });
}
