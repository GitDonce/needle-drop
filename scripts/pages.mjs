// Puts the game in a folder for GitHub Pages: node scripts/pages.mjs <folder>
// Every file gets the version in its address, so that a phone never mixes new files with old ones it has kept.
import { readdirSync, readFileSync, writeFileSync, mkdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, dirname } from 'node:path';

const from = new URL('../public/', import.meta.url).pathname, to = process.argv[2];
if (!to) throw new Error('Which folder?');
const files = readdirSync(from, { recursive: true }).filter(f => statSync(join(from, f)).isFile()).sort();
const hash = createHash('sha256');
for (const f of files) hash.update(f).update(readFileSync(join(from, f)));
const version = `${new Date().toISOString().slice(0, 16).replace(/\D/g, '')}-${hash.digest('hex').slice(0, 6)}`;
const stamp = {
  js: s => s.replace(/(\bfrom\s*|\bimport\s*\(?\s*)(['"])(\.{1,2}\/[^'"]+\.js)\2/g, `$1$2$3?v=${version}$2`)
    .replace(/\.js\?try=/g, `.js?v=${version}&try=`)
    .replace(/(['"`])((?:\.\/)?(?:modes\/)?[^'"`\s/]+\.css)\1/g, `$1$2?v=${version}$1`),
  css: s => s,
  html: s => s.replace(/(src|href)="([\w./-]+\.(?:js|css))"/g, `$1="$2?v=${version}"`).replace('name="version" content="dev"', `name="version" content="${version}"`),
};
for (const f of files) {
  const change = stamp[f.split('.').pop()], target = join(to, f);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, change ? change(readFileSync(join(from, f), 'utf8')) : readFileSync(join(from, f)));
}
const config = join(to, 'config.json');
writeFileSync(config, `${JSON.stringify({ ...JSON.parse(readFileSync(config, 'utf8')), version })}\n`);
console.log(version);
