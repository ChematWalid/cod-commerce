import type { IForbiddenRuleType } from 'dependency-cruiser' with { 'resolution-mode': 'import' };
import { featureEntryInfraOnly } from './feature-entry-rule';

/** The order-intake entry point that exposes its module and the migrate role's channel converge (P3.S4). */
export const ORDER_INTAKE_ENTRY = '^plugins/order-intake/index[.]ts$';

/** The spam entry point that exposes its module and the buyer ban facade customers reads (D4704). */
export const SPAM_ENTRY = '^plugins/spam/index[.]ts$';

/** The order-ops entry point that exposes its module, its registrars and the cancel port customers uses (D4705). */
export const ORDER_OPS_ENTRY = '^plugins/order-ops/index[.]ts$';

/** The team entry point that exposes its module and the business-scoped assignable members reader (P4.S4, D4422). */
export const TEAM_ENTRY = '^plugins/team/index[.]ts$';

/** The carriers entry point: its module, the adapter registrar, and the parcel reader tracking uses (P5.S1, P5.S2). */
export const CARRIERS_ENTRY = '^plugins/carriers/index[.]ts$';

/** The tracking entry point: its module and the services that apply a carrier's events (P5.S2, P5.S4). */
export const TRACKING_ENTRY = '^plugins/tracking/index[.]ts$';

export const RETURNS_ENTRY = '^plugins/returns/index[.]ts$';

export const INVENTORY_ENTRY = '^plugins/inventory/index[.]ts$';

export const FINANCE_ENTRY = '^plugins/finance/index[.]ts$';

export const FINANCE_DESK_ENTRY = '^plugins/finance/desk[.]ts$';

/** The entries of the order lane that other plugins may import (spam, order-ops, team), for `no-cross-plugin-internals`. */
export const ORDER_LANE_ENTRY_ALLOW: readonly string[] = [
  SPAM_ENTRY,
  ORDER_OPS_ENTRY,
  TEAM_ENTRY,
  CARRIERS_ENTRY,
  TRACKING_ENTRY,
  RETURNS_ENTRY,
  INVENTORY_ENTRY,
  FINANCE_ENTRY,
  FINANCE_DESK_ENTRY,
];

/** The adapters-only rules of the order lanes' entries, beside `rules.ts` so it stays within its size limit. */
export const ORDER_LANE_ENTRY_RULES: IForbiddenRuleType[] = [
  featureEntryInfraOnly(
    'order-intake-entry-infra-only',
    'order-intake',
    ORDER_INTAKE_ENTRY,
    "The order-intake entry exports Nest services and its module: outside order-intake only an adapter (infrastructure/), a plugin's root *.plugin.ts module file, a test kit or the server app may import it; application/, domain/ and api/ reach it through their own ports (P3.S4, D2104 pattern). Frontend apps never import it: the storefront calls its routes through the relay (ADR 0017).",
  ),
  featureEntryInfraOnly(
    'spam-entry-infra-only',
    'spam',
    SPAM_ENTRY,
    "The spam entry exports Nest services and its module: outside spam only an adapter (infrastructure/), a plugin's root *.plugin.ts module file, a test kit or the server app may import it; application/, domain/ and api/ reach it through their own ports (D4704, D2104 pattern). Frontend apps never import it (ADR 0017).",
  ),
  featureEntryInfraOnly(
    'order-ops-entry-infra-only',
    'order-ops',
    ORDER_OPS_ENTRY,
    "The order-ops entry exports Nest services and its module: outside order-ops only an adapter (infrastructure/), a plugin's root *.plugin.ts module file, a test kit or the server app may import it; application/, domain/ and api/ reach it through their own ports (D4705, D2104 pattern). Frontend apps never import it (ADR 0017).",
  ),
  featureEntryInfraOnly(
    'carriers-entry-infra-only',
    'carriers',
    CARRIERS_ENTRY,
    "The carriers entry exports Nest services and its module: outside carriers only an adapter (infrastructure/), a plugin's root *.plugin.ts module file, a test kit or the server app may import it; application/, domain/ and api/ reach it through their own ports (P5.S2, D2104 pattern). Frontend apps never import it (ADR 0017).",
  ),
  featureEntryInfraOnly(
    'tracking-entry-infra-only',
    'tracking',
    TRACKING_ENTRY,
    "The tracking entry exports Nest services and its module: outside tracking only an adapter (infrastructure/), a plugin's root *.plugin.ts module file, a test kit or the server app may import it; application/, domain/ and api/ reach it through their own ports (P5.S4, D2104 pattern). Frontend apps never import it (ADR 0017).",
  ),
  featureEntryInfraOnly(
    'returns-entry-infra-only',
    'returns',
    RETURNS_ENTRY,
    "The returns entry exports its Nest module and the registrar of the stock: outside returns only an adapter (infrastructure/), a plugin's root *.plugin.ts module file, a test kit or the server app may import it; application/, domain/ and api/ reach it through their own ports (P6.S1, D6157, D2104 pattern). Frontend apps never import it (ADR 0017).",
  ),
  featureEntryInfraOnly(
    'inventory-entry-infra-only',
    'inventory',
    INVENTORY_ENTRY,
    "The inventory entry exports Nest services and its module: outside inventory only an adapter (infrastructure/), a plugin's root *.plugin.ts module file, a test kit or the server app may import it; application/, domain/ and api/ reach it through their own ports (P6.S3, D2104 pattern). Frontend apps never import it (ADR 0017).",
  ),
  featureEntryInfraOnly(
    'finance-entry-infra-only',
    'finance',
    FINANCE_ENTRY,
    "The finance entry exports its Nest module and the reader of its settings: outside finance only an adapter (infrastructure/), a plugin's root *.plugin.ts module file, a test kit or the server app may import it; application/, domain/ and api/ reach it through their own ports (P6.S3, D2104 pattern). Frontend apps never import it (ADR 0017).",
  ),
  {
    name: 'finance-desk-entry-api-only',
    comment:
      "The finance desk entry exports what its routes share (gate, transaction, error answers): outside finance only an api/ layer or a plugin's root *.plugin.ts module file may import it (P6.S4, D58 pattern).",
    severity: 'error',
    from: { pathNot: ['^plugins/[^/]+/api/', '^plugins/[^/]+/[^/]+[.]plugin[.]ts$', '^plugins/finance/'] },
    to: { path: FINANCE_DESK_ENTRY },
  },
  featureEntryInfraOnly(
    'team-entry-infra-only',
    'team',
    TEAM_ENTRY,
    "The team entry exports Nest services and its module: outside team only an adapter (infrastructure/), a plugin's root *.plugin.ts module file, a test kit or the server app may import it; application/, domain/ and api/ reach it through their own ports (P4.S4, D4422, D2104 pattern). Frontend apps never import it (ADR 0017).",
  ),
];
