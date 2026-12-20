import type { StatusColor } from './status-colors';

/** A cancel reason as seeded: its name, colour and whether cancelling with it needs a note. */
export interface SuggestedCancelReason {
  readonly name: string;
  readonly color: StatusColor;
  readonly askForNote: boolean;
}

/**
 * The seven reasons "Use suggested reasons" seeds, in order (second-pass.md "Status settings"). Seed data copied into
 * each business's `cancel_reason` rows once; the merchant edits the rows, never this list.
 */
export const SUGGESTED_CANCEL_REASONS: readonly SuggestedCancelReason[] = [
  { name: 'لم يرد على الهاتف', color: 'amber', askForNote: false },
  { name: 'غيّر رأيه', color: 'blue', askForNote: false },
  { name: 'سعر التوصيل مرتفع', color: 'orange', askForNote: false },
  { name: 'طلب وهمي / غير جاد', color: 'red', askForNote: false },
  { name: 'طلب مكرر', color: 'purple', askForNote: false },
  { name: 'المنتج غير متوفر', color: 'teal', askForNote: false },
  { name: 'أخرى', color: 'gray', askForNote: true },
];
