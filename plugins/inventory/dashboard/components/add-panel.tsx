import { type StoreScope, TapButton } from '@cod/plugin-merchant-shell/shell-api';
import { useLingui } from '@lingui/react';
import { type ReactNode, useState } from 'react';
import { ADD_TEST_ID, STOCK_KEYS } from '../constants';
import type { PickedProduct } from '../queries';
import { AddForm } from './add-form';
import { ItemName } from './atoms';
import { PanelFrame } from './panel-frame';
import { ProductPicker } from './product-picker';

const PICKING = 'pick';

interface AddPanelProps {
  readonly scope: StoreScope | null;
  readonly held: ReadonlySet<string>;
  readonly onBack: () => void;
}

export function AddPanel({ scope, held, onBack }: AddPanelProps): ReactNode {
  const { i18n } = useLingui();
  const [product, setProduct] = useState<PickedProduct | null>(null);
  const mayPick = held.has(STOCK_KEYS.viewProducts);
  return (
    <PanelFrame
      testId={ADD_TEST_ID}
      title={i18n._('inventory.add')}
      hint={i18n._(product === null ? 'inventory.add-pick' : 'inventory.add-hint')}
      step={product?.id ?? PICKING}
      onBack={onBack}
    >
      {!mayPick && <p className="text-sm">{i18n._('inventory.add-needs-products')}</p>}
      {mayPick && product === null && <ProductPicker scope={scope} takesPacks={false} onPick={setProduct} />}
      {product !== null && (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <span className="font-medium">
              <ItemName>{product.title}</ItemName>
            </span>
            <TapButton
              variant="outline"
              onClick={() => {
                setProduct(null);
              }}
            >
              {i18n._('inventory.other-product')}
            </TapButton>
          </div>
          <AddForm key={product.id} scope={scope} held={held} product={product} onSaved={onBack} />
        </>
      )}
    </PanelFrame>
  );
}
