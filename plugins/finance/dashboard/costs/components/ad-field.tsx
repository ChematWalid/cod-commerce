import { SelectField, type StoreScope } from '@cod/plugin-merchant-shell/shell-api';
import { type AdOfProductView, isolateLtr } from '@cod/shared';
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

export function AdField({ scope, productId, adId, onChange }: AdFieldProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <Loaded answer={useAdsOfProduct(scope, productId)}>
      {(ads) =>
        ads.length === 0 ? (
          <p className="text-muted-foreground text-sm">{i18n._('finance.no-ads-of-product')}</p>
        ) : (
          <SelectField
            label={i18n._('finance.ad')}
            value={adId}
            choices={[
              { value: NO_AD, label: i18n._('finance.every-ad-of-product') },
              ...ads.map((ad) => ({ value: ad.adId, label: adLabelOf(ad) })),
            ]}
            onChange={onChange}
          />
        )
      }
    </Loaded>
  );
}
