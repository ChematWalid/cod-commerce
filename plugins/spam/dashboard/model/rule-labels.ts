import type { SpamRuleAction } from '@cod/shared';

/** What a schema id names; each kind has its own catalogue namespace `spam.rule.<kind>.<id>`. */
export type LabelKind = 'group' | 'field' | 'op' | 'option' | 'window' | 'needs' | 'action';

/** The catalogue id of a schema id's words. */
export const labelIdOf = (kind: LabelKind, id: string): string => `spam.rule.${kind}.${id}`;

/** The catalogue ids of a ready-made rule's name and hint (`templates.ts`). */
export const templateNameIdOf = (templateId: string): string => `spam.template.${templateId}.name`;
export const templateHintIdOf = (templateId: string): string => `spam.template.${templateId}.hint`;

/** Turns a catalogue id into its words in the shown language (`i18n._`). */
export type Translate = (messageId: string) => string;

/** The words of a catalogue id, or `fallback` when the catalogue has none (the id comes back untranslated). */
export function wordsOr(translate: Translate, messageId: string, fallback: string): string {
  const words = translate(messageId);
  return words === messageId ? fallback : words;
}

/**
 * The words of a schema id, or the raw id when the catalogue has none: the schema can grow a field, op or option
 * before the translators do, and the builder must still render it (D4601).
 */
export const labelOf = (translate: Translate, kind: LabelKind, id: string): string =>
  wordsOr(translate, labelIdOf(kind, id), id);

/**
 * The (op, field) pairs a language words differently from the op's own words: Arabic agrees "is one of" with a
 * feminine field ("الولاية هي إحدى"). Each has a catalogue id `spam.rule.op.<op>.<field>` ({@link fieldOpIdOf}).
 */
export const FIELD_OP_OVERRIDES: readonly (readonly [op: string, field: string])[] = [['in_list', 'wilaya']];

export const fieldOpIdOf = (op: string, field: string): string => `spam.rule.op.${op}.${field}`;

/** The words of an op as the field takes them: the pair's own words when it has some, else the op's. */
export function opLabelOf(translate: Translate, field: string, op: string): string {
  const overridden = FIELD_OP_OVERRIDES.some(([overOp, overField]) => overOp === op && overField === field);
  return overridden
    ? wordsOr(translate, fieldOpIdOf(op, field), labelOf(translate, 'op', op))
    : labelOf(translate, 'op', op);
}

/** What each action does, for the picker: the catalogue id of its explanation (its name is `labelIdOf('action')`). */
export const ACTION_HINT_IDS: Readonly<Record<SpamRuleAction, string>> = {
  spam: 'spam.rule.action-spam-hint',
  flag: 'spam.rule.action-flag-hint',
  accept: 'spam.rule.action-accept-hint',
};
