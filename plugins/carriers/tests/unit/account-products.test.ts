import { describe, expect, it } from 'vitest';
import { FAKE_FORM } from '../fixtures/fake-carrier';
import { accountsWorld, CONNECT, SCOPE } from './accounts-world';

/** The fake's form, its webhook secret marked as Yalidine's is. */
const FORM = FAKE_FORM.map((field) =>
  field.key === 'webhookSecret' ? { ...field, signsWebhooksOnly: true as const } : field,
);

/** The product ids of an account are worth something in one store of the carrier only. */
describe('an edit of an account that may hold products at its carrier', () => {
  const connected = async () => {
    const world = accountsWorld({ form: FORM });
    const id = await world.service.connect(SCOPE, CONNECT, 'en');
    return { world, id };
  };

  it.each([
    ['another token', { token: 'token-two' }],
    ['another setting of the form', { branch: 'store-two' }],
  ])('forgets them with %s', async (_name, fields) => {
    // Arrange
    const { world, id } = await connected();

    // Act
    await world.service.update(SCOPE, id, { fields });

    // Assert
    expect(world.forgotten).toEqual([id]);
  });

  it.each([
    ['a new name', { name: 'North' }],
    ['a webhook secret, which signs in nowhere', { fields: { webhookSecret: 'hook-one' } }],
    ['the same address, sent again', { fields: { ...CONNECT.fields, token: '' } }],
  ])('keeps them with %s', async (_name, edit) => {
    // Arrange
    const { world, id } = await connected();

    // Act
    await world.service.update(SCOPE, id, edit);

    // Assert
    expect(world.forgotten).toEqual([]);
  });
});
