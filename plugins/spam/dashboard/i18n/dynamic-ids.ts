import {
  SPAM_RULE_ACTIONS,
  SPAM_RULE_ISSUES,
  SPAM_RULE_LIMITS,
  SPAM_RULE_SCHEMA,
  SPAM_RULE_TEMPLATES,
} from '@cod/shared';
import { HINT_MESSAGE_IDS } from '../model/rule-hints';
import { FIELD_OP_OVERRIDES, fieldOpIdOf, labelIdOf, templateHintIdOf, templateNameIdOf } from '../model/rule-labels';

const { fields, groups } = SPAM_RULE_SCHEMA;

const optionsOf = fields.flatMap(({ ops }) =>
  ops.flatMap(({ value }) => (value.type === 'enum' || value.type === 'enum_list' ? value.options : [])),
);

/**
 * Ids the scan cannot see (D89): the words of every id the rule schema holds (groups, fields, ops, options, windows,
 * what an unavailable field needs), the actions, the ready-made rules and the codes of a refused draft, all read from
 * the shared data so a new schema entry names the catalogue id it is missing.
 */
export const DYNAMIC_MESSAGE_IDS: readonly string[] = [
  ...groups.map((group) => labelIdOf('group', group)),
  ...fields.map(({ id }) => labelIdOf('field', id)),
  ...new Set(fields.flatMap(({ ops }) => ops.map(({ op }) => labelIdOf('op', op)))),
  ...FIELD_OP_OVERRIDES.map(([op, field]) => fieldOpIdOf(op, field)),
  ...new Set(optionsOf.map((option) => labelIdOf('option', option))),
  ...Object.keys(SPAM_RULE_LIMITS.windowsMs).map((window) => labelIdOf('window', window)),
  ...fields.flatMap(({ id, needs }) => (needs === undefined ? [] : [labelIdOf('needs', id)])),
  ...SPAM_RULE_ACTIONS.map((action) => labelIdOf('action', action)),
  ...SPAM_RULE_TEMPLATES.flatMap(({ id }) => [templateNameIdOf(id), templateHintIdOf(id)]),
  ...Object.values(SPAM_RULE_ISSUES),
  ...HINT_MESSAGE_IDS,
];
