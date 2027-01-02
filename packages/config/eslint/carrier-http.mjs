// @ts-check

/** The plugins that hold a carrier's adapter (P5.S4 to S7). `plugins/carriers` itself owns the guarded client. */
const GUARDED_FILES = ['**/plugins/carrier-*/**'];
const UNGUARDED_FILES = ['**/*.test.ts', '**/tests/**', '**/*.config.{ts,mts}'];

/** What opens a connection, or (`module`) loads what does. */
const CONNECTING_MODULE = /^(?:(?:node:)?(?:https?|http2|net|tls|module)|undici|axios|got)(?:\/|$)/;
const GLOBAL_OBJECTS = new Set(['globalThis', 'global', 'self', 'window']);

/**
 * The text of a string literal or of a template without values; undefined for anything only known at run time.
 *
 * @param {import('estree').Node | null | undefined} node
 * @returns {string | undefined}
 */
const textOf = (node) => {
  if (node?.type === 'Literal' && typeof node.value === 'string') return node.value;
  if (node?.type === 'TemplateLiteral' && node.expressions.length === 0) return node.quasis[0]?.value.cooked ?? '';
  return undefined;
};

/**
 * True for the key `name`, written `x.name`, `x['name']` or `{ name }`.
 *
 * @param {import('estree').Node} key
 * @param {boolean} computed
 * @param {string} name
 */
const isKey = (key, computed, name) =>
  (!computed && key.type === 'Identifier' && key.name === name) || textOf(key) === name;

/** @param {import('estree').Node | null | undefined} node */
const isGlobalObject = (node) => node?.type === 'Identifier' && GLOBAL_OBJECTS.has(node.name);

/** @param {import('estree').Node | undefined} specifier */
const opensConnection = (specifier) => CONNECTING_MODULE.test(textOf(specifier) ?? '');

/** @param {import('estree').MemberExpression} node */
const readsConnection = ({ object, property, computed }) =>
  (isGlobalObject(object) && isKey(property, computed, 'fetch')) || isKey(property, computed, 'getBuiltinModule');

/** @param {import('estree').VariableDeclarator} node */
const fetchTakenFromGlobal = ({ id, init }) =>
  id.type === 'ObjectPattern' && isGlobalObject(init)
    ? id.properties.find((property) => property.type === 'Property' && isKey(property.key, property.computed, 'fetch'))
    : undefined;

/** @param {import('eslint').SourceCode} sourceCode */
const unboundFetches = ({ scopeManager: { globalScope } }) =>
  [...(globalScope?.through ?? []), ...(globalScope?.set.get('fetch')?.references ?? [])]
    .filter(({ identifier, resolved }) => identifier.name === 'fetch' && !resolved?.defs.length)
    .map(({ identifier }) => identifier);

/**
 * An adapter's request carries a merchant's credentials to an address the merchant may have typed, so it goes through
 * `call.http`, the one client that checks where it ends up (D5122).
 *
 * @type {import('eslint').Rule.RuleModule}
 */
const noOwnConnection = {
  meta: {
    type: 'problem',
    schema: [],
    messages: {
      connection:
        "Reach the carrier through call.http: a connection of the adapter's own skips the address guard (D5122).",
    },
  },
  create(context) {
    /** @param {import('estree').Node} node */
    const report = (node) => {
      context.report({ node, messageId: 'connection' });
    };
    /** @param {{ source?: import('estree').Node | null }} node */
    const checkStatic = ({ source }) => {
      if (source && opensConnection(source)) report(source);
    };
    /** @param {import('estree').Node} node @param {import('estree').Node | undefined} specifier */
    const checkLoaded = (node, specifier) => {
      if (textOf(specifier) === undefined || opensConnection(specifier)) report(node);
    };
    return {
      ImportDeclaration: checkStatic,
      ExportNamedDeclaration: checkStatic,
      ExportAllDeclaration: checkStatic,
      ImportExpression: (node) => {
        checkLoaded(node, node.source);
      },
      CallExpression(node) {
        if (node.callee.type === 'Identifier' && node.callee.name === 'require') checkLoaded(node, node.arguments[0]);
      },
      /** @param {{ expression: import('estree').Node } & import('estree').Node} node `import x = require('…')` */
      TSExternalModuleReference(node) {
        checkLoaded(node, node.expression);
      },
      MemberExpression(node) {
        if (readsConnection(node)) report(node);
      },
      VariableDeclarator(node) {
        const fetched = fetchTakenFromGlobal(node);
        if (fetched) report(fetched);
      },
      'Program:exit'() {
        unboundFetches(context.sourceCode).forEach(report);
      },
    };
  },
};

/** The carrier connection gate: a rule of its own, for the reason `process-env.mjs` gives. */
export const carrierHttpConfig = {
  files: GUARDED_FILES,
  ignores: UNGUARDED_FILES,
  plugins: { 'cod-carrier': { rules: { 'no-own-connection': noOwnConnection } } },
  rules: { 'cod-carrier/no-own-connection': 'error' },
};
