// The list of games and the files behind it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { GAMES, gameById, NEEDED } from '../public/modes/index.js';
import { html, Markup } from '../public/html.js';

test('html`` escapes everything that is not markup itself', () => {
  assert.equal(html`<b title="${'"x"'}">${'<i>'}${html`<u>${1}</u>`}${[html`<s></s>`, '&']}${null}${false}${0}</b>`.s, '<b title="&#34;x&#34;">&#60;i&#62;<u>1</u><s></s>&#38;0</b>');
});

test('Classic comes first, and every other game has a file that loads without a browser', async () => {
  assert.equal(GAMES[0].id, 'classic');
  assert.deepEqual(GAMES.map(g => g.id), ['classic', 'random', 'nonstop', 'bomb', 'bluff', 'cover', 'team', 'timeline', 'bid', 'quick', 'older']);
  assert.equal(gameById('nope'), null);
  for (const g of GAMES) {
    assert.ok(g.name && g.line.length <= 60 && g.art instanceof Markup, `${g.id} has a name, one short line and a picture`);
    if (g.classic) continue;
    assert.ok(g.how && g.how.length <= 240 && !g.how.includes('\n'), `${g.id} has its rules in a few sentences for "How to play"`);
    assert.ok(existsSync(new URL(`../public/modes/${g.id}.css`, import.meta.url)), `${g.id}.css exists`);
    const mode = await import(`../public/modes/${g.id}.js`);
    for (const name of NEEDED) assert.equal(typeof mode[name], 'function', `${g.id}.js exports ${name}`);
    for (const o of mode.options ?? []) {
      assert.ok(o.key && o.title && o.choices.length >= 2, `${g.id}: the choice ${o.key} has a title and choices`);
      assert.ok(o.choices.some(c => c.value === (o.default ?? o.choices[0].value)), `${g.id}: the default of ${o.key} is one of its choices`);
    }
    for (const name of Object.keys(mode.actions ?? {})) assert.equal(typeof mode.actions[name], 'function');
  }
});
