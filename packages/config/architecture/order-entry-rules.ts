import type { IForbiddenRuleType } from 'dependency-cruiser' with { 'resolution-mode': 'import' };
import { featureEntryInfraOnly } from './feature-entry-rule';

/** The order-intake entry point that exposes its module and the migrate role's channel converge (P3.S4). */
export const ORDER_INTAKE_ENTRY = '^plugins/order-intake/index[.]ts$';

/** The order-ops entry point that exposes its module, timeline writer and settings and action gates (P4.S4, D4422). */
export const ORDER_OPS_ENTRY = '^plugins/order-ops/index[.]ts$';
/** The team entry point that exposes its module and the business-scoped assignable members reader (P4.S4, D4422). */
export const TEAM_ENTRY = '^plugins/team/index[.]ts$';

/** The entry rules of the order plugins other plugins reach: intake (P3.S4), order-ops and team (P4.S4, D4422). */
export const ORDER_ENTRY_RULES: IForbiddenRuleType[] = [
  featureEntryInfraOnly(
    'order-intake-entry-infra-only',
    'order-intake',
    ORDER_INTAKE_ENTRY,
    "The order-intake entry exports Nest services and its module: outside order-intake only an adapter (infrastructure/), a plugin's root *.plugin.ts module file, a test kit or the server app may import it; application/, domain/ and api/ reach it through their own ports (P3.S4, D2104 pattern). Frontend apps never import it: the storefront calls its routes through the relay (ADR 0017).",
  ),
  featureEntryInfraOnly(
    'order-ops-entry-infra-only',
    'order-ops',
    ORDER_OPS_ENTRY,
    "The order-ops entry exports Nest services and its module: outside order-ops only an adapter (infrastructure/), a plugin's root *.plugin.ts module file, a test kit or the server app may import it; application/, domain/ and api/ reach it through their own ports (P4.S4, D4422, D2104 pattern). Frontend apps never import it (ADR 0017).",
  ),
  featureEntryInfraOnly(
    'team-entry-infra-only',
    'team',
    TEAM_ENTRY,
    "The team entry exports Nest services and its module: outside team only an adapter (infrastructure/), a plugin's root *.plugin.ts module file, a test kit or the server app may import it; application/, domain/ and api/ reach it through their own ports (P4.S4, D4422, D2104 pattern). Frontend apps never import it (ADR 0017).",
  ),
];
