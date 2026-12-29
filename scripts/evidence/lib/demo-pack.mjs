/* global fetch */
import { fail } from './p3-s4-browser.mjs';

const CUSHIONS = 2;
const PRICE = 6900;

async function savePack(api, { pack, dress, cushion, bearer, channelToken }, cushions) {
  const answer = await fetch(`${api}/catalog/packs/${pack.id}`, {
    method: 'PUT',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${bearer}`, 'vendure-token': channelToken },
    body: JSON.stringify({
      packPricingMode: 'fixed',
      packFixedPrice: PRICE,
      packVariantMode: 'per_component',
      packWeightMode: 'components_sum',
      components: [
        { productId: dress.id, quantity: 1 },
        { productId: cushion.id, quantity: cushions },
      ],
    }),
  });
  if (!answer.ok) fail(`the demo pack was not saved: HTTP ${answer.status} ${await answer.text()}`);
}

export async function withOneCushionMore(api, store, work) {
  await savePack(api, store, CUSHIONS + 1);
  try {
    await work();
  } finally {
    await savePack(api, store, CUSHIONS);
  }
}
