import { TapButton } from '@cod/plugin-merchant-shell/shell-api';
import type { StudyView } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import { ROW_TEST_ID } from '../constants';
import type { StudyActions } from '../model/actions';
import { Money } from './study-results';

interface StudyListProps {
  readonly studies: readonly StudyView[];
  readonly actions: StudyActions;
  readonly busy: boolean;
  readonly onOpen: (study: StudyView) => void;
  readonly onDuplicate: (study: StudyView) => void;
  readonly onDelete: (study: StudyView) => void;
}

type RowProps = Omit<StudyListProps, 'studies'> & { readonly study: StudyView };

function StudySummary({ study }: { readonly study: StudyView }): ReactNode {
  const { i18n } = useLingui();
  const updated = new Intl.DateTimeFormat(i18n.locale, { dateStyle: 'medium', numberingSystem: 'latn' });
  return (
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div className="min-w-0">
        <h2 className="font-semibold [overflow-wrap:anywhere]">
          <bdi>{study.name}</bdi>
        </h2>
        <p className="text-muted-foreground text-xs">
          {i18n._('simulator.updated', { date: updated.format(new Date(study.updatedAt)) })}
        </p>
      </div>
      <p className="grid justify-items-end text-sm">
        <span className="text-muted-foreground text-xs">{i18n._('simulator.result-profit-day')}</span>
        <Money amount={study.outputs.profitPerDay} />
      </p>
    </div>
  );
}

function StudyRow({ study, actions, busy, onOpen, onDuplicate, onDelete }: RowProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <li data-testid={ROW_TEST_ID} className="grid gap-2 py-3">
      <StudySummary study={study} />
      <div className="flex flex-wrap gap-2">
        <TapButton
          variant="outline"
          onClick={() => {
            onOpen(study);
          }}
        >
          {i18n._('simulator.open')}
        </TapButton>
        {actions.duplicate && (
          <TapButton
            variant="outline"
            disabled={busy}
            onClick={() => {
              onDuplicate(study);
            }}
          >
            {i18n._('simulator.duplicate')}
          </TapButton>
        )}
        {actions.remove && (
          <TapButton
            variant="ghost"
            disabled={busy}
            onClick={() => {
              onDelete(study);
            }}
          >
            {i18n._('simulator.delete')}
          </TapButton>
        )}
      </div>
    </li>
  );
}

export function StudyList({ studies, ...row }: StudyListProps): ReactNode {
  return (
    <ul className="divide-y">
      {studies.map((study) => (
        <StudyRow key={study.id} study={study} {...row} />
      ))}
    </ul>
  );
}
