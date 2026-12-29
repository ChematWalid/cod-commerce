import type { HeldOrderView, SpamPage } from '@cod/shared';
import { toStoreId } from '@cod/shared';
import type { Page, Route } from 'playwright-core';
import type { ColourPack } from './packs-fixtures';

/** Answers the named Admin API operations with `answer`; every other call goes to the server. */
export const answerFor = (
  page: Page,
  operations: readonly string[],
  answer: (route: Route) => object | Promise<object>,
): Promise<unknown> =>
  page.route(/\/admin-api(\?|$)/, async (route) => {
    const sent = route.request().postData() ?? '';
    if (operations.some((operation) => sent.includes(operation))) await route.fulfill({ json: await answer(route) });
    else await route.fallback();
  });

export const PACK_REFUSED = (variantId: string): object => ({
  data: null,
  errors: [
    {
      message: 'pack refused',
      extensions: { code: 'order-ops.pack-refused', lineProblems: [{ variantId, reason: 'pack-changed', line: 0 }] },
    },
  ],
});

export const heldSubmitOf = ({
  title,
  shirt,
  cap,
  variantId,
  red,
  capVariantId,
}: ColourPack): SpamPage<HeldOrderView> => ({
  items: [
    {
      ...{ id: '9001', storeId: toStoreId('1'), total: 4_800, device: null },
      createdAt: '2026-12-05T10:00:00.000Z',
      expiresAt: '2027-12-19T10:00:00.000Z',
      customer: { name: 'Amina', phone: '0555 •• •• 55', provinceCode: '16', townOns: '1601' },
      items: [
        {
          ...{ variantId, label: title, quantity: 2 },
          contents: [
            { variantId: red, label: `${shirt} Red`, quantity: 1 },
            { variantId: capVariantId, label: cap, quantity: 2 },
          ],
        },
      ],
      reasons: [{ code: 'TEST_ORDER' }],
    },
  ],
  nextAfter: null,
});
