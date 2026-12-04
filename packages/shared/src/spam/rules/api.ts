import { z } from 'zod';
import type { SpamRuleDraft } from './draft';
import { SPAM_RULE_LIMITS, type SPAM_RULE_SCHEMA } from './files';
import type { SPAM_RULE_TEMPLATES } from './templates';

/** A saved rule of a store (D4600): its draft, its id and its place in the store's evaluation order (0 first). */
export interface SpamRuleView extends SpamRuleDraft {
  readonly id: string;
  readonly position: number;
}

/** `PUT /spam/rules/order`: every rule id of the store, once each, in the new evaluation order. */
export const spamRuleOrderSchema = z.strictObject({ ids: z.array(z.string()).max(SPAM_RULE_LIMITS.maxRules) });

/** What `GET /spam/rules/schema` serves (D4601): the builder renders only from it. */
export interface SpamRuleSchemaView {
  readonly schema: typeof SPAM_RULE_SCHEMA;
  readonly limits: typeof SPAM_RULE_LIMITS;
  readonly templates: typeof SPAM_RULE_TEMPLATES;
}
