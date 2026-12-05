import { z } from 'zod';

/** The value kinds of a custom order field. */
export const CUSTOM_FIELD_KINDS = ['text', 'number', 'choice'] as const;
/** One of {@link CUSTOM_FIELD_KINDS}. */
export type CustomFieldKind = (typeof CUSTOM_FIELD_KINDS)[number];

const KEY_PATTERN = /^[a-z][a-z0-9_]{0,39}$/;
const LABEL_MAX = 60;
const OPTION_MAX = 60;
const OPTIONS_MAX = 20;
const label = z.string().trim().min(1).max(LABEL_MAX);

/** A business's custom order field (D4307): `choice` needs options; labels are Arabic and English. */
export const customFieldDefinitionSchema = z
  .strictObject({
    key: z.string().regex(KEY_PATTERN),
    label: z.strictObject({ ar: label, en: label }),
    kind: z.enum(CUSTOM_FIELD_KINDS),
    options: z.array(z.string().trim().min(1).max(OPTION_MAX)).min(1).max(OPTIONS_MAX).optional(),
    required: z.boolean(),
    active: z.boolean(),
    sortOrder: z.number().int().min(0).optional(),
  })
  .refine((field) => (field.kind === 'choice') === (field.options !== undefined));

/** A parsed {@link customFieldDefinitionSchema}. */
export type CustomFieldDefinition = z.output<typeof customFieldDefinitionSchema>;

/** An order's custom field values by field key (`cod_order.customFieldValues`, D4307): a number field holds a number. */
export type CustomFieldValues = Readonly<Record<string, string | number>>;
