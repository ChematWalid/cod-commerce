import { type StoreScope, storePathFor } from '@cod/plugin-merchant-shell/shell-api';
import type { SpamRuleSchemaView, SavedSpamRule } from '@cod/shared';
import { useLingui } from '@lingui/react';
import { useNavigate } from '@tanstack/react-router';
import { toast } from '@vendure/dashboard';
import { useRef, useState } from 'react';
import { SPAM_SETTINGS_PATH } from '../constants';
import { draftOf, emptyForm, formOf, isChanged, type MintKey, type RuleForm } from '../model/rule-draft';
import { type GroupedIssues, groupIssues, NO_ISSUES, ruleIssuesOf } from '../model/rule-issues';
import { templateNameIdOf, type Translate, wordsOr } from '../model/rule-labels';
import { useRuleWrite } from '../rule-queries';
import { useRuleWords } from './use-rule-words';

export interface RuleEditorInput {
  readonly view: SpamRuleSchemaView;
  /** The rule being edited; `null` for a new one. */
  readonly rule: SavedSpamRule | null;
  /** The ready-made rule a new rule starts from, by its id. */
  readonly templateId: string | undefined;
  readonly scope: StoreScope;
  readonly storeAlias: string;
  readonly canManage: boolean;
}

export const mintKey: MintKey = () => crypto.randomUUID();

/** What the builder starts with: the saved rule, a ready-made one filled in, or an empty rule. */
function startForms(input: RuleEditorInput, translate: Translate): { saved: RuleForm; form: RuleForm } {
  const saved = input.rule === null ? emptyForm(input.view.schema, mintKey) : formOf(input.rule, mintKey);
  const template = input.view.templates.find(({ id }) => id === input.templateId);
  if (input.rule !== null || template === undefined) return { saved, form: saved };
  const name = wordsOr(translate, templateNameIdOf(template.id), template.rule.name);
  return { saved, form: formOf({ ...template.rule, name }, mintKey) };
}

/** The save: creates or replaces the rule, then goes back to the list; a 400 comes back as issues to show. */
function useRuleSave(input: RuleEditorInput, setIssues: (issues: GroupedIssues) => void) {
  const { i18n } = useLingui();
  const navigate = useNavigate();
  const bypass = useRef(false);
  const write = useRuleWrite<SavedSpamRule>(input.scope, true);
  const save = (form: RuleForm): void => {
    const editing = input.rule;
    write.mutate(
      {
        suffix: editing === null ? '' : `/${encodeURIComponent(editing.id)}`,
        method: editing === null ? 'POST' : 'PUT',
        body: editing === null ? draftOf(form) : { ...draftOf(form), expectedUpdatedAt: editing.updatedAt },
      },
      {
        onSuccess: () => {
          bypass.current = true;
          toast.success(i18n._('spam.rule.saved'));
          void navigate({ to: storePathFor(SPAM_SETTINGS_PATH, input.storeAlias) });
        },
        onError: (error) => {
          setIssues(groupIssues(ruleIssuesOf(error)));
        },
      },
    );
  };
  return { save, saving: write.isPending, bypass };
}

/** The builder's state: the form, what was last saved, the refusals of the last save, and how to change or save it. */
export function useRuleEditor(input: RuleEditorInput) {
  const words = useRuleWords();
  const [start] = useState(() => ({ ...startForms(input, words.translate), rule: input.rule }));
  const [form, setForm] = useState<RuleForm>(start.form);
  const [issues, setIssues] = useState<GroupedIssues>(NO_ISSUES);
  const { save, saving, bypass } = useRuleSave({ ...input, rule: start.rule }, setIssues);
  return {
    words,
    form,
    issues,
    bypass,
    saving,
    changed: input.canManage && isChanged(form, start.saved),
    change: (next: RuleForm): void => {
      setForm(next);
      setIssues(NO_ISSUES);
    },
    discard: (): void => {
      setForm(start.saved);
      setIssues(NO_ISSUES);
    },
    save: (): void => {
      save(form);
    },
  };
}
