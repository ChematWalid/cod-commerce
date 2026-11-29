import { TURNSTILE_ACTIONS } from '@cod/shared';
import { ConfigService } from '@vendure/core';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { TEST_PLATFORM_DOMAIN } from './auth-test-environment';
import { BOT_CHALLENGE } from '../../application/tokens';
import type { BotChallengePort } from '../../domain/ports/bot-challenge.port';
import { AUTH_TOKEN_HEADER } from './login-test-client';
import { codeOf, createRegisterTestKit, inputFor, type RegisterTestKit, uniqueIp } from './register-test-kit';
import { type SiteverifyStub, startSiteverifyStub } from './siteverify-stub';

const REGISTER_IP_LIMIT = 20;
const CHALLENGE_SERVER_PORT = 3051;
const CHALLENGE_HOST = 'challenge.example.test';
const PUBLIC_CONFIG = 'query { authPublicConfig { oauthEnabled oauthProviders challengeUrl platformDomain } }';

const { server, client, register, counts, administratorsNamed, start } = createRegisterTestKit();

beforeAll(start);

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await server.destroy();
});

describe('server-side validation', () => {
  it.each([
    ['a weak password', { password: 'short' }, 'auth.password-policy'],
    ['a reserved subdomain', { subdomain: 'www' }, 'tenancy.subdomain-invalid'],
    ['a language the platform lacks', { storeLanguage: 'de' }, 'auth.registration-invalid'],
    ['a malformed email', { email: 'not-an-email' }, 'auth.registration-invalid'],
  ])('refuses %s and creates nothing', async (_name, overrides, code) => {
    // Arrange
    const before = await counts();

    // Act
    const answer = await register(inputFor(overrides));

    // Assert
    expect(codeOf(answer)).toBe(code);
    expect(await counts()).toEqual(before);
  });
});

describe('bot challenge', () => {
  const challenge = (): BotChallengePort => server.app.get<BotChallengePort>(BOT_CHALLENGE);

  it('refuses a failed challenge before writing anything', async () => {
    // Arrange
    vi.spyOn(challenge(), 'verify').mockResolvedValueOnce('failed');
    const before = await counts();

    // Act
    const answer = await register(inputFor({ challengeToken: 'synthetic-challenge' }));

    // Assert
    expect(codeOf(answer)).toBe('auth.challenge-failed');
    expect(await counts()).toEqual(before);
  });

  it('proceeds when the challenge provider is unreachable', async () => {
    // Arrange
    vi.spyOn(challenge(), 'verify').mockResolvedValueOnce('unavailable');

    // Act
    const answer = await register(inputFor({ challengeToken: 'synthetic-challenge' }));

    // Assert
    expect(answer.errors).toEqual([]);
  });

  it('ignores the token when the challenge is off', async () => {
    // Act
    const answer = await register(inputFor({ challengeToken: 'not-a-real-challenge' }));

    // Assert
    expect(answer.errors).toEqual([]);
  });
});

describe('registration limits', () => {
  it('limits one address to twenty registrations an hour', async () => {
    // Arrange: refused by validation, so the burst writes nothing and still spends the limit.
    const ip = uniqueIp();
    const burst = Array.from({ length: REGISTER_IP_LIMIT + 5 }, () => register(inputFor({ password: 'short' }), ip));

    // Act
    const answers = await Promise.all(burst);

    // Assert
    const limited = answers.filter((answer) => codeOf(answer) === 'RATE_LIMITED');
    expect(limited.length).toBeGreaterThan(0);
    expect(limited[0]?.headers.get('retry-after')).toBeTruthy();
  });
});

describe('REST and public config', () => {
  it('registers through POST /auth/register', async () => {
    // Arrange
    const input = inputFor();

    // Act
    const response = await client.rest('/auth/register', input, { ip: uniqueIp() });

    // Assert
    expect(response.status).toBe(201);
    const body = (await response.json()) as Record<string, unknown>;
    expect(body).toMatchObject({ verificationEmailSent: true });
    expect(response.headers.get(AUTH_TOKEN_HEADER)).toBeNull();
    expect(await administratorsNamed(input['email'] as string)).toHaveLength(1);
  });

  it('answers 429 with Retry-After once an address is over the limit', async () => {
    // Arrange: refused by validation, so the burst writes nothing and still spends the limit.
    const ip = uniqueIp();
    const burst = Array.from({ length: REGISTER_IP_LIMIT + 5 }, () =>
      client.rest('/auth/register', inputFor({ password: 'short' }), { ip }),
    );

    // Act
    const responses = await Promise.all(burst);

    // Assert
    const limited = responses.filter((response) => response.status === 429);
    expect(limited.length).toBeGreaterThan(0);
    expect(Number(limited[0]?.headers.get('retry-after'))).toBeGreaterThan(0);
  });

  it('answers 409 with the code for a taken email', async () => {
    // Arrange
    const first = inputFor();
    await client.rest('/auth/register', first, { ip: uniqueIp() });

    // Act
    const response = await client.rest('/auth/register', inputFor({ email: first['email'] }), { ip: uniqueIp() });

    // Assert
    expect(response.status).toBe(409);
    expect(await response.json()).toMatchObject({ code: 'auth.email-taken' });
  });

  it('answers 400 for a body that is not a registration', async () => {
    // Act
    const response = await client.rest('/auth/register', { email: 42 }, { ip: uniqueIp() });

    // Assert
    expect(response.status).toBe(400);
    const text = await response.text();
    expect(text).toContain('auth.registration-invalid');
  });

  it('never echoes the password in a refusal', async () => {
    // Arrange
    const password = 'x'.repeat(100);

    // Act
    const response = await client.rest('/auth/register', inputFor({ password }), { ip: uniqueIp() });

    // Assert
    expect(response.status).toBe(400);
    expect(await response.text()).not.toContain(password);
  });

  it('serves the public config on both surfaces with OAuth and the challenge off', async () => {
    // Act
    const rest = await fetch(client.url('/auth/config'));
    const graphql = await client.graphql(PUBLIC_CONFIG);

    // Assert
    const expected = {
      oauthEnabled: false,
      oauthProviders: [],
      challengeUrl: null,
      platformDomain: TEST_PLATFORM_DOMAIN,
    };
    expect(await rest.json()).toEqual(expected);
    expect(graphql.data?.['authPublicConfig']).toEqual(expected);
  });
});

// Last in the file: the second server re-initialises the auth plugin's options, which the first one has already read.
describe('Turnstile answer check (#150)', () => {
  let stub: SiteverifyStub;
  let guarded: RegisterTestKit;

  beforeAll(async () => {
    stub = await startSiteverifyStub();
    guarded = createRegisterTestKit({
      challenge: {
        secretKey: 'synthetic-turnstile-secret',
        challengeUrl: `https://${CHALLENGE_HOST}/challenge`,
        siteverifyUrl: stub.url(),
      },
      port: CHALLENGE_SERVER_PORT,
      attachToDatabase: String(server.app.get(ConfigService).dbConnectionOptions.database),
    });
    await guarded.start();
  }, 120_000);

  afterAll(async () => {
    await guarded.server.destroy();
    await stub.close();
  });

  it('refuses with 403 a success reported for another hostname, and creates nothing', async () => {
    // Arrange
    stub.answerWith({ success: true, hostname: 'other.example', action: TURNSTILE_ACTIONS.signup });
    const before = await guarded.counts();

    // Act
    const response = await guarded.client.rest('/auth/register', inputFor({ challengeToken: 'synthetic-foreign' }), {
      ip: uniqueIp(),
    });

    // Assert
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ code: 'auth.challenge-failed' });
    expect(stub.tokens).toContain('synthetic-foreign');
    expect(await guarded.counts()).toEqual(before);
  });

  it('refuses a token earned on the order form', async () => {
    // Arrange
    stub.answerWith({ success: true, hostname: CHALLENGE_HOST, action: TURNSTILE_ACTIONS.codSubmit });

    // Act
    const answer = await guarded.register(inputFor({ challengeToken: 'synthetic-cod-token' }));

    // Assert
    expect(codeOf(answer)).toBe('auth.challenge-failed');
  });

  it('lets through a success for the challenge host and the sign-up action', async () => {
    // Arrange
    stub.answerWith({ success: true, hostname: CHALLENGE_HOST, action: TURNSTILE_ACTIONS.signup });
    const input = inputFor({ challengeToken: 'synthetic-signup-token' });

    // Act
    const response = await guarded.client.rest('/auth/register', input, { ip: uniqueIp() });

    // Assert
    expect(response.status).toBe(201);
    expect(await guarded.administratorsNamed(input['email'] as string)).toHaveLength(1);
  });
});
