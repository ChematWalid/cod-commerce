const RULES_WITH_EXCEPTIONS: ReadonlySet<string> = new Set([
  '@typescript-eslint/no-deprecated',
  '@typescript-eslint/no-extraneous-class',
  '@typescript-eslint/no-magic-numbers',
  '@typescript-eslint/no-namespace',
  '@typescript-eslint/no-require-imports',
  '@typescript-eslint/no-unnecessary-type-parameters',
  '@typescript-eslint/no-unsafe-enum-assignment',
  '@typescript-eslint/prefer-promise-reject-errors',
  'cod-ids/no-numeric-id',
  'max-params',
  'no-control-regex',
]);

const LINT_COMMENT =
  /\/\/\s*(eslint-disable(?:-next-line|-line)?)(?![\w-])([^\n]*)|\/\*\s*(eslint(?:-disable(?:-next-line|-line)?)?)(?![\w-])([\s\S]*?)\*\//g;

function problemsOf(comment: string, named: string): string[] {
  if (comment === 'eslint') return ['sets rules in a comment'];
  const [list = ''] = named.split(/\s--\s/);
  const rules = list.split(',').map((rule) => rule.trim());
  return rules.flatMap((rule) => {
    if (rule === '') return ['switches off every rule'];
    return RULES_WITH_EXCEPTIONS.has(rule) ? [] : [`switches off ${rule}`];
  });
}

export const forbiddenLintExceptions = (source: string): string[] =>
  [...source.matchAll(LINT_COMMENT)].flatMap(([, line, lineRules, block, blockRules]) =>
    problemsOf(line ?? block ?? '', lineRules ?? blockRules ?? ''),
  );
