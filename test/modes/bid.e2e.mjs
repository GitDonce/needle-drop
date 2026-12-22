// Browser tests of Bid. Run only these with: ONLY="game bid:" node test/e2e.mjs
export default function ({ test, assert, startMode, PHONE, TALL, showTitle, typo, heardClips, signIn }) {
  const POINTS = { 10: 1, 7: 2, 5: 3, 3: 4, 2: 5, 1: 6 };
  // A rung has two ends, one for each player. Only the end of the player whose turn it is can be tapped.
  const whole = secs => `.bid-rung[data-secs="${secs}"]`, rung = secs => `${whole(secs)} .bid-end:not(:disabled)`;
  const calm = async phone => { await phone.gone('.flash'); await phone.gone('#app.settling'); };
  const bid = async (phone, secs) => { await calm(phone); await phone.press(rung(secs)); await phone.see(`${whole(secs)}.is-bid`); };
  const tapAt = async (phone, sel) => { const b = await phone.page.locator(sel).first().boundingBox(); await phone.page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2); };
  // Nothing of the song on the table may be in the page before the reveal.
  const secret = async phone => {
    const S = await phone.game(), t = S.tracks[S.round], page = (await phone.page.content()).toLowerCase().replaceAll(`${S.decade}s`, '');   // the decade is the clue
    for (const word of [showTitle(t.title), ...t.artists, String(t.year)]) assert.ok(!page.includes(word.toLowerCase()), `"${word}" is in the page before the reveal`);
  };
  // "Prove it", the clip, and the typed answer. Returns the song.
  const prove = async (phone, text, { early = false } = {}) => {
    await calm(phone); await phone.press('.bid-prove'); await phone.see('.bid-listen');
    if (early) { await phone.see('.bid-have'); await phone.press('.bid-have'); }
    await phone.see('#g-any');
    const S = await phone.game(), t = S.tracks[S.round];
    await phone.type('#g-any', typeof text === 'function' ? text(t) : text);
    return t;
  };
  const lock = async phone => { await phone.press('.lock'); await phone.see('.bid-reveal'); };

  test('game bid: a whole game with bids, a dare, a miss, a skip, reloads and play again', { clientId: '' }, async world => {
    const phone = await startMode(world, 'bid', { options: { goal: 10 } });
    await phone.see('.table.bid .bid-clue b');
    let S = await phone.game();
    const first = S.turn, second = 1 - first;
    assert.equal(S.goal, 10); assert.equal(await phone.text('.bid-clue b'), `${Math.floor(S.tracks[0].year / 10) * 10}s`);
    assert.match(await phone.text('.bid-clue'), /Demo tunes/);
    await secret(phone); await phone.look('bid-open');
    assert.ok(!await phone.has('.bid-prove'), 'nothing to prove before a bid');
    assert.equal(await phone.page.locator('.bid-rung.is-open').count(), 6);
    // The other player taps the end that is printed for them, also twice: that is no bid, and certainly not one for the player whose turn it is.
    assert.equal(await phone.page.locator(`.bid-end[data-p="${first}"]:not(:disabled)`).count(), 6); assert.equal(await phone.page.locator(`.bid-end[data-p="${second}"]:not(:disabled)`).count(), 0);
    await tapAt(phone, `${whole(1)} .bid-end[data-p="${second}"]`); await phone.wait(250); await tapAt(phone, `${whole(3)} .bid-end[data-p="${second}"]`); await phone.wait(250);
    S = await phone.game(); assert.deepEqual([S.bid, S.bidder, S.turn], [null, null, first], 'nobody can bid for the other player');

    // Song 1: three bids, then the dare is called and met with a typo.
    await bid(phone, 7); S = await phone.game();
    assert.deepEqual([S.bid, S.bidder, S.turn], [7, first, second]);
    assert.ok(await phone.page.locator(`.half.p${second} .bid-prove`).count(), 'the other player may say Prove it');
    assert.equal(await phone.page.locator(`${rung(10)}, ${rung(7)}`).count(), 0, 'the rungs above the bid are gone');
    assert.equal(await phone.page.locator(`.bid-end[data-p="${first}"]:not(:disabled)`).count(), 0, 'the bidder has to wait now');
    await phone.look('bid-first');
    await calm(phone); await phone.twice(rung(3));                     // a double tap is one bid, not one for each player
    S = await phone.game(); assert.deepEqual([S.bid, S.bidder], [3, second]);
    await phone.page.reload(); await phone.see(`${whole(3)}.is-bid`);   // a reload in the middle of the bidding
    await bid(phone, 2); await secret(phone); await phone.look('bid-low');
    await calm(phone); await phone.press('.bid-prove'); await phone.see('.bid-listen'); await secret(phone);
    await phone.see('.record.playing'); await phone.look('bid-listen');
    await phone.see('#g-any');
    const clock = Number(await phone.text('#bid-clock')); assert.ok(clock > 9 && clock <= 13, `13 seconds to answer, the clock says ${clock}`);
    await phone.wait(350); await secret(phone); await phone.look('bid-answer');
    const clips = await phone.page.evaluate(() => JSON.parse(sessionStorage.getItem('nd-session')).G.S.heard);
    assert.equal(clips, true);
    S = await phone.game(); const t0 = S.tracks[0];
    await phone.page.reload(); await phone.see('#g-any');           // the clock survives a reload, the typing starts again
    assert.ok(Number(await phone.text('#bid-clock')) >= 8);
    await phone.type('#g-any', typo(showTitle(t0.title))); await lock(phone);
    S = await phone.game();
    assert.equal(S.last.kind, 'hit'); assert.equal(S.scores[first], 5); assert.equal(S.scores[second], 0);
    assert.equal(await phone.text('.answer-text h1'), showTitle(t0.title));
    await phone.see('.flash.hit'); await phone.wait(1400); await phone.look('bid-hit');
    assert.match(await phone.text('.bid-line'), /named it in 2s/);
    assert.equal(await phone.has('.bid-reveal .bar .hint'), first === 1, 'the far player is told to lay the phone back');

    // Song 2: the other player opens, both pass, nobody scores.
    await calm(phone); await phone.press('[data-m="next"]'); await phone.see('.table.bid .bid-clue b');
    S = await phone.game(); assert.equal(S.turn, second); assert.equal(S.round, 1);
    await phone.press(`.half.p${second} .bid-pass`); await phone.see(`.half.p${first} .bid-pass`); await phone.look('bid-one-passed');
    await calm(phone); await phone.press(`.half.p${first} .bid-pass`); await phone.see('.bid-reveal'); await phone.wait(1100); await phone.look('bid-skipped');
    S = await phone.game(); assert.equal(S.last.kind, 'skip'); assert.equal(S.scores[first], 5); assert.match(await phone.text('.bid-line'), /Skipped/);

    // Song 3: a one second dare that fails gives the points to the other player. "I have it" cuts the clip short.
    await calm(phone); await phone.press('[data-m="next"]'); await phone.see('.table.bid .bid-clue b');
    await bid(phone, 10); await bid(phone, 1);
    assert.equal(await phone.page.locator('.bid-rung.is-open').count(), 0, 'nothing is lower than one second');
    await phone.look('bid-bottom');
    await prove(phone, 'certainly not this'); await lock(phone);
    S = await phone.game(); assert.equal(S.last.kind, 'miss'); assert.equal(S.last.secs, 1);
    assert.equal(S.scores[S.last.to], S.last.to === first ? 11 : 6);
    await phone.see('.flash.miss'); await phone.wait(1400); await phone.look('bid-miss');
    assert.match(await phone.text('.bid-line'), /missed at 1s/);

    // On to the end: every song is named by its artist at 5 seconds, straight away.
    for (let i = 0; i < 8 && Math.max(...(await phone.game()).scores) < 10; i++) {
      await calm(phone); await phone.press('[data-m="next"]'); await phone.see('.table.bid .bid-clue b');
      await bid(phone, 5); await prove(phone, t => typo(t.artists[0]), { early: true });
      if (!i) { await phone.press('[data-m="giveup"]'); await phone.see('.bid-reveal'); assert.equal((await phone.game()).last.text, ''); } else await lock(phone);
    }
    S = await phone.game(); assert.ok(Math.max(...S.scores) >= 10);
    assert.equal(await phone.text('[data-m="next"]'), 'See who won');
    await calm(phone); await phone.press('[data-m="next"]'); await phone.see('.over'); await phone.wait(400); await phone.look('bid-over');
    S = await phone.game(); assert.equal(S.phase, 'over');
    const win = S.scores[0] > S.scores[1] ? 0 : 1;
    assert.ok(await phone.has(`.over.p${win}`)); assert.equal(await phone.page.locator('.log li').count(), S.log.length);
    assert.match(await phone.text('.bid-best'), /boldest bid/i);
    await phone.press('[data-act="start"]'); await phone.see('.table.bid .bid-clue b');
    S = await phone.game(); assert.equal(S.round, 0); assert.deepEqual(S.scores, [0, 0]);
  });

  test('game bid: the tall phone, the clip is exactly as long as the bid, and the songs can run out', { clientId: '' }, async world => {
    const phone = await startMode(world, 'bid', { device: TALL, names: ['Maximiliane', 'Bo'], options: { goal: 25 } });
    await phone.see('.table.bid .bid-clue b'); await phone.look('tall-open');
    await bid(phone, 5); await bid(phone, 3); await phone.look('tall-bid');
    await calm(phone); await phone.press('.bid-prove');
    const began = Date.now();
    await phone.see('.record.playing'); await phone.look('tall-listen');
    await phone.see('#g-any');
    const took = (Date.now() - began) / 1000;
    assert.ok(took > 2.6 && took < 5.5, `a 3 second dare took ${took}s`);
    await phone.wait(350); await phone.look('tall-answer');
    let S = await phone.game();
    await phone.type('#g-any', S.tracks[0].artists[0]); await phone.page.keyboard.press('Enter');
    await phone.see('.bid-reveal'); await phone.wait(1400); await phone.look('tall-reveal');
    S = await phone.game(); assert.equal(S.last.by, 'artist'); assert.equal(S.scores[S.last.bidder], POINTS[3]);
    // "Wrong year?" only corrects the year.
    await phone.press('[data-act="fixyear"][data-n="-1"]');
    assert.equal((await phone.game()).tracks[0].year, S.tracks[0].year - 1); assert.equal((await phone.game()).log[0].year, S.tracks[0].year - 1);
    // Eight demo tunes cannot reach 25 at one point a song: the game ends with the standings.
    for (let i = 1; i < 8; i++) {
      await calm(phone); await phone.press('[data-m="next"]'); await phone.see('.table.bid .bid-clue b');
      await bid(phone, 10); await prove(phone, i % 2 ? t => t.title : 'no', { early: true }); await lock(phone);
    }
    assert.equal(await phone.text('[data-m="next"]'), 'See who won');
    await calm(phone); await phone.press('[data-m="next"]'); await phone.see('.over'); await phone.wait(400); await phone.look('tall-over');
    S = await phone.game(); assert.equal(S.phase, 'over'); assert.equal(S.log.length, 8); assert.ok(Math.max(...S.scores) < 25);
  });

  test('game bid: Spotify songs wait for their first release year before the decade is shown', async world => {
    const phone = await startMode(world, 'bid', { options: { goal: 10 } });
    await phone.see('.table.bid .bid-clue b');
    let S = await phone.game(); const t = S.tracks[0];
    assert.equal(await phone.text('.bid-clue b'), `${Math.floor(t.year / 10) * 10}s`); assert.match(await phone.text('.bid-clue'), /Big hits/);
    await secret(phone); await phone.look('spotify-open');
    await bid(phone, 3);
    await calm(phone); await phone.press('.bid-prove'); await phone.see('#g-any');
    await phone.page.evaluate(() => localStorage.setItem('nd-auto', 'true'));      // the other tests play everything by hand
    await phone.type('#g-any', typo(showTitle(t.title))); await lock(phone);
    const log = await heardClips(phone), start = log.findIndex(e => e.start === t.clip.uri), stopped = log.slice(start + 1).find(e => e.pausedAt)?.pausedAt / 1000;
    assert.ok(start >= 0 && Math.abs(stopped - 3) < .45, `the 3 second clip stopped at ${stopped}s`);
    S = await phone.game(); assert.equal(S.last.kind, 'hit');
    await phone.wait(1400); await phone.look('spotify-reveal');
    // Then the chorus plays by itself.
    await phone.until(uri => window.__sdk.log.filter(e => e.start === uri).length > 1, t.clip.uri);
    const again = (await heardClips(phone)).filter(e => e.start === t.clip.uri).at(-1);
    assert.ok(again.from / 1000 > 10, `the chorus starts at ${again.from / 1000}s`);
  });
}
