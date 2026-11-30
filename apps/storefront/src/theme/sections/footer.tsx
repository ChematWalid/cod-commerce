import type { ReactNode } from 'react';
import { isolated } from '../../i18n/bidi';
import { t } from '../../i18n/messages';
import type { SectionProps } from '../section-props';

/** The rights notice with the store's name. */
export function Footer({ data }: SectionProps): ReactNode {
  return (
    <footer className="site-footer">
      <p>{t(data.locale, 'footer.rights', { year: data.year, store: isolated(data.store.name) })}</p>
    </footer>
  );
}
