import type { Locator, Page } from 'playwright-core';
import { DASHBOARD_URL, SCREENSHOT_DIR } from './dashboard-pages';
import { setDisplayLanguage } from './dashboard-session';

const DESKTOP = { width: 1280, height: 800 };
const PHONE = { width: 375, height: 812 };

export const ACCEPTANCE_TEXTS = {
  en: {
    ...{ record: 'Buyer kept only a part', correct: 'Correct', cash: /^Cash the courier collected/, save: 'Save' },
    ...{ kept: 'What did the buyer keep?', paid: 'Did the buyer pay anything?', amount: 'Cash the buyer paid' },
    ...{ reason: 'Why are you changing this?', less: 'One less', back: 'Goods are coming back', from: 'For what they' },
    ...{ yes: 'Yes, everything was paid', no: 'No, they kept only a part', took: 'The buyer took everything' },
    ...{ partly: 'Partly accepted', returned: 'Paid on a returned parcel', menu: 'Correct what the buyer kept' },
  },
  ar: {
    ...{ record: 'احتفظ الزبون بجزء فقط', correct: 'تصحيح', cash: /^المبلغ الذي حصّله الموصّل/, save: 'حفظ' },
    ...{ kept: 'بماذا احتفظ الزبون؟', paid: 'هل دفع المشتري شيئًا؟', amount: 'المبلغ الذي دفعه الزبون' },
    ...{ reason: 'لماذا تغيّرون هذا؟', less: 'واحد أقل', back: 'سلع ستعود', from: 'ثمن ما احتفظ به' },
    ...{ yes: 'نعم، دُفع كل شيء', no: 'لا، احتفظ بجزء فقط', took: 'أخذ الزبون كل شيء' },
    ...{ partly: 'مقبول جزئيًا', returned: 'دفع على طرد مرتجع', menu: 'تصحيح ما احتفظ به الزبون' },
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
  await setDisplayLanguage(page, language);
  await page.setViewportSize(device === 'phone' ? PHONE : DESKTOP);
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

/** The amount the server quotes for what is kept, as digits to type. */
export async function quotedCash(dialog: Locator, words: string): Promise<string> {
  const hint = dialog.getByText(words);
  await hint.waitFor();
  return (await hint.innerText()).replace(/\D/g, '');
}
