import type { CarrierCatalogueView, CarrierSystemView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Button } from '@vendure/dashboard';
import { type ReactNode, useId } from 'react';
import { CATALOGUE_TEST_ID } from '../constants';
import { nameIn } from '../model/catalogue';
import { CarrierName } from './carrier-name';

/**
 * One system to connect. A coming-soon one stays focusable (`aria-disabled`), so a screen reader reaches it and hears
 * why nothing happens.
 */
function SystemButton({
  system,
  onPick,
}: {
  readonly system: CarrierSystemView;
  readonly onPick: (key: string) => void;
}): ReactNode {
  const { i18n } = useLingui();
  const reasonId = useId();
  const soon = system.status === 'coming_soon';
  return (
    <div className="grid">
      <Button
        type="button"
        variant="outline"
        className="h-auto min-h-11 justify-between gap-2 py-2 text-start whitespace-normal aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
        aria-disabled={soon || undefined}
        aria-describedby={soon ? reasonId : undefined}
        onClick={() => {
          if (!soon) onPick(system.key);
        }}
      >
        <CarrierName>{nameIn(system.names, i18n.locale)}</CarrierName>
        {soon && <span className="text-muted-foreground text-xs">{i18n._('carriers.coming-soon')}</span>}
      </Button>
      {/* Outside the button: a description, not a second part of its name. */}
      {soon && (
        <span id={reasonId} className="sr-only">
          {i18n._('carriers.coming-soon-reason')}
        </span>
      )}
    </div>
  );
}

/** Every family and its systems, as the catalogue lists them. */
export function CatalogueStep({
  catalogue,
  onPick,
}: {
  readonly catalogue: CarrierCatalogueView;
  readonly onPick: (key: string) => void;
}): ReactNode {
  const { i18n } = useLingui();
  return (
    <div data-testid={CATALOGUE_TEST_ID} className="grid gap-4">
      {catalogue.families.map((family) => (
        <section key={family.key} className="grid gap-2">
          <h3 className="text-sm font-medium">
            <CarrierName>{nameIn(family.names, i18n.locale)}</CarrierName>
          </h3>
          <div className="grid gap-2 sm:grid-cols-2">
            {family.systems.map((system) => (
              <SystemButton key={system.key} system={system} onPick={onPick} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
