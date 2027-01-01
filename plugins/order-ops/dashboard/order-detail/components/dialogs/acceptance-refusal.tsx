import { isolateName } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { type ReactNode, useEffect, useRef } from 'react';
import { type AcceptanceContradiction, undoneLinesOf } from '../../model/acceptance';

function UndoneReturns({ returns }: Pick<AcceptanceContradiction, 'returns'>): ReactNode {
  const { i18n } = useLingui();
  return (
    <ul className="grid gap-2">
      {returns.map((undone) => {
        const lines = undoneLinesOf(undone);
        const { restock, damaged, missing } = undone;
        return (
          <li key={undone.id}>
            <p className="font-medium">{i18n._('order-ops.undo-return', { restock, damaged, missing })}</p>
            {lines.length === 0 ? (
              <p>{i18n._('order-ops.undo-no-stock')}</p>
            ) : (
              <ul className="list-disc ps-4">
                {lines.map(({ messageId, name, count }, index) => (
                  <li key={`${messageId}-${String(index)}`}>{i18n._(messageId, { name: isolateName(name), count })}</li>
                ))}
              </ul>
            )}
          </li>
        );
      })}
    </ul>
  );
}

interface AcceptanceRefusalProps {
  readonly errorId: string | null;
  readonly contradiction: AcceptanceContradiction | null;
}

export function AcceptanceRefusal({ errorId, contradiction }: AcceptanceRefusalProps): ReactNode {
  const { i18n } = useLingui();
  const alert = useRef<HTMLDivElement>(null);
  useEffect(() => {
    alert.current?.focus();
  }, []);
  return (
    <div
      ref={alert}
      role="alert"
      tabIndex={-1}
      className="border-destructive grid gap-2 rounded-md border-s-4 p-3 text-sm text-pretty outline-none"
    >
      {errorId !== null && <p>{i18n._(errorId)}</p>}
      {contradiction !== null && (
        <>
          <p>{i18n._(contradiction.mayReverse ? 'order-ops.undo-returns' : 'order-ops.undo-returns-refused')}</p>
          <UndoneReturns returns={contradiction.returns} />
        </>
      )}
    </div>
  );
}
