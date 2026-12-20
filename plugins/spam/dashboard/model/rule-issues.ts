import { SPAM_ERROR_CODES, SPAM_RULE_ISSUES } from '@cod/shared';
import { SpamApiError } from './errors';
import { type LabelKind, labelIdOf, labelOf, type Translate, wordsOr } from './rule-labels';

/** One refusal of a rule draft as the 400 answers it: where, a stable code and the params its words take. */
export interface RuleIssue {
  readonly path: string;
  readonly code: string;
  readonly params: Readonly<Record<string, string | number>>;
}

/** The refusals of a draft, sorted to where they show: the name, the rule as a whole, or one row. */
export interface GroupedIssues {
  readonly name: readonly RuleIssue[];
  readonly rule: readonly RuleIssue[];
  readonly rows: ReadonlyMap<number, readonly RuleIssue[]>;
}

export const NO_ISSUES: GroupedIssues = { name: [], rule: [], rows: new Map() };

const GENERIC_ISSUE_ID = 'spam.rule.issue-generic';
const KNOWN_CODES: ReadonlySet<string> = new Set(Object.values(SPAM_RULE_ISSUES));

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

function paramsOf(value: unknown): RuleIssue['params'] {
  if (!isRecord(value)) return {};
  const entries = Object.entries(value).filter(
    (entry): entry is [string, string | number] => typeof entry[1] === 'string' || typeof entry[1] === 'number',
  );
  return Object.fromEntries(entries);
}

/** The refusals in a 400 of a rule write; anything that is not one reads as none (the caller then says it generically). */
export function ruleIssuesOf(error: unknown): readonly RuleIssue[] {
  if (!(error instanceof SpamApiError) || error.code !== SPAM_ERROR_CODES.INVALID_INPUT) return [];
  if (!Array.isArray(error.issues)) return [];
  return error.issues.flatMap((entry: unknown): RuleIssue[] => {
    if (!isRecord(entry) || typeof entry['code'] !== 'string') return [];
    const path = typeof entry['path'] === 'string' ? entry['path'] : '';
    return [{ path, code: entry['code'], params: paramsOf(entry['params']) }];
  });
}

const ROW_PATH = /^conditions\.(\d+)(?:\.|$)/u;

/** Sorts issues by their path: `name`, `conditions` (the rule), `conditions.<index>.…` (a row). */
export function groupIssues(issues: readonly RuleIssue[]): GroupedIssues {
  const name: RuleIssue[] = [];
  const rule: RuleIssue[] = [];
  const rows = new Map<number, RuleIssue[]>();
  for (const issue of issues) {
    const row = ROW_PATH.exec(issue.path);
    if (row?.[1] !== undefined) rows.set(Number(row[1]), [...(rows.get(Number(row[1])) ?? []), issue]);
    else if (issue.path === 'name') name.push(issue);
    else rule.push(issue);
  }
  return { name, rule, rows };
}

/** A phone prefix is short in digits, not in characters of text. */
const DIGITS_TOO_SHORT_ID = 'spam.rule.value-too-short-digits';

/**
 * The catalogue id of an issue's sentence: its code when we have words for it, else the generic one. `valueType` is
 * the value type of the row the issue belongs to, which words "too short" for what the value is made of.
 */
export function issueMessageIdOf(code: string, valueType?: string): string {
  if (code === SPAM_RULE_ISSUES.VALUE_TOO_SHORT && valueType === 'phone_prefix_list') return DIGITS_TOO_SHORT_ID;
  return KNOWN_CODES.has(code) ? code : GENERIC_ISSUE_ID;
}

/** Params that name a schema id are shown in its words; the others (limits) as they are. */
const PARAM_KINDS: Readonly<Record<string, LabelKind>> = {
  field: 'field',
  op: 'op',
  option: 'option',
  window: 'window',
};

/** The values an issue's sentence fills its placeholders with. */
export function issueValuesOf(issue: RuleIssue, translate: Translate): Record<string, string | number> {
  const { field, needs } = issue.params;
  const entries = Object.entries(issue.params).map(([name, value]): [string, string | number] => {
    const kind = PARAM_KINDS[name];
    if (name === 'needs' && typeof needs === 'string' && typeof field === 'string') {
      return [name, wordsOr(translate, labelIdOf('needs', field), needs)];
    }
    return [name, kind === undefined || typeof value !== 'string' ? value : labelOf(translate, kind, value)];
  });
  return Object.fromEntries(entries);
}
