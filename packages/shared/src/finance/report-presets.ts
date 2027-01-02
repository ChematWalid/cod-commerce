import { daysAfter, monthOf } from '../time/business-day';
import type { ReportDays } from './profit-report';
import presets from './report-preset-rules.json';

export type ReportPreset = keyof typeof presets;
type PresetRule = { readonly days: number } | { readonly monthsBack: number };

const RULES: Readonly<Record<ReportPreset, PresetRule>> = presets;

export const REPORT_PRESETS = Object.keys(presets) as [ReportPreset, ...ReportPreset[]];

/** The days a preset stands for on the day `today`, never one that is still to come. */
export function presetDaysOf(preset: ReportPreset, today: string): ReportDays {
  const rule = RULES[preset];
  if ('days' in rule) return { from: daysAfter(today, 1 - rule.days), to: today };
  let month = monthOf(today);
  for (let back = 0; back < rule.monthsBack; back += 1) month = monthOf(daysAfter(month.first, -1));
  return { from: month.first, to: month.last < today ? month.last : today };
}
