import { z } from 'zod';
import { idSchema } from '../ids/id-schema';
import { ORDER_CHANNELS } from '../intake/constants';
import { hasBidiControl, hasControlCharacter, hasLoneSurrogate } from '../text/control-characters';
import { WILAYA_CODES } from '../wilayas/wilayas';
import { DISTRIBUTION_LIMITS as LIMITS } from './constants';

const uniqueList = <T extends z.ZodType>(item: T, min: number, max: number) =>
  z
    .array(item)
    .min(min)
    .max(max)
    .refine((list) => new Set(list).size === list.length);

const cleanText = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((value) => !hasControlCharacter(value) && !hasBidiControl(value) && !hasLoneSurrogate(value));

/** What an order must match for a rule: every present key (AND); an absent key matches anything (D4406). */
const conditionsSchema = z
  .strictObject({
    storeIds: uniqueList(idSchema, 1, LIMITS.ruleStores).optional(),
    wilayaCodes: uniqueList(z.enum(WILAYA_CODES), 1, LIMITS.ruleWilayas).optional(),
    sources: uniqueList(z.enum(ORDER_CHANNELS), 1, ORDER_CHANNELS.length).optional(),
    /** Whole DZD: the rule matches orders whose total is above it. */
    totalAbove: z.number().int().min(0).optional(),
  })
  .refine((conditions) => Object.keys(conditions).length > 0);

/** A rule as written: the order manager ids are administrator ids from the summary's members (D4408). */
export const assignmentRuleDraftSchema = z.strictObject({
  name: cleanText(LIMITS.ruleNameMax),
  enabled: z.boolean(),
  conditions: conditionsSchema,
  targetIds: uniqueList(idSchema, LIMITS.ruleTargets.min, LIMITS.ruleTargets.max),
});

/** A rule as written; see {@link assignmentRuleDraftSchema}. */
export type AssignmentRuleDraft = z.output<typeof assignmentRuleDraftSchema>;

/** A stored rule: the draft with its id and its place in the ordered list. */
export interface AssignmentRuleView extends AssignmentRuleDraft {
  readonly id: string;
  readonly position: number;
}

export interface SavedAssignmentRule extends AssignmentRuleView {
  readonly updatedAt: string;
}

/** `PUT /orders/assignment-rules/:id`: the whole rule, with the `updatedAt` it was read at. */
export const assignmentRuleUpdateSchema = assignmentRuleDraftSchema.extend({ expectedUpdatedAt: z.iso.datetime() });

export type AssignmentRuleUpdate = z.output<typeof assignmentRuleUpdateSchema>;

/** `PATCH /orders/assignment-rules/:id` and `PATCH /spam/rules/:id`: only whether the rule is on. */
export const ruleSwitchSchema = z.strictObject({ enabled: z.boolean() });

/** `PUT /orders/assignment-rules/reorder`: every rule id, in the new order. */
export const ruleReorderSchema = z.strictObject({ ids: uniqueList(idSchema, 0, LIMITS.rules) });
