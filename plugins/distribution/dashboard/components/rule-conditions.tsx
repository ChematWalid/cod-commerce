import { LtrRun, useSettledActiveChannel, useSwitchableStores } from '@cod/plugin-merchant-shell/shell-api';
import { ORDER_CHANNELS } from '@cod/shared';
import { useLingui } from '@lingui/react';
import type { ReactNode } from 'react';
import type { RuleForm, RuleFormErrors } from '../model/rule-form';
import { SOURCE_MESSAGE_IDS } from '../model/state-labels';
import { wilayaOptionsOf } from '../model/wilaya-options';
import { CheckList } from './check-list';
import { NumberField } from './number-field';

interface ConditionsProps {
  readonly form: RuleForm;
  readonly errors: RuleFormErrors;
  readonly onChange: (change: Partial<RuleForm>) => void;
}

function Section({ title, children }: { readonly title: string; readonly children: ReactNode }): ReactNode {
  return (
    <section className="grid gap-1.5">
      <h4 className="text-sm font-medium">{title}</h4>
      {children}
    </section>
  );
}

function StoresPicker({ form, onChange }: ConditionsProps): ReactNode {
  const { i18n } = useLingui();
  const { activeChannelId } = useSettledActiveChannel();
  const stores = useSwitchableStores(activeChannelId).data?.stores ?? [];
  return (
    <CheckList
      legend={i18n._('distribution.cond-stores')}
      emptyId="distribution.cond-stores-empty"
      unknownLabelId="distribution.unknown-store"
      items={stores.map(({ id, name }) => ({ id, label: name }))}
      picked={form.storeIds}
      onChange={(storeIds) => {
        onChange({ storeIds });
      }}
    />
  );
}

function WilayasPicker({ form, onChange }: ConditionsProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <CheckList
      legend={i18n._('distribution.cond-wilayas')}
      searchLabelId="distribution.wilayas-search"
      emptyId="distribution.cond-wilayas-empty"
      unknownLabelId="distribution.unknown-wilaya"
      items={wilayaOptionsOf(i18n.locale).map(({ code, name, otherName }) => ({
        id: code,
        label: name,
        search: `${otherName} ${code}`,
        hint: <LtrRun>{code}</LtrRun>,
      }))}
      picked={form.wilayaCodes}
      onChange={(wilayaCodes) => {
        onChange({ wilayaCodes });
      }}
    />
  );
}

function SourcesPicker({ form, onChange }: ConditionsProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <CheckList
      legend={i18n._('distribution.cond-sources')}
      emptyId="distribution.cond-sources-empty"
      unknownLabelId="distribution.unknown-source"
      items={ORDER_CHANNELS.map((id) => ({ id, label: i18n._(SOURCE_MESSAGE_IDS[id]) }))}
      picked={form.sources}
      onChange={(sources) => {
        onChange({ sources });
      }}
    />
  );
}

/**
 * The conditions of a rule: every one chosen must match (AND), a condition left empty matches anything. At least one
 * is needed, which `errors.conditions` says.
 */
export function RuleConditions(props: ConditionsProps): ReactNode {
  const { i18n } = useLingui();
  return (
    <fieldset className="grid gap-3">
      <legend className="text-sm font-medium">{i18n._('distribution.cond-title')}</legend>
      <p className="text-muted-foreground text-xs">{i18n._('distribution.cond-hint')}</p>
      {props.errors.conditions !== undefined && (
        <p role="alert" className="text-destructive text-xs">
          {i18n._(props.errors.conditions)}
        </p>
      )}
      <Section title={i18n._('distribution.cond-stores')}>
        <StoresPicker {...props} />
      </Section>
      <Section title={i18n._('distribution.cond-wilayas')}>
        <WilayasPicker {...props} />
      </Section>
      <Section title={i18n._('distribution.cond-sources')}>
        <SourcesPicker {...props} />
      </Section>
      <NumberField
        label={i18n._('distribution.cond-total')}
        hint={i18n._('distribution.cond-total-hint')}
        value={props.form.totalAbove}
        error={props.errors.totalAbove}
        onChange={(totalAbove) => {
          props.onChange({ totalAbove });
        }}
      />
    </fieldset>
  );
}
