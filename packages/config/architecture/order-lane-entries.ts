import type { IForbiddenRuleType } from 'dependency-cruiser' with { 'resolution-mode': 'import' };
import { featureEntryInfraOnly } from './feature-entry-rule';

/** The order-intake entry point that exposes its module and the migrate role's channel converge (P3.S4). */
export const ORDER_INTAKE_ENTRY = '^plugins/order-intake/index[.]ts$';

/** The spam entry point that exposes its module and the buyer ban facade customers reads (D4704). */
export const SPAM_ENTRY = '^plugins/spam/index[.]ts$';

/** The order-ops entry point that exposes its module, its registrars and the cancel port customers uses (D4705). */
export const ORDER_OPS_ENTRY = '^plugins/order-ops/index[.]ts$';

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
];
