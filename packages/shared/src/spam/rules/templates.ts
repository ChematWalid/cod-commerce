import { z } from 'zod';
import { ruleDraftSchema } from './draft';
import templatesData from './template-data.json';

const templatesFileSchema = z
  .array(z.strictObject({ id: z.string().regex(/^[a-z]+(?:-[a-z]+)*$/u), rule: ruleDraftSchema }))
  .min(1);

/**
 * The ready-made rules of "Start from a ready-made rule" (D4607): each a valid rule draft on available fields,
 * checked when the module loads. Its words are the translation ids `spam.template.<id>.name` and `.hint`.
 */
export const SPAM_RULE_TEMPLATES = templatesFileSchema.parse(templatesData);

/** One of {@link SPAM_RULE_TEMPLATES}. */
export type SpamRuleTemplate = (typeof SPAM_RULE_TEMPLATES)[number];
