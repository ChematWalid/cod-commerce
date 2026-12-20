import { placingKit } from '../../../order-intake/tests/integration/placing-kit';

/** Forbidden: only order-ops' tests may use order intake's integration kits (D4116). */
export const intakeKitInBadTests = placingKit;
