import { z } from 'zod';
import limitsData from './limits.json';
import schemaData from './schema.json';

const positiveInt = z.number().int().positive();

/** The shape `limits.json` must have; checked when the module loads, so a bad edit fails fast (D4601). */
const limitsFileSchema = z.strictObject({
  maxRules: positiveInt,
  maxConditions: positiveInt,
  maxListValues: positiveInt,
  maxListChars: positiveInt,
  maxListCharsBusiness: positiveInt,
  maxValueChars: positiveInt,
  nameMax: positiveInt,
  minContains: positiveInt,
  minWord: positiveInt,
  minPhonePrefix: positiveInt,
  windowsMs: z.record(z.string().min(1), positiveInt),
  quality: z.strictObject({
    thinOrders: positiveInt,
    minDecided: positiveInt,
    minMatchedForShare: positiveInt,
    deliveredShare: z.number().gt(0).lt(1),
    broadShare: z.number().gt(0).lt(1),
    /** The newest orders a backtest reads, within the last `sampleDays`. */
    sampleMax: positiveInt,
    sampleDays: positiveInt,
  }),
});

/** The caps and thresholds of the rule builder, read from `limits.json` (data-model.md "Spam rules"). */
export const SPAM_RULE_LIMITS = limitsFileSchema.parse(limitsData);

/** The limits a text list takes its minimum value length from (`minChars` in the schema). */
export type SpamRuleMinCharsKey = 'minContains' | 'minWord';

const bounds = { min: z.number().int(), max: z.number().int() };

/** What a condition's `value` must look like, by `type`; the validators read these descriptors. */
const valueDescriptorSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('text_list'), minChars: z.enum(['minContains', 'minWord']) }),
  z.strictObject({ type: z.literal('phone_list') }),
  z.strictObject({ type: z.literal('phone_prefix_list') }),
  z.strictObject({ type: z.literal('province_list'), ...bounds }),
  z.strictObject({ type: z.literal('product_list') }),
  z.strictObject({ type: z.literal('int'), ...bounds }),
  z.strictObject({ type: z.literal('int_range'), ...bounds }),
  z.strictObject({ type: z.literal('enum'), options: z.array(z.string().min(1)).min(1) }),
  z.strictObject({ type: z.literal('enum_list'), options: z.array(z.string().min(1)).min(1) }),
  z.strictObject({ type: z.literal('windowed_count'), windows: z.array(z.string().min(1)).min(1), ...bounds }),
  z.strictObject({ type: z.literal('none') }),
]);

/** A value type of the schema, e.g. `{ type: 'int', min: 1, max: 120 }`. */
export type SpamRuleValueDescriptor = z.output<typeof valueDescriptorSchema>;

const RULE_GROUPS = ['order', 'history', 'identity'] as const;

const fieldSchema = z.strictObject({
  id: z.string().min(1),
  group: z.enum(RULE_GROUPS),
  available: z.boolean(),
  /** Why an unavailable field cannot be used yet; present exactly when `available` is false. */
  needs: z.string().min(1).optional(),
  /** True: the field is buyer data (name, address, phone), so a backtest on it needs `orders.spam.view-phone` (D4614). */
  pii: z.boolean().optional(),
  /** False: a rule on this field may flag or accept but never hold (To Spam). */
  canHold: z.boolean(),
  ops: z.array(z.strictObject({ op: z.string().min(1), value: valueDescriptorSchema })).min(1),
});

const hasUnique = (values: readonly string[]): boolean => new Set(values).size === values.length;

const schemaFileSchema = z
  .strictObject({
    groups: z.tuple([z.literal('order'), z.literal('history'), z.literal('identity')]),
    fields: z.array(fieldSchema).min(1),
  })
  .superRefine(({ fields }, context) => {
    const windows = SPAM_RULE_LIMITS.windowsMs;
    if (!hasUnique(fields.map(({ id }) => id))) context.addIssue({ code: 'custom', message: 'duplicate field id' });
    for (const field of fields) {
      if (field.available === (field.needs !== undefined)) {
        context.addIssue({ code: 'custom', message: `${field.id}: needs is set exactly when unavailable` });
      }
      if (!hasUnique(field.ops.map(({ op }) => op))) {
        context.addIssue({ code: 'custom', message: `${field.id}: duplicate op` });
      }
      for (const { value } of field.ops) {
        if (value.type === 'windowed_count' && !value.windows.every((id) => id in windows)) {
          context.addIssue({ code: 'custom', message: `${field.id}: unknown window` });
        }
      }
    }
  });

/** One field of the rule schema (D4601): its ops, value types and whether the engine can evaluate it yet. */
export type SpamRuleField = z.output<typeof fieldSchema>;

/** The rule schema the builder renders and the validator enforces, read from `schema.json` (D4601). */
export const SPAM_RULE_SCHEMA = schemaFileSchema.parse(schemaData);
