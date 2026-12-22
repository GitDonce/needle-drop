// Browser tests of Timeline. Run only these with: ONLY="game timeline:" node test/e2e.mjs
export default function ({ test, assert, startMode, PHONE, TALL, showTitle }) {
  const rowYears = (S, p) => S.rows[p].map(i => S.tracks[i].year);
  const rightGap = (S, p) => { const y = S.tracks[S.round].year, row = rowYears(S, p); let g = 0; while (g < row.length && row[g] < y) g++; return g; };
  const wrongGap = (S, p) => (rowYears(S, p)[0] < S.tracks[S.round].year ? 0 : S.rows[p].length);
  const facing = async (phone, p) => { await phone.see(`.timeline-table.p${p} .timeline-seat${p ? '.far' : ':not(.far)'}`); };
  // Nothing of the song on the table may be in the page before the answer.
  const secret = async phone => {
    const S = await phone.game(), t = S.tracks[S.round], page = await phone.page.evaluate(() => document.querySelector('#app').innerHTML);
    for (const word of [showTitle(t.title), ...t.artists]) assert.ok(!page.includes(word), `"${word}" is not in the page yet`);
    if (!S.rows.flat().some(i => S.tracks[i].year === t.year)) assert.ok(!page.includes(String(t.year)), 'the year is not in the page yet');
    if (t.cover) assert.ok(!page.includes(t.cover));
  };
  // Waits until the song plays (the tap before started it, or the record is tapped) and the gaps can be tapped.
  const listen = async (phone, tap = false) => { if (tap) await phone.press('.record'); await phone.see('.timeline-gap:not([disabled])'); };
  const choose = async (phone, gap) => { await phone.press(`.timeline-gap[data-gap="${gap}"]`); await phone.see(`.timeline-gap.timeline-on[data-gap="${gap}"]`); await phone.see('.timeline-lock:not([disabled])'); };
  const answer = async phone => { await phone.see('.timeline-reveal'); await phone.gone('.flash'); };
  const next = async phone => { await phone.press('[data-m="next"]'); await phone.gone('.timeline-reveal'); };

  test('game timeline: turns, a steal, a reload in the middle and a full row, on both sizes of phone', { clientId: '' }, async world => {
    for (const device of [PHONE, TALL]) {
      const phone = await startMode(world, 'timeline', { device, options: { goal: 5 } });
      await facing(phone, 0); await phone.look('timeline first turn');
      let S = await phone.game();
      assert.deepEqual(S.rows, [[0], [1]]); assert.equal(S.round, 2); assert.equal(S.goal, 5);
      assert.ok(await phone.page.locator('.timeline-gap').first().isDisabled(), 'no placing before the music');
      assert.ok(await phone.page.locator('.timeline-lock').isDisabled());
      await secret(phone);

      // Ann hears her song, changes her mind once and locks the right gap.
      await listen(phone, true); await phone.see('.record.playing'); await phone.look('timeline listening'); await secret(phone);
      await choose(phone, wrongGap(S, 0)); await choose(phone, rightGap(S, 0)); await phone.look('timeline gap chosen');
      await phone.page.reload(); await phone.see(`.timeline-gap.timeline-on[data-gap="${rightGap(S, 0)}"]`);      // the choice survives a reload, in silence
      assert.ok(!await phone.has('.record.playing')); await phone.look('timeline after reload');
      await phone.press('.timeline-lock'); await phone.see('.flash.hit.p0'); await phone.look('timeline right');
      await answer(phone); await phone.look('timeline reveal kept');
      S = await phone.game();
      assert.equal(S.owner, 0); assert.equal(S.rows[0].length, 2);
      assert.equal(await phone.text('.answer-text h1'), showTitle(S.tracks[2].title));
      assert.match(await phone.text('.timeline-verdict'), /Ann keeps it/);

      // The same tap starts Bo's song, and the phone is turned to him. He is wrong, Ann steals.
      await next(phone); await facing(phone, 1); await listen(phone); await phone.see('.record.playing');
      await phone.look('timeline far turn'); await secret(phone);
      S = await phone.game(); assert.equal(S.turn, 1); assert.equal(S.round, 3);
      await choose(phone, wrongGap(S, 1)); await phone.press('.timeline-lock');
      await phone.see('.flash.miss.far'); await facing(phone, 0); await phone.gone('.flash');
      assert.match(await phone.text('.timeline-say'), /Steal it, Ann/); await phone.look('timeline steal'); await secret(phone);
      assert.ok(await phone.has('.record.playing'), 'the song goes on while the other one steals');
      await phone.page.reload(); await facing(phone, 0); assert.equal((await phone.game()).phase, 'steal');
      await choose(phone, rightGap(S, 0)); await phone.look('timeline steal chosen');
      await phone.press('.timeline-lock'); await phone.see('.flash.hit.p0'); await answer(phone); await phone.look('timeline reveal stolen');
      S = await phone.game(); assert.equal(S.owner, 0); assert.equal(S.rows[0].length, 3); assert.equal(S.rows[1].length, 1);
      assert.match(await phone.text('.timeline-verdict'), /Ann steals it/);

      // Ann again (stealing cost Bo's turn, not hers), then Bo passes and Ann takes that one too: five cards.
      await next(phone); await facing(phone, 0); await listen(phone);
      S = await phone.game(); await choose(phone, rightGap(S, 0)); await phone.press('.timeline-lock'); await answer(phone);
      await next(phone); await facing(phone, 1); await listen(phone);
      await phone.press('[data-m="pass"]'); await facing(phone, 0); await phone.gone('.flash');
      assert.match(await phone.text('.timeline-say'), /Bo passed/);
      S = await phone.game(); await choose(phone, rightGap(S, 0)); await phone.look('timeline four cards');
      await phone.press('.timeline-lock'); await answer(phone);
      assert.equal(await phone.text('[data-m="next"]'), 'See who won'); await phone.look('timeline last reveal');
      await phone.press('[data-m="next"]'); await phone.see('.over.p0'); await phone.wait(400); await phone.look('timeline over');
      S = await phone.game();
      assert.equal(S.phase, 'over'); assert.deepEqual(S.rows.map(r => r.length), [5, 1]); assert.deepEqual(S.turns, [2, 2]);
      assert.deepEqual(await phone.page.$$eval('.final b', els => els.map(e => e.textContent)), ['5', '1']);
      assert.equal(await phone.page.locator('.log li').count(), 6, 'both first cards and the four songs');
      await phone.press('[data-act="start"]'); await facing(phone, 0);
      assert.equal((await phone.game()).round, 2, 'Play again starts a new game');
    }
  });

  test('game timeline: misses, two passes, a corrected year, and the end when the tunes run out', { clientId: '' }, async world => {
    const phone = await startMode(world, 'timeline', { device: TALL });
    let S = await phone.game();
    assert.equal(S.goal, 7, 'seven cards unless chosen otherwise');
    // Ann is wrong, and Bo does not want it.
    await listen(phone, true); await choose(phone, wrongGap(S, 0)); await phone.press('.timeline-lock');
    await facing(phone, 1); await phone.gone('.flash'); await phone.look('timeline far steal');
    await phone.press('[data-m="nosteal"]'); await answer(phone); await phone.look('timeline reveal nobody');
    assert.match(await phone.text('.timeline-verdict'), /Nobody gets it/);
    S = await phone.game(); assert.deepEqual(S.rows, [[0], [1]]);
    // "Wrong year?" moves the song to where Ann put it: the card is hers after all. And back.
    const year = S.tracks[2].year, target = S.guess.hi ?? S.guess.lo, press = async n => { for (let i = 0; i < Math.abs(target - year); i++) await phone.press(`[data-act="fixyear"][data-n="${n}"]`); };
    await press(Math.sign(target - year)); await phone.see('.timeline-got.p0');
    assert.match(await phone.text('.timeline-verdict'), /Ann keeps it/); await phone.look('timeline year fixed');
    assert.equal((await phone.game()).rows[0].length, 2);
    await press(Math.sign(year - target)); await phone.see('.timeline-got.timeline-none');
    S = await phone.game(); assert.deepEqual(S.rows, [[0], [1]]); assert.equal(S.tracks[2].year, year);
    // Both pass: the song is skipped and shown.
    await next(phone); await facing(phone, 1); await listen(phone);
    await phone.press('[data-m="pass"]'); await facing(phone, 0); await phone.gone('.flash');
    await phone.press('[data-m="nosteal"]'); await phone.see('.flash.pass'); await answer(phone);
    assert.match(await phone.text('.timeline-verdict'), /Nobody wanted it/);
    assert.equal(await phone.text('.answer-text h1'), showTitle((await phone.game()).tracks[3].title));
    // The record stops the song and plays it again.
    await next(phone); await facing(phone, 0); await listen(phone); await phone.see('.record.playing');
    // The second tap of a double tap does not stop it again: the song goes on.
    await phone.wait(800); await phone.press('.record'); await phone.see('.record:not(.playing):not(.starting)'); await phone.wait(300);
    for (const gap of [150, 350]) {
      await phone.twice('.record', gap); await phone.wait(500);
      assert.ok(await phone.has('.record.playing'), `still playing after a double tap ${gap} ms apart`);
      await phone.wait(400); await phone.press('.record'); await phone.see('.record:not(.playing):not(.starting)'); await phone.wait(300);
    }
    await phone.press('.record'); await phone.see('.record.playing'); await phone.wait(800);
    await phone.press('.record'); await phone.see('.record:not(.playing):not(.starting)');
    await phone.press('.record'); await phone.see('.record.playing');
    // A reload between the tap and the verdict: the song is judged all the same.
    S = await phone.game(); await choose(phone, rightGap(S, 0));
    await phone.page.evaluate(() => { const s = JSON.parse(sessionStorage.getItem('nd-session')), G = s.G; G.S.guess = { lo: null, hi: null }; G.S.phase = 'check'; sessionStorage.setItem('nd-session', JSON.stringify(s)); });
    await phone.page.reload(); await answer(phone); assert.equal((await phone.game()).owner, 0);
    // The last three tunes: all are missed and left, then nothing is left to play.
    for (let i = 0; i < 3; i++) {
      await next(phone); S = await phone.game(); await facing(phone, S.turn); await listen(phone);
      await choose(phone, wrongGap(S, S.turn)); await phone.press('.timeline-lock'); await facing(phone, 1 - S.turn); await phone.gone('.flash');
      await phone.press('[data-m="nosteal"]'); await answer(phone);
    }
    assert.equal(await phone.text('[data-m="next"]'), 'See who won');
    await phone.press('[data-m="next"]'); await phone.see('.over.p0'); await phone.look('timeline over, out of tunes');
    S = await phone.game(); assert.deepEqual(S.rows.map(r => r.length), [2, 1]); assert.equal(S.done.length, 6);
    assert.deepEqual(S.done.map(d => d.how), ['missed', 'passed', 'placed', 'missed', 'missed', 'missed']);
  });

  test('game timeline: Spotify songs, a row of seven cards on the small phone, and a song that will not play', async world => {
    const phone = await startMode(world, 'timeline', { device: PHONE });
    await facing(phone, 0);
    let S = await phone.game();
    assert.ok(S.tracks.length >= 9 && S.tracks.every(t => t.clip.kind === 'spotify'));
    // Seven cards each, eight gaps: as full as a row gets while a song is still placed (a longer game than the choices offer).
    await phone.page.evaluate(() => {
      const s = JSON.parse(sessionStorage.getItem('nd-session')), G = s.G.S, order = (a, b) => G.tracks[a].year - G.tracks[b].year;
      G.goal = 9; G.round = 14; G.rows = [[0, 2, 4, 6, 8, 10, 12].sort(order), [1, 3, 5, 7, 9, 11, 13].sort(order)]; G.turns = [6, 6];
      sessionStorage.setItem('nd-session', JSON.stringify(s));
    });
    await phone.page.reload(); await facing(phone, 0); await phone.look('timeline seven cards');
    assert.equal(await phone.page.locator('.timeline-gap').count(), 8);
    await listen(phone, true); await secret(phone);
    S = await phone.game();
    for (const gap of [0, 7, 3, rightGap(S, 0)]) {
      await choose(phone, gap);
      const { lo, hi } = { lo: gap ? S.tracks[S.rows[0][gap - 1]].year : null, hi: gap < 7 ? S.tracks[S.rows[0][gap]].year : null };
      assert.equal(await phone.text('.timeline-say h1'), lo === null ? `Before ${hi}` : hi === null ? `After ${lo}` : lo === hi ? `Next to ${lo}` : `Between ${lo} and ${hi}`);
      if (gap === 0 || gap === 7) await phone.look(`timeline seven cards, gap ${gap}`);
    }
    await phone.look('timeline seven cards chosen');
    await phone.press('.timeline-lock'); await answer(phone); await phone.look('timeline reveal eight cards');
    S = await phone.game(); assert.equal(S.rows[0].length, 8); assert.equal(S.tracks[14].fixedYear, true);
    // Bo's song will not play: he skips it and gets another one.
    world.spotify.broken.add(S.tracks[15].clip.uri);
    await phone.press('[data-m="next"]'); await facing(phone, 1);
    await phone.page.waitForSelector('.trouble', { timeout: 12_000 }); await phone.look('timeline trouble');
    await phone.press('.trouble [data-m="skip"]'); await answer(phone);
    assert.match(await phone.text('.timeline-verdict'), /Skipped/);
    await phone.until(() => JSON.parse(sessionStorage.getItem('nd-session')).G.S.tracks.length > 16);       // more songs were fetched meanwhile
    await next(phone); await facing(phone, 1); await listen(phone);
    S = await phone.game(); assert.equal(S.turn, 1); assert.equal(S.round, 16); assert.deepEqual(S.turns, [7, 6]);
  });
}
