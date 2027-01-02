import {
  ACTIVE_STORE_ALIAS,
  StoreScopedPage,
  storePathFor,
  type SwitchableStoreView,
  useHeldPermissions,
  useStoreScope,
} from '@cod/plugin-merchant-shell/shell-api';
import type { SavedSpamRule } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { Link, useParams, useSearch } from '@tanstack/react-router';
import { Button, Page, PageBlock, PageLayout, PageTitle } from '@vendure/dashboard';
import { type ReactNode, useId } from 'react';
import { LoadError, LoadingRows } from '../components/list-states';
import { RuleFormFields } from '../components/rule-form';
import { RuleLeaveGuard, RuleUnsavedBar } from '../components/rule-unsaved-bar';
import { MANAGE_SPAM_KEY, RULE_PAGE_ID, SPAM_SETTINGS_PATH, TEMPLATE_SEARCH_PARAM, VIEW_SPAM_KEY } from '../constants';
import { mintKey, type RuleEditorInput, useRuleEditor } from '../hooks/use-rule-editor';
import { useRuleSchema, useSpamRules } from '../rule-queries';

function BackToRules({ storeAlias }: { readonly storeAlias: string }): ReactNode {
  const { i18n } = useLingui();
  return (
    <Button
      variant="link"
      size="sm"
      className="h-8 gap-1 px-0 underline"
      render={<Link to={storePathFor(SPAM_SETTINGS_PATH, storeAlias)} />}
    >
      <span aria-hidden="true" className="rtl:rotate-180">
        ←
      </span>
      {i18n._('spam.rule.back')}
    </Button>
  );
}

/** The builder once the schema and the rule are known. */
function RuleEditor(props: RuleEditorInput): ReactNode {
  const { i18n } = useLingui();
  const formId = useId();
  const editor = useRuleEditor(props);
  return (
    <Page pageId={RULE_PAGE_ID}>
      <PageTitle>{props.rule === null ? i18n._('spam.rule.new-heading') : <bdi>{props.rule.name}</bdi>}</PageTitle>
      <PageLayout>
        <PageBlock column="main" blockId="spam-rule-form" title={i18n._('spam.rule.block-title')}>
          <div className="grid gap-4">
            <div>
              <BackToRules storeAlias={props.storeAlias} />
            </div>
            <RuleFormFields
              view={props.view}
              scope={props.scope}
              form={editor.form}
              issues={editor.issues}
              words={editor.words}
              disabled={!props.canManage || editor.saving}
              formId={formId}
              mintKey={mintKey}
              onChange={editor.change}
              onSubmit={editor.save}
            />
          </div>
        </PageBlock>
      </PageLayout>
      <RuleUnsavedBar changed={editor.changed} saving={editor.saving} formId={formId} onDiscard={editor.discard} />
      <RuleLeaveGuard active={editor.changed} bypass={editor.bypass} />
    </Page>
  );
}

/** Finds the rule of the URL among the store's; one the store does not have is said so, with the way back. */
function RuleSelected({
  ruleId,
  rules,
  ...input
}: Omit<RuleEditorInput, 'rule'> & { readonly ruleId: string | null; readonly rules: readonly SavedSpamRule[] }) {
  const { i18n } = useLingui();
  const rule = rules.find(({ id }) => id === ruleId) ?? null;
  if (ruleId !== null && rule === null) {
    return (
      <div role="alert" className="grid justify-items-start gap-2 p-4 text-sm">
        <p>{i18n._('spam.error-rule-not-found')}</p>
        <BackToRules storeAlias={input.storeAlias} />
      </div>
    );
  }
  return <RuleEditor {...input} key={`${input.scope.storeId}:${ruleId ?? 'new'}`} rule={rule} />;
}

/** The ready-made rule named by `?template=`, if the URL has one. */
function useTemplateId(): string | undefined {
  const search: Record<string, unknown> = useSearch({ strict: false });
  const template = search[TEMPLATE_SEARCH_PARAM];
  return typeof template === 'string' ? template : undefined;
}

/** Loads what the builder renders from, with its loading and error states. */
function RuleLoader(props: {
  readonly store: SwitchableStoreView | undefined;
  readonly ruleId: string | null;
}): ReactNode {
  const scope = useStoreScope(props.store);
  const canManage = useHeldPermissions(scope).has(MANAGE_SPAM_KEY);
  const schema = useRuleSchema(scope);
  const rules = useSpamRules(scope);
  const templateId = useTemplateId();
  if (schema.isError) return <LoadError error={schema.error} onRetry={() => void schema.refetch()} />;
  if (rules.isError) return <LoadError error={rules.error} onRetry={() => void rules.refetch()} />;
  if (scope === null || !schema.isSuccess || !rules.isSuccess) return <LoadingRows />;
  return (
    <RuleSelected
      view={schema.data}
      rules={rules.data}
      ruleId={props.ruleId}
      templateId={templateId}
      scope={scope}
      storeAlias={props.store?.id ?? ACTIVE_STORE_ALIAS}
      canManage={canManage}
    />
  );
}

/** `/stores/$storeId/settings/spam-rules/new`: needs the manage key; `?template=<id>` starts from a ready-made rule. */
export function NewRulePage(): ReactNode {
  return (
    <StoreScopedPage permission={MANAGE_SPAM_KEY}>
      {({ store }) => <RuleLoader store={store} ruleId={null} />}
    </StoreScopedPage>
  );
}

/** `/stores/$storeId/settings/spam-rules/$ruleId`: the view key opens it read-only, the manage key lets it save. */
export function EditRulePage(): ReactNode {
  const params: { readonly ruleId?: string } = useParams({ strict: false });
  return (
    <StoreScopedPage permission={VIEW_SPAM_KEY}>
      {({ store }) => <RuleLoader store={store} ruleId={params.ruleId ?? null} />}
    </StoreScopedPage>
  );
}
