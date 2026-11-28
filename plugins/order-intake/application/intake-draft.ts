import { type PublicOrderDraft, publicOrderDraftSchema } from '@cod/shared';
import { IntakeDraftInvalidError } from '../domain/errors';

/**
 * `raw` parsed by the shared draft contract (D3402): unknown keys, a body `storeId`, `businessId` or `channel` among
 * them, are stripped and never read (D3401); the phone comes out in E.164.
 *
 * @throws {@link IntakeDraftInvalidError} for any refusal, carrying no detail of the body.
 */
export function parseIntakeDraft(raw: unknown): PublicOrderDraft {
  const parsed = publicOrderDraftSchema.safeParse(raw);
  if (!parsed.success) throw new IntakeDraftInvalidError();
  return parsed.data;
}
