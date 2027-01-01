import { ACCOUNT_MENU_TEST_ID } from '@cod/plugin-merchant-shell';
import type { AcceptanceQuote } from '@cod/shared';
import type { Locator, Page } from 'playwright-core';
import { expect } from 'vitest';
import { DASHBOARD_URL, SCREENSHOT_DIR } from './dashboard-pages';
import { setDisplayLanguage } from './dashboard-session';

const DESKTOP = { width: 1280, height: 800 };
const PHONE = { width: 375, height: 812 };

export const ACCEPTANCE_TEXTS = {
  en: {
    ...{ record: 'What the buyer kept or paid', correct: 'Correct', cash: /^Cash the courier collected/, save: 'Save' },
    ...{ kept: 'What did the buyer keep?', paid: 'Did the buyer pay anything?', amount: 'Cash the buyer paid' },
    ...{ reason: 'Why are you changing this?', less: 'One less', back: 'Goods are coming back', from: 'For what they' },
    ...{ yes: 'Yes, everything was paid', no: 'No, they kept only a part', took: 'The buyer took everything' },
    ...{
      partly: 'Partly accepted',
      returned: 'Paid on a returned parcel',
      menu: 'Correct what the buyer kept or paid',
    },
  },
  ar: {
    ...{ record: 'ما احتفظ به الزبون أو دفعه', correct: 'تصحيح', cash: /^المبلغ الذي حصّله الموصّل/, save: 'حفظ' },
    ...{ kept: 'بماذا احتفظ الزبون؟', paid: 'هل دفع الزبون شيئًا؟', amount: 'المبلغ الذي دفعه الزبون' },
    ...{ reason: 'لماذا تغيّرون هذا؟', less: 'واحد أقل', back: 'سلع ستعود', from: 'ثمن ما احتفظ به' },
    ...{ yes: 'نعم، دُفع كل شيء', no: 'لا، احتفظ بجزء فقط', took: 'أخذ الزبون كل شيء' },
    ...{ partly: 'مقبول جزئيًا', returned: 'دفع على طرد مرتجع', menu: 'تصحيح ما احتفظ به الزبون أو دفعه' },
  },
} as const;

export interface AcceptanceScreen {
  readonly language: keyof typeof ACCEPTANCE_TEXTS;
  readonly device: 'desktop' | 'phone';
}
export const ACCEPTANCE_SCREENS: readonly AcceptanceScreen[] = [
  { language: 'en', device: 'desktop' },
  { language: 'en', device: 'phone' },
  { language: 'ar', device: 'desktop' },
  { language: 'ar', device: 'phone' },
];

export const acceptanceDialog = (page: Page): Locator => page.getByTestId('order-acceptance');
export const acceptanceCard = (page: Page): Locator => page.getByTestId('order-acceptance-card');

export async function showIn(page: Page, { language, device }: AcceptanceScreen): Promise<void> {
  await page.setViewportSize(DESKTOP);
  await page.getByTestId(ACCOUNT_MENU_TEST_ID).waitFor();
  await setDisplayLanguage(page, language);
  await page.setViewportSize(device === 'phone' ? PHONE : DESKTOP);
}

export async function openListIn(page: Page, screen: AcceptanceScreen): Promise<void> {
  await page.setViewportSize(DESKTOP);
  await page.goto(`${DASHBOARD_URL}/cod-orders`, { waitUntil: 'domcontentloaded' });
  await showIn(page, screen);
}

export async function shootAcceptance(page: Page, name: string, { language, device }: AcceptanceScreen) {
  const isWider = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  if (isWider) throw new Error(`${name} is wider than the page`);
  await page.screenshot({
    animations: 'disabled',
    path: `${SCREENSHOT_DIR}/acceptance-${name}-${language}-${device}.png`,
  });
}

export async function openOrder(page: Page, id: string): Promise<void> {
  await page.goto(`${DASHBOARD_URL}/cod-orders/${id}`, { waitUntil: 'domcontentloaded' });
  await page.getByTestId('order-detail-more-actions').waitFor();
}

export async function chooseAction(page: Page, id: string, name: string): Promise<void> {
  await openOrder(page, id);
  await page.getByTestId('order-detail-more-actions').click();
  await page.getByRole('menuitem', { name, exact: true }).click();
}

const quotedHint = (page: Page, words: string): Locator =>
  acceptanceDialog(page).getByText(words).and(page.locator('p:not([role])'));
const amountIn = async (hint: Locator): Promise<string> => (await hint.innerText()).replace(/\D/g, '');

export async function requotedAfter(page: Page, words: string, lower: () => Promise<void>): Promise<string> {
  return quotedAfter(page, words, lower, await amountIn(quotedHint(page, words)));
}

export async function quotedAfter(
  page: Page,
  words: string,
  lower: () => Promise<void>,
  shownBefore?: string,
): Promise<string> {
  const answered = page.waitForResponse(async (response) => {
    if (!response.url().endsWith('/acceptance-quote')) return false;
    return String(((await response.json()) as AcceptanceQuote).collect) !== shownBefore;
  });
  await lower();
  const { collect } = (await (await answered).json()) as AcceptanceQuote;
  const hint = quotedHint(page, words);
  await expect.poll(() => amountIn(hint)).toBe(String(collect));
  return String(collect);
}
