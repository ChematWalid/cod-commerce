import {
  INTAKE_HOLD_REASONS,
  INTAKE_SIGNAL_FLAGS,
  toBusinessId,
  toStoreId,
  TURNSTILE_TOKEN_MAX,
  USER_AGENT_MAX_LENGTH,
  WIDEST_ORDER_BYTES,
} from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { spoolEntryOf, spoolFieldsOf } from '../../domain/spool';
import { INTAKE_SPOOL_BYTE_BUDGET, INTAKE_SPOOL_MAX } from '../../domain/spool-constants';
import { aDraft } from '../support/intake-fixtures';

const bytes = (text: string): number => new TextEncoder().encode(text).length;

describe('the memory of a full intake spool', () => {
  it('stays within its Valkey budget when every entry is the widest order', () => {
    expect(INTAKE_SPOOL_MAX * WIDEST_ORDER_BYTES).toBeLessThanOrEqual(INTAKE_SPOOL_BYTE_BUDGET);
  });

  it('holds an order in no more bytes than its request had, whatever the screening found', () => {
    // Arrange
    const draft = aDraft({
      turnstileToken: 't'.repeat(TURNSTILE_TOKEN_MAX),
      userAgent: 'u'.repeat(USER_AGENT_MAX_LENGTH),
    });

    // Act
    const entry = spoolEntryOf({
      scope: { businessId: toBusinessId('9223372036854775807'), storeId: toStoreId('9223372036854775807') },
      draft,
      signals: { client: { ip: null, signer: 'k1' }, receivedAt: new Date('2026-12-28T10:00:00.000Z') },
      screening: { holdReasons: [...INTAKE_HOLD_REASONS], signals: [...INTAKE_SIGNAL_FLAGS] },
    });

    // Assert
    expect(bytes(spoolFieldsOf(entry).join(''))).toBeLessThanOrEqual(bytes(JSON.stringify(draft)));
  });
});
