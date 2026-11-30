import { STOREFRONT_PAGE_PATHS } from '@cod/shared';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { t } from '../../i18n/messages';
import type { SectionProps } from '../section-props';

/** What a buyer sees on a path the store has no page for: what happened and the way back home. */
export function NotFoundMessage({ data }: SectionProps): ReactNode {
  return (
    <div className="not-found-message" data-testid="not-found">
      <h1>{t(data.locale, 'notFound.title')}</h1>
      <p>{t(data.locale, 'notFound.body')}</p>
      <Link href={STOREFRONT_PAGE_PATHS.home} className="button">
        {t(data.locale, 'notFound.home')}
      </Link>
    </div>
  );
}
