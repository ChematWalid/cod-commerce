import { type CarrierAccountDetails, CARRIER_ROUTES } from '@cod/shared';
import type { Page } from 'playwright-core';
import { carriersApi } from '../carriers-fixtures';
import { DASHBOARD_URL } from '../dashboard-pages';
import { type PlacedOrder, placeOrder, storeAndVariant } from '../dispatch-fixtures';
import { parcelEnds } from '../returns-fixtures';

const ORIGIN = new URL(DASHBOARD_URL).origin;
const ADMIN_API = `${ORIGIN}/admin-api`;
/** The system `exchange-carrier.cjs` registers. */
const SYSTEM = 'test-exchange';

export interface DemoItem {
  readonly sku: string;
  readonly title: string;
  readonly variantId: string;
  readonly price: number;
}

interface Catalogue {
  readonly data: {
    readonly catalogProducts: {
      readonly items: readonly {
        readonly title: string;
        readonly variants: readonly { id: string; sku: string; price: number; isHidden: boolean }[];
      }[];
    };
  };
}

/** One visible variant of the demo product `sku`, with its price. */
async function demoItem(page: Page, sku: string): Promise<DemoItem> {
  const query = '{ catalogProducts(options: { take: 20 }) { items { title variants { id sku price isHidden } } } }';
  const { data } = await carriersApi<Catalogue>(page, ADMIN_API, 'POST', { query });
  for (const { title, variants } of data.catalogProducts.items) {
    const variant = variants.find((candidate) => !candidate.isHidden && candidate.sku.startsWith(sku));
    if (variant !== undefined) return { sku, title, variantId: variant.id, price: variant.price };
  }
  throw new Error(`The demo store sells no ${sku}`);
}

export interface Delivered {
  /** The account that delivered both orders. */
  readonly agentId: string;
  readonly tee: DemoItem;
  readonly bottle: DemoItem;
  readonly dress: DemoItem;
  /** Two tees and a bottle. */
  readonly first: PlacedOrder;
  /** A tee and a dress. */
  readonly second: PlacedOrder;
  /** What delivering one bottle, or one dress, to the buyer costs, as the server quotes it. */
  readonly bottleShipping: number;
  readonly dressShipping: number;
}

/** Connects an account of the exchanging courier called `name`; answers its id. */
export async function connectExchangeAccount(page: Page, name: string): Promise<string> {
  const body = { system: SYSTEM, name, autoValidate: false, writeOpeningNote: false, openingAllowed: true, fields: {} };
  const url = `${ORIGIN}${CARRIER_ROUTES.accounts}`;
  return (await carriersApi<CarrierAccountDetails>(page, url, 'POST', body)).id;
}

/** Two orders delivered by an account of the exchanging courier called `account`. */
export async function deliveredOrders(page: Page, account: string): Promise<Delivered> {
  await page.goto(`${DASHBOARD_URL}/delivery`, { waitUntil: 'domcontentloaded' });
  const agentId = await connectExchangeAccount(page, account);
  const { storeId } = await storeAndVariant(page, ADMIN_API);
  const tee = await demoItem(page, 'DEMO-TEE');
  const bottle = await demoItem(page, 'DEMO-BOTTLE');
  const dress = await demoItem(page, 'DEMO-DRESS');
  const place = (name: string, items: readonly [DemoItem, number][]) =>
    placeOrder(page, ORIGIN, {
      storeId,
      variantId: tee.variantId,
      items: items.map(([{ variantId }, quantity]) => ({ variantId, quantity })),
      name,
      confirm: true,
    });
  const first = await place(`Amina ${account}`, [
    [tee, 2],
    [bottle, 1],
  ]);
  const second = await place(`Karim ${account}`, [
    [tee, 1],
    [dress, 1],
  ]);
  await carriersApi(page, `${ORIGIN}/orders/dispatch`, 'POST', { ids: [first.id, second.id], agentId });
  await parcelEnds(page, first, 'deliver');
  await parcelEnds(page, second, 'deliver');
  const shippingOf = async ({ variantId }: DemoItem): Promise<number> => {
    const body = {
      storeId,
      orderClient: {
        name: account,
        phone: '+213555123456',
        wilayaCode: '16',
        communeOns: '1601',
        address: '1 Rue Didouche',
        deliveryType: 'home',
      },
      orderItems: [{ variantId, quantity: 1 }],
    };
    return (await carriersApi<{ shipping: number }>(page, `${ORIGIN}/orders/quote`, 'POST', body)).shipping;
  };
  const bottleShipping = await shippingOf(bottle);
  const dressShipping = await shippingOf(dress);
  return { agentId, tee, bottle, dress, first, second, bottleShipping, dressShipping };
}
