import { NameText, Quiet, Section } from '@cod/plugin-merchant-shell/shell-api';
import type { ProductProfitView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { PRODUCT_CHOICE_TEST_ID } from '../constants';
import type { ReportSearch } from '../model/report-search';
import { knownProductOf } from '../model/view-rows';
import { linkTo, type ProductPage } from '../model/view-search';
import { useProductProfits } from '../queries';
import { PlaceLink } from './go-to';
import { PagedList } from './list-states';
import type { AskedRange } from './range-screen';

interface ChoicesProps {
  readonly page: ProductPage;
  readonly search: ReportSearch;
}

function Choices({ rows, page, search }: ChoicesProps & { readonly rows: readonly ProductProfitView[] }): ReactNode {
  const { i18n } = useLingui();
  const products = rows.flatMap((row) => knownProductOf(row) ?? []);
  if (products.length === 0) return <Quiet id="profit.no-products" />;
  return (
    <ul aria-label={i18n._('profit.choose-product')} className="grid max-w-xl grid-cols-1 gap-2">
      {products.map(({ id, name }) => (
        <li key={id} data-testid={PRODUCT_CHOICE_TEST_ID}>
          <PlaceLink
            place={linkTo(page, search, id)}
            className="h-auto w-full justify-start whitespace-normal text-start"
          >
            <NameText>{name}</NameText>
          </PlaceLink>
        </li>
      ))}
    </ul>
  );
}

export function ChooseProduct({ scope, params, ...choices }: ChoicesProps & AskedRange): ReactNode {
  const list = useProductProfits(scope, params);
  return (
    <Section titleId="profit.choose-product">
      <Quiet id="profit.choose-product-note" />
      <PagedList list={list} empty={<Quiet id="profit.no-products" />}>
        {(rows) => <Choices {...choices} rows={rows} />}
      </PagedList>
    </Section>
  );
}
