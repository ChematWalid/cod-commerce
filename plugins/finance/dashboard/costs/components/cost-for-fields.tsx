import {
  NameText,
  ProductPicker,
  SelectField,
  type StoreScope,
  TapButton,
  useBusinessStores,
} from '@cod/plugin-merchant-shell/shell-api';
import { isolateName } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { type ReactNode, useState } from 'react';
import { financeRequest } from '../../api';
import { FINANCE_QUERY_KEY } from '../../constants';
import { errorWordsOf, isForbidden } from '../../model/errors';
import { type CostFor, WHOLE_BUSINESS } from '../model/cost-for';

const PICKER_TEXTS = {
  ...{ searchId: 'finance.search-product', listId: 'finance.products', noneId: 'finance.no-product' },
  ...{ loadingId: 'finance.loading', retryId: 'finance.retry' },
} as const;

interface CostForProps {
  readonly scope: StoreScope | null;
  readonly picksProducts: boolean;
  readonly costFor: CostFor;
  readonly onChange: (costFor: CostFor) => void;
}

function ChosenProduct({ costFor, onChange }: Pick<CostForProps, 'costFor' | 'onChange'>): ReactNode {
  const { i18n } = useLingui();
  const { storeId, product } = costFor;
  if (product === null) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <span>
        {i18n._('finance.only-for')} <NameText>{product.title}</NameText>
      </span>
      <TapButton
        variant="outline"
        aria-label={i18n._('finance.action-on', {
          action: i18n._('finance.remove-product'),
          name: isolateName(product.title),
        })}
        onClick={() => {
          onChange({ storeId, product: null });
        }}
      >
        {i18n._('finance.remove-product')}
      </TapButton>
    </div>
  );
}

function ProductChoice({ scope, costFor, onChange }: Omit<CostForProps, 'picksProducts'>): ReactNode {
  const { i18n } = useLingui();
  const [isPicking, setIsPicking] = useState(false);
  if (costFor.product !== null) return <ChosenProduct costFor={costFor} onChange={onChange} />;
  return (
    <div className="grid grid-cols-1 justify-items-start gap-3">
      <TapButton
        variant="outline"
        aria-expanded={isPicking}
        onClick={() => {
          setIsPicking(!isPicking);
        }}
      >
        {i18n._('finance.choose-product')}
      </TapButton>
      {isPicking && (
        <ProductPicker
          scope={scope}
          queryKey={FINANCE_QUERY_KEY}
          request={financeRequest}
          texts={PICKER_TEXTS}
          errorIdOf={(error) => errorWordsOf(error).id}
          mayRetry={(error) => !isForbidden(error)}
          onPick={({ id, title }) => {
            setIsPicking(false);
            onChange({ storeId: costFor.storeId, product: { id, title } });
          }}
        />
      )}
    </div>
  );
}

export function CostForFields({ scope, picksProducts, costFor, onChange }: CostForProps): ReactNode {
  const { i18n } = useLingui();
  const stores = useBusinessStores();
  return (
    <div className="grid grid-cols-1 gap-3">
      <SelectField
        label={i18n._('finance.counts-for')}
        value={costFor.storeId}
        choices={[
          { value: WHOLE_BUSINESS, label: i18n._('finance.whole-business') },
          ...stores.map(({ id, name }) => ({ value: id, label: name })),
        ]}
        onChange={(storeId) => {
          onChange({ storeId, product: null });
        }}
      />
      {picksProducts && costFor.storeId === scope?.storeId && (
        <ProductChoice scope={scope} costFor={costFor} onChange={onChange} />
      )}
    </div>
  );
}
