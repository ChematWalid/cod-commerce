import type { DispatchOriginView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { AgentSelect } from './dispatch-choices';

interface OriginChoiceProps {
  readonly origins: readonly DispatchOriginView[];
  readonly value: string;
  readonly onChoose: (locationId: string) => void;
}

export function OriginChoice({ origins, value, onChoose }: OriginChoiceProps): ReactNode {
  const { i18n } = useLingui();
  if (origins.length === 0) return null;
  const label = i18n._('carriers.dispatch-origin');
  return (
    <div className="grid gap-1.5">
      <p className="text-sm font-medium">{label}</p>
      <AgentSelect label={label} emptyLabel={label} agents={origins} value={value} onChange={onChoose} />
    </div>
  );
}
