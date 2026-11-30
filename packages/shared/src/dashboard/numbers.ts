/**
 * Number helpers every plugin dashboard shares. They live here rather than in the merchant shell's `shell-api`
 * because the dashboards' framework-free models use them, and those are unit-tested and typechecked without
 * `@vendure/dashboard`, which `shell-api` reaches.
 */

/** A whole amount or count with the display language's grouping and Latin digits, as amounts are written in Algeria. */
export function formatAmount(amount: number, language: string): string {
  return new Intl.NumberFormat(language === 'ar' ? 'ar-DZ' : 'en', { numberingSystem: 'latn' }).format(amount);
}
