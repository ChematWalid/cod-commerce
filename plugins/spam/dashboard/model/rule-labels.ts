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

/** What each action does, for the picker: the catalogue id of its explanation (its name is `labelIdOf('action')`). */
export const ACTION_HINT_IDS: Readonly<Record<SpamRuleAction, string>> = {
  spam: 'spam.rule.action-spam-hint',
  flag: 'spam.rule.action-flag-hint',
  accept: 'spam.rule.action-accept-hint',
};
