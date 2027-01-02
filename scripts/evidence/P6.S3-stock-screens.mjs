import { byTestId, loaded, visible } from './lib/dashboard-shots.mjs';

const PUT_BACK = /36\D?000/;
const CAME = '2';

export function stockEntryWalks({ open, openTab, snap, t, facts }) {
  const openMovements = async (page, variantId) => {
    await open(page, `/inventory/movements?variantId=${variantId}`);
    await visible(byTestId(page, 'inventory-movement')).waitFor();
  };

  return {
    async stockEntryCorrect(page) {
      await openMovements(page, facts.toCorrect);
      await visible(page.getByRole('button', { name: t('inventory.correct-units') })).click();
      const dialog = byTestId(page, 'inventory-dialog');
      await dialog.getByLabel(t('inventory.units-came'), { exact: true }).fill(CAME);
      await snap(page, 'stock-entry-correct');
    },

    async stockEntryCorrected(page) {
      await openMovements(page, facts.corrected);
      await visible(page.getByText(t('inventory.entry-shelf-unchanged'), { exact: true })).waitFor();
      await visible(
        page.getByText(t('inventory.entry-fewer-came').replace('{count}', '90'), { exact: true }),
      ).waitFor();
      await snap(page, 'stock-entry-corrected');
    },

    async stockEntryLedger(page) {
      await openTab(page, 'wallets');
      const corrections = byTestId(page, 'finance-ledger-row').filter({
        hasText: t('finance.type-stock-purchase-correction'),
      });
      const correction = visible(corrections.filter({ hasText: PUT_BACK }));
      await correction.waitFor();
      await loaded(page);
      await correction.evaluate((row) => row.scrollIntoView({ block: 'center', behavior: 'instant' }));
      await snap(page, 'stock-entry-ledger', { whole: false });
    },
  };
}
