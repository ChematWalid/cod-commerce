import { SelectField, type StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { type AdOfProductView, type AdsOfProductView, isolateLtr } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { Loaded } from '../../components/list-states';
import { useAdsOfProduct } from '../../queries';
import { NO_AD } from '../model/ad-spend-form';

interface AdFieldProps {
  readonly scope: StoreScope | null;
  readonly productId: string;
  readonly adId: string;
  readonly onChange: (adId: string) => void;
}

const adLabelOf = ({ adId, campaign }: AdOfProductView): string =>
  campaign === null ? isolateLtr(adId) : `${campaign} · ${isolateLtr(adId)}`;

function AdChoice({
  ads: { rows, hasMore },
  adId,
  onChange,
}: Pick<AdFieldProps, 'adId' | 'onChange'> & { readonly ads: AdsOfProductView }): ReactNode {
  const { i18n } = useLingui();
  if (rows.length === 0) return <p className="text-muted-foreground text-sm">{i18n._('finance.no-ads-of-product')}</p>;
  return (
    <div className="grid grid-cols-1 gap-2">
      <SelectField
        label={i18n._('finance.ad')}
        value={adId}
        choices={[
          { value: NO_AD, label: i18n._('finance.every-ad-of-product') },
          ...rows.map((ad) => ({ value: ad.adId, label: adLabelOf(ad) })),
        ]}
        onChange={onChange}
      />
      {hasMore && (
        <p className="text-muted-foreground text-sm">{i18n._('finance.more-ads-of-product', { count: rows.length })}</p>
      )}
    </div>
  );
}

export function AdField({ scope, productId, ...choice }: AdFieldProps): ReactNode {
  return <Loaded answer={useAdsOfProduct(scope, productId)}>{(ads) => <AdChoice {...choice} ads={ads} />}</Loaded>;
}
