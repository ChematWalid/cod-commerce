/* global process */
import { mkdirSync, readFileSync } from 'node:fs';
import { byTestId, loaded, shoot, visible, walkScreens } from './lib/dashboard-shots.mjs';

const [base, outDir, factsFile, tag] = process.argv.slice(2);
if (!base || !outDir || !factsFile || !tag)
  throw new Error('usage: P6.S4-archived-screens.mjs <dashboard-url> <out-dir> <facts.json> <ar|en>-<desktop|mobile>');
mkdirSync(outDir, { recursive: true });
const facts = JSON.parse(readFileSync(factsFile, 'utf8'));
const [lang] = tag.split('-');

const listAt = (address, rowTestId, name) =>
  async function list(page) {
    await page.goto(`${base}/inventory/${address}`, { waitUntil: 'domcontentloaded' });
    await visible(byTestId(page, rowTestId)).waitFor();
    await loaded(page);
    await shoot(page, `archived-store-${name}-${tag}`, lang, { outDir, idle: false });
  };

await walkScreens(
  [
    [
      facts.owner,
      facts.channelToken,
      {
        prices: listAt('buy-prices', 'inventory-unpriced', 'prices'),
        missingUnits: listAt('missing?stores=all', 'inventory-missing-units', 'missing-units'),
      },
    ],
  ],
  { base, tag },
);
