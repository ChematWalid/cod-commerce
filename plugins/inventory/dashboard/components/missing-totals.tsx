import { TapButton } from '@cod/plugin-merchant-shell/shell-api';
import type { MissingTotalView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { MISSING_TOTAL_TEST_ID } from '../constants';
import type { SearchState } from '../hooks/use-search-state';
import { useValueNotes } from '../hooks/use-value-notes';
import { carrierOf, type MissingSearch, NO_FILTERS } from '../model/missing-search';
import { CarrierName } from './missing-cells';

interface TotalButtonProps {
  readonly total: MissingTotalView;
  readonly isChosen: boolean;
  readonly onChoose: () => void;
}

function TotalButton({ total, isChosen, onChoose }: TotalButtonProps): ReactNode {
  const { i18n } = useLingui();
  const notes = useValueNotes()(total);
  return (
    <TapButton
      data-testid={MISSING_TOTAL_TEST_ID}
      variant={isChosen ? 'default' : 'outline'}
      aria-pressed={isChosen}
      className="grid h-auto w-full content-start justify-start justify-items-start gap-1 p-4 text-start whitespace-normal"
      onClick={onChoose}
    >
      <span className="text-sm">
        <CarrierName account={total.carrierAccount} />
      </span>
      <span className="text-lg font-semibold">{i18n._('inventory.count-units', { count: total.units })}</span>
      {notes.map(
        (note) =>
          note !== null && (
            <span key={note} className="text-xs font-normal">
              {note}
            </span>
          ),
      )}
    </TapButton>
  );
}

interface MissingTotalsProps extends SearchState<MissingSearch> {
  readonly totals: readonly MissingTotalView[];
}

export function MissingTotals({ totals, search, change }: MissingTotalsProps): ReactNode {
  const { i18n } = useLingui();
  if (totals.length === 0) return null;
  return (
    <div role="group" aria-label={i18n._('inventory.by-carrier')} className="grid grid-cols-1 gap-3">
      <ul className="grid grid-cols-2 gap-3 @4xl:grid-cols-4">
        {totals.map((total) => {
          const carrier = carrierOf(total.carrierAccount);
          const isChosen = search.carrier === carrier;
          return (
            <li key={carrier} className="grid">
              <TotalButton
                total={total}
                isChosen={isChosen}
                onChoose={() => {
                  change(isChosen ? NO_FILTERS : { carrier });
                }}
              />
            </li>
          );
        })}
      </ul>
      {search.carrier !== undefined && (
        <div>
          <TapButton
            variant="outline"
            onClick={() => {
              change(NO_FILTERS);
            }}
          >
            {i18n._('inventory.every-carrier')}
          </TapButton>
        </div>
      )}
    </div>
  );
}
