/**
 * The Admin API as a merchant reads it from a browser test (D3419: `codOrders` has no dashboard screen until P4.S3):
 * sign in with a bearer session, find a store's channel, then ask for its COD orders. Talks to the api the storefront
 * itself calls (`INTERNAL_API_URL`), as the CI browser job runs it.
 */

import { randomUUID } from 'node:crypto';
import { IDEMPOTENCY_KEY_HEADER, INVENTORY_ROUTES, type StockItemView } from '@cod/shared';

const API_URL = process.env['INTERNAL_API_URL'] ?? 'http://localhost:3100';
const AUTH_TOKEN_HEADER = 'vendure-auth-token';

/** A signed-in Admin API session: its bearer token and, once chosen, the channel it acts on. */
export interface AdminSession {
  readonly bearer: string;
  readonly channelToken?: string;
}

/** One row of a `codOrders` page as the test reads it. */
export interface CodOrderRowView {
  readonly id: string;
  readonly storeId: string;
  readonly status: string;
  readonly orderNumber: string | null;
}

interface GraphQlAnswer<T> {
  readonly data?: T;
  readonly errors?: readonly { readonly message: string }[];
}

/** The data of one Admin API call and its answer headers; `T` is the shape the caller's query selects. */
interface AdminAnswer<T> {
  readonly data: T;
  readonly headers: Headers;
}

const headersOf = (session: AdminSession | null): Record<string, string> => ({
  'content-type': 'application/json',
  ...(session === null ? {} : { authorization: `Bearer ${session.bearer}` }),
  ...(session?.channelToken === undefined ? {} : { 'vendure-token': session.channelToken }),
});

async function adminCall<T>(
  session: AdminSession | null,
  query: string,
  variables: Record<string, unknown> = {},
): Promise<AdminAnswer<T>> {
  const response = await fetch(`${API_URL}/admin-api?languageCode=en`, {
    method: 'POST',
    headers: headersOf(session),
    body: JSON.stringify({ query, variables }),
  });
  const answer = (await response.json()) as GraphQlAnswer<T>;
  if (answer.data === undefined || answer.errors !== undefined) {
    throw new Error(`Admin API ${String(response.status)}: ${JSON.stringify(answer.errors ?? null)}`);
  }
  return { data: answer.data, headers: response.headers };
}

/** Signs `username` in with `password`; the bearer session the api handed back. */
export async function signIn(username: string, password: string): Promise<AdminSession> {
  const { data, headers } = await adminCall<{ login: { __typename: string } }>(
    null,
    'mutation ($username: String!, $password: String!) { login(username: $username, password: $password) { __typename } }',
    { username, password },
  );
  const bearer = headers.get(AUTH_TOKEN_HEADER);
  if (data.login.__typename !== 'CurrentUser' || bearer === null) throw new Error(`${username} could not sign in`);
  return { bearer };
}

/** `session` acting on the channel of the store at `subdomain`, and that store's id. */
export async function onStore(
  session: AdminSession,
  subdomain: string,
): Promise<{ session: AdminSession; storeId: string }> {
  const me = await adminCall<{ me: { channels: { token: string }[] } }>(session, 'query { me { channels { token } } }');
  const any = { ...session, channelToken: me.data.me.channels[0]?.token ?? '' };
  const { data } = await adminCall<{ stores: { id: string; subdomain: string; channelToken: string }[] }>(
    any,
    'query { stores { id subdomain channelToken } }',
  );
  const store = data.stores.find((candidate) => candidate.subdomain === subdomain);
  if (store === undefined) throw new Error(`${subdomain} is not a store of this session`);
  return { session: { ...session, channelToken: store.channelToken }, storeId: store.id };
}

/** The newest page of `storeId`'s COD orders in `status`. */
export async function codOrdersOf(
  session: AdminSession,
  storeId: string,
  status: string,
): Promise<readonly CodOrderRowView[]> {
  const { data } = await adminCall<{ codOrders: { items: CodOrderRowView[] } }>(
    session,
    'query ($storeId: String, $status: String) { codOrders(storeId: $storeId, status: $status, first: 100) { items { id storeId status orderNumber } } }',
    { storeId, status },
  );
  return data.codOrders.items;
}

export interface MadeProduct {
  readonly id: string;
  readonly slug: string;
  readonly variants: readonly { readonly id: string; readonly optionValues: readonly string[] }[];
}

export async function createProduct(
  session: AdminSession,
  input: Readonly<Record<string, unknown>>,
): Promise<MadeProduct> {
  const { data } = await adminCall<{ createCatalogProduct: { product: MadeProduct } }>(
    session,
    `mutation ($input: CreateCatalogProductInput!) {
      createCatalogProduct(input: $input) { product { id slug variants { id optionValues } } }
    }`,
    { input: { status: 'active', ...input } },
  );
  return data.createCatalogProduct.product;
}

export async function updateProduct(
  session: AdminSession,
  id: string,
  input: Readonly<Record<string, unknown>>,
): Promise<void> {
  await adminCall(
    session,
    'mutation ($id: ID!, $input: UpdateCatalogProductInput!) { updateCatalogProduct(id: $id, input: $input) { product { id } } }',
    { id, input },
  );
}

export async function deleteProduct(session: AdminSession, id: string): Promise<void> {
  await adminCall(session, 'mutation ($id: ID!) { deleteCatalogProduct(id: $id) }', { id });
}

export interface PackedComponent {
  readonly productId: string;
  readonly variantId?: string;
  readonly quantity: number;
}

export async function savePack(
  session: AdminSession,
  productId: string,
  components: readonly PackedComponent[],
): Promise<void> {
  const input = {
    ...{ packPricingMode: 'fixed', packFixedPrice: 2_400 },
    ...{ packVariantMode: 'per_component', packWeightMode: 'components_sum', components },
  };
  await adminCall(
    session,
    'mutation ($productId: ID!, $input: CatalogPackInput!) { saveCatalogPack(productId: $productId, input: $input) { productId } }',
    { productId, input },
  );
}

async function changeStock<T>(session: AdminSession, path: string, body: object): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    method: 'POST',
    headers: { ...headersOf(session), [IDEMPOTENCY_KEY_HEADER]: randomUUID() },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`${path} answered ${String(response.status)}: ${await response.text()}`);
  return (await response.json()) as T;
}

export async function setStock(session: AdminSession, variantId: string, units: number): Promise<void> {
  const { items } = await changeStock<{ items: readonly StockItemView[] }>(session, INVENTORY_ROUTES.batch, {
    inventories: [{ variantId, quantity: 0 }],
  });
  const item = items.find((counted) => counted.variantId === variantId);
  if (item?.onHand === undefined) throw new Error(`variant ${variantId} is not counted`);
  const delta = units - item.onHand;
  if (delta === 0) return;
  await changeStock(session, INVENTORY_ROUTES.adjust.replace(':id', item.id), { delta, reason: 'stock_count' });
}
