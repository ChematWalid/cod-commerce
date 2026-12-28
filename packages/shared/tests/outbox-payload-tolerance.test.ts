import { describe, expect, it } from 'vitest';
import * as shared from '../src';

const payloadSchemas = Object.entries(shared).flatMap(([name, value]) =>
  name.endsWith('PayloadSchema') && name !== 'assignmentEventPayloadSchema'
    ? [[name, value as unknown as { safeParse(value: unknown): { error?: { issues: { code: string }[] } } }] as const]
    : [],
);

describe('the payload of an event', () => {
  it('has schemas to check', () => {
    expect(payloadSchemas.length).toBeGreaterThan(10);
  });

  it.each(payloadSchemas)('may carry a field this version does not know: %s', (_name, schema) => {
    const codes = schema.safeParse({ fieldOfALaterVersion: 1 }).error?.issues.map(({ code }) => code) ?? [];

    expect(codes).not.toContain('unrecognized_keys');
  });
});
