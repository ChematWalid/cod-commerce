import { z } from 'zod';
import { INT_COLUMN_MAX } from '../catalog/constants';

/** The value kinds of a custom order field. */
export const CUSTOM_FIELD_KINDS = ['text', 'number', 'choice'] as const;
/** One of {@link CUSTOM_FIELD_KINDS}. */
export type CustomFieldKind = (typeof CUSTOM_FIELD_KINDS)[number];

const KEY_PATTERN = /^[a-z][a-z0-9_]{0,39}$/;
const LABEL_MAX = 60;
const OPTION_MAX = 60;
const OPTIONS_MAX = 20;
const label = z.string().trim().min(1).max(LABEL_MAX);
/** GraphQL sends an unset nullable input field as `null`; REST leaves it out: both mean "not given". */
const unset = <T extends z.ZodType>(schema: T) => z.preprocess((value) => value ?? undefined, schema.optional());

/** A business's custom order field (D4307): `choice` needs options; labels are Arabic and English. */
export const customFieldDefinitionSchema = z
  .strictObject({
    key: z.string().regex(KEY_PATTERN),
    label: z.strictObject({ ar: label, en: label }),
    kind: z.enum(CUSTOM_FIELD_KINDS),
    options: unset(z.array(z.string().trim().min(1).max(OPTION_MAX)).min(1).max(OPTIONS_MAX)),
    required: z.boolean(),
    active: z.boolean(),
    sortOrder: unset(z.number().int().min(0).max(INT_COLUMN_MAX)),
  })
  .refine((field) => (field.kind === 'choice') === (field.options !== undefined));

/** A parsed {@link customFieldDefinitionSchema}. */
export type CustomFieldDefinition = z.output<typeof customFieldDefinitionSchema>;

/** An order's custom field values by field key (`cod_order.customFieldValues`, D4307): a number field holds a number. */
export type CustomFieldValues = Readonly<Record<string, string | number>>;

/** Custom fields one business may define: each is a row read on every order page. */
export const CUSTOM_FIELDS_MAX = 30;
/** Longest text value of a custom field. */
export const CUSTOM_FIELD_TEXT_MAX = 500;

/** `PUT /orders/custom-field-definitions`: the fields to add or change by key; a key left out is kept as it is. */
export const customFieldDefinitionsRequestSchema = z.strictObject({
  fields: z
    .array(customFieldDefinitionSchema)
    .max(CUSTOM_FIELDS_MAX)
    .refine((fields) => new Set(fields.map((field) => field.key)).size === fields.length),
});

/** `PATCH /orders/:id/custom-fields`: the values to change by field key; an empty text clears one, a key left out keeps its value. */
export const customFieldValuesRequestSchema = z.strictObject({
  values: z.record(z.string(), z.union([z.string().max(CUSTOM_FIELD_TEXT_MAX), z.number()])),
});
