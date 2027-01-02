import {
  NameText,
  PRODUCT_MATCHES_LIMIT,
  ProductMatches,
  ProductSearch,
  SelectField,
  type StoreScope,
  TapButton,
  useBusinessStores,
} from '@cod/plugin-merchant-shell/shell-api';
import { type CostProductsView, FINANCE_ROUTES, isolateName, urlParamsOf } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { type ReactNode, useRef, useState } from 'react';
import { PagedList } from '../../components/list-states';
import { usePages } from '../../queries';
import { type CostFor, foundProductsOf, storeIdOf, WHOLE_BUSINESS } from '../model/cost-for';

const PICKER_TEXTS = { listId: 'finance.products', noneId: 'finance.no-product' } as const;

interface CostForProps {
  readonly scope: StoreScope | null;
  readonly costFor: CostFor;
  readonly onChange: (costFor: CostFor) => void;
}

interface FoundProductsProps extends Omit<CostForProps, 'onChange'> {
  readonly text: string;
  readonly onPick: (costFor: CostFor) => void;
}

function FoundProducts({ scope, costFor, text, onPick }: FoundProductsProps): ReactNode {
  const stores = useBusinessStores();
  const params = urlParamsOf({ q: text, storeId: storeIdOf(costFor), limit: String(PRODUCT_MATCHES_LIMIT) });
  const found = usePages<CostProductsView>(scope, FINANCE_ROUTES.costProducts, params);
  const isOfManyStores = storeIdOf(costFor) === undefined && stores.length > 1;
  const matches = (rows: CostProductsView['rows']): ReactNode => (
    <ProductMatches
      products={foundProductsOf(rows)}
      texts={PICKER_TEXTS}
      storeNameOf={({ storeId }) => (isOfManyStores ? stores.find(({ id }) => id === storeId)?.name : undefined)}
      onPick={({ id, title, storeId }) => {
        onPick({ storeId, product: { id, title } });
      }}
    />
  );
  return (
    <PagedList list={found} empty={matches([])}>
      {matches}
    </PagedList>
  );
}

interface ChosenProductProps {
  readonly title: string;
  readonly onRemove: () => void;
}

function ChosenProduct({ title, onRemove }: ChosenProductProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <span>
        {i18n._('finance.only-for')} <NameText>{title}</NameText>
      </span>
      <TapButton
        variant="outline"
        aria-label={i18n._('finance.action-on', {
          action: i18n._('finance.remove-product'),
          name: isolateName(title),
        })}
        onClick={onRemove}
      >
        {i18n._('finance.remove-product')}
      </TapButton>
    </div>
  );
}

function ProductChoice({ scope, costFor, onChange }: CostForProps): ReactNode {
  const { i18n } = useLingui();
  const [isPicking, setIsPicking] = useState(false);
  const choice = useRef<HTMLDivElement>(null);
  const choose = (chosen: CostFor): void => {
    setIsPicking(false);
    onChange(chosen);
    choice.current?.focus();
  };
  return (
    <div ref={choice} tabIndex={-1} className="grid grid-cols-1 gap-3 outline-none">
      {costFor.product !== null ? (
        <ChosenProduct
          title={costFor.product.title}
          onRemove={() => {
            choose({ ...costFor, product: null });
          }}
        />
      ) : (
        <div>
          <TapButton
            variant="outline"
            aria-expanded={isPicking}
            onClick={() => {
              setIsPicking(!isPicking);
            }}
          >
            {i18n._('finance.choose-product')}
          </TapButton>
        </div>
      )}
      {costFor.product === null && isPicking && (
        <ProductSearch labelId="finance.search-product">
          {(text) => <FoundProducts scope={scope} costFor={costFor} text={text} onPick={choose} />}
        </ProductSearch>
      )}
    </div>
  );
}

export function CostForFields({ scope, costFor, onChange }: CostForProps): ReactNode {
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
      <ProductChoice scope={scope} costFor={costFor} onChange={onChange} />
    </div>
  );
}
