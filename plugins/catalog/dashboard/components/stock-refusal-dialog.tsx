import { CATALOG_ERROR_CODES } from '@cod/shared';
import { Modal } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { STOCK_REFUSAL_TEST_ID } from '../constants';
import type { StockRefusal } from '../model/in-the-way';
import { UnitPages, UnitsOf } from './units-in-the-way';

interface StockRefusalDialogProps {
  readonly refusal: StockRefusal;
  readonly productName: string;
  readonly onClose: () => void;
}

export function StockRefusalDialog({
  refusal: { code, inTheWay },
  productName,
  onClose,
}: StockRefusalDialogProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <Modal
      testId={STOCK_REFUSAL_TEST_ID}
      title={i18n._('catalog.still-has-stock')}
      description={i18n._(code)}
      closeLabel={i18n._('catalog.close')}
      onClose={onClose}
    >
      <ul className="grid gap-3">
        {inTheWay.map((option) => (
          <li key={option.variantId}>
            <UnitsOf option={option} />
          </li>
        ))}
      </ul>
      {code === CATALOG_ERROR_CODES.OPTION_HAS_STOCK && (
        <p className="text-muted-foreground text-sm">{i18n._('catalog.option-merge-advice')}</p>
      )}
      <UnitPages inTheWay={inTheWay} productName={productName} />
    </Modal>
  );
}
