/* global process */
import { mkdirSync, readFileSync } from 'node:fs';
import { byTestId, loaded, poCatalogue, shoot, visible, walkScreens } from './lib/dashboard-shots.mjs';

const [base, outDir, factsFile, tag] = process.argv.slice(2);
if (!base || !outDir || !factsFile || !tag)
  throw new Error('usage: P6.S4-views-screens.mjs <dashboard-url> <out-dir> <facts.json> <ar|en>-<desktop|mobile>');
mkdirSync(outDir, { recursive: true });
const facts = JSON.parse(readFileSync(factsFile, 'utf8'));
const [lang] = tag.split('-');
const t = poCatalogue(lang, ['profit']);

const ofScarf = `product=%22${facts.product}%22`;
const longAgo = `days=custom&from=${facts.longAgo}&to=${facts.longAgo}`;
const row = (testId) => (page) => visible(byTestId(page, testId));
const words = (id) => (page) => visible(page.getByText(t(id), { exact: true }));

const pageAt = (address, shows, name) =>
  async function view(page) {
    await page.goto(`${base}/finance/${address}`, { waitUntil: 'domcontentloaded' });
    await shows(page).waitFor();
    await loaded(page);
    await shoot(page, `views-${name}-${tag}`, lang, { outDir, idle: false });
  };

const [product, choice, wilaya, ad] = ['product', 'product-choice', 'wilaya', 'ad'].map((name) =>
  row(`profit-${name}`),
);

await walkScreens(
  [
    [
      facts.owner,
      facts.channelToken,
      {
        products: pageAt('products', product, 'products'),
        losing: pageAt('products?view=losing', product, 'products-losing'),
        spread: pageAt('products?spread=true', product, 'products-spread'),
        chooseForWilayas: pageAt('wilayas', choice, 'wilayas-choose'),
        wilayas: pageAt(`wilayas?${ofScarf}`, wilaya, 'wilayas'),
        wilayasEmpty: pageAt(`wilayas?${longAgo}&${ofScarf}`, words('profit.no-wilayas'), 'wilayas-empty'),
        chooseForAds: pageAt('ads', choice, 'ads-choose'),
        ads: pageAt(`ads?${ofScarf}`, ad, 'ads'),
        adsEmpty: pageAt(`ads?${longAgo}&${ofScarf}`, words('profit.no-ads'), 'ads-empty'),
      },
    ],
    [
      facts.otherOwner,
      facts.otherChannelToken,
      { productsEmpty: pageAt('products', words('profit.no-products'), 'products-empty') },
    ],
    [
      facts.viewer,
      facts.channelToken,
      {
        productsBlind: pageAt('products', product, 'products-no-buy-prices'),
        wilayasBlind: pageAt(`wilayas?${ofScarf}`, wilaya, 'wilayas-no-buy-prices'),
        adsBlind: pageAt(`ads?${ofScarf}`, ad, 'ads-no-buy-prices'),
      },
    ],
    [
      facts.member,
      facts.channelToken,
      {
        noPermission: pageAt(
          'products',
          (page) => byTestId(page, 'shell-forbidden').locator('*').first(),
          'no-permission',
        ),
      },
    ],
  ],
  { base, tag },
);
