import { ClientIpResolver, RateLimitedError } from '@cod/plugin-rate-limit';
import { describe, expect, it } from 'vitest';
import { AccountTokenService } from '../../application/account-token.service';
import { PasswordResetService, type PasswordResetPorts } from '../../application/password-reset.service';
import { InvalidTokenError } from '../../domain/errors';
import type { OperationContext } from '../../domain/ports/operation-context';
import { AccountThrottle } from '../../infrastructure/account-throttle';
import { FakeSecretHasher } from '../fakes/fake-secret-hasher';
import { InMemoryAccountTokenRepository } from '../fakes/in-memory-account-token.repository';
import { InMemoryRateLimiter } from '../fakes/in-memory-rate-limiter';
import { ManualClock } from '../fakes/manual-clock';

const EMAIL = 'owner@example.test';
const NEW_PASSWORD = 'synthetic-replacement-password';
const REQUESTS_ONE_ADDRESS_MAY_SEND = 60;
const ACCOUNT = {
  userId: 7,
  administratorId: 3,
  firstName: 'Sara',
  email: EMAIL,
  locale: 'ar',
  emailVerifiedAt: new Date(),
};

const from = (ip: string): OperationContext => ({ req: { ip, headers: {} } }) as unknown as OperationContext;
const STRANGER = from('203.0.113.7');
const OWNER = from('198.51.100.9');

interface Harness {
  readonly service: PasswordResetService;
  readonly queued: string[];
  readonly mailedTokens: string[];
}

function harness(): Harness {
  const hasher = new FakeSecretHasher();
  const queued: string[] = [];
  const mailedTokens: string[] = [];
  let id = 0;
  const ids = { next: () => String((id += 1)) };
  const ports = {
    identity: {
      findByEmail: () => Promise.resolve(ACCOUNT),
      findByUserId: () => Promise.resolve(ACCOUNT),
      inTransaction: <T>(ctx: OperationContext, work: (transactional: OperationContext) => Promise<T>) => work(ctx),
    },
    passwords: { set: () => Promise.resolve() },
    sessions: { open: () => Promise.resolve({ token: 'session', id: '1', identifier: EMAIL, channels: [] }) },
    terminator: { endOthers: () => Promise.resolve([]), flushCache: () => Promise.resolve() },
    throttle: new AccountThrottle(new InMemoryRateLimiter(), new ClientIpResolver(''), hasher),
    tokens: new AccountTokenService(new InMemoryAccountTokenRepository(), hasher, ids, new ManualClock()),
    queue: {
      enqueueResetRequest: (_ctx: OperationContext, sealed: string) => {
        queued.push(sealed);
        return Promise.resolve();
      },
    },
    emails: {
      enqueue: (_ctx: OperationContext, { vars }: { vars: { link?: string } }) => {
        if (vars.link !== undefined) mailedTokens.push(new URL(vars.link).searchParams.get('token') ?? '');
        return Promise.resolve();
      },
    },
    sealer: { seal: (value: unknown) => JSON.stringify(value), open: (value: string) => JSON.parse(value) as unknown },
    clock: new ManualClock(),
    dashboardUrl: 'https://dashboard.example.test',
  } as unknown as PasswordResetPorts;
  return { service: new PasswordResetService(ports), queued, mailedTokens };
}

async function flood(
  service: PasswordResetService,
  spell: (attempt: number) => string = () => EMAIL,
): Promise<unknown[]> {
  const requests = Array.from({ length: REQUESTS_ONE_ADDRESS_MAY_SEND }, (_, attempt) =>
    service.request(STRANGER, spell(attempt)),
  );
  return (await Promise.allSettled(requests)).filter(({ status }) => status === 'rejected');
}

async function mailTwoLinks({ service, queued, mailedTokens }: Harness): Promise<readonly [string, string]> {
  await service.request(OWNER, EMAIL);
  await service.request(STRANGER, EMAIL);
  for (const sealed of queued) await service.fulfil(OWNER, sealed);
  const [first = '', second = ''] = mailedTokens;
  return [first, second];
}

describe('a stranger who asks for resets of an account that is not theirs', () => {
  it('cannot use up the requests of the owner, who asks from another address', async () => {
    const { service, queued } = harness();
    await flood(service);
    const before = queued.length;

    await service.request(OWNER, EMAIL);

    expect(queued).toHaveLength(before + 1);
  });

  it('is refused long before the limit of the address, however the email is written', async () => {
    const { service, queued } = harness();

    const refused = await flood(service, (attempt) => (attempt % 2 === 0 ? EMAIL : ` ${EMAIL.toUpperCase()} `));

    expect(queued.length).toBeLessThan(10);
    expect(refused).toHaveLength(REQUESTS_ONE_ADDRESS_MAY_SEND - queued.length);
  });

  it('still meets the limit of the account when many addresses take part', async () => {
    const { service } = harness();
    const addresses = Array.from({ length: 11 }, (_, host) => from(`203.0.113.${String(host + 1)}`));

    const answers = await Promise.allSettled(addresses.map((address) => service.request(address, EMAIL)));

    const refused = answers.filter((answer) => answer.status === 'rejected');
    expect(refused).toHaveLength(1);
    expect(refused[0]?.reason).toBeInstanceOf(RateLimitedError);
  });

  it('does not kill the link the owner already has', async () => {
    const world = harness();
    const [ownersLink] = await mailTwoLinks(world);

    await expect(world.service.reset(OWNER, ownersLink, NEW_PASSWORD)).resolves.toMatchObject({ token: 'session' });
  });
});

describe('two open reset links', () => {
  it('both end when one of them is used', async () => {
    const world = harness();
    const [first, second] = await mailTwoLinks(world);
    await world.service.reset(OWNER, second, NEW_PASSWORD);

    await expect(world.service.reset(STRANGER, first, NEW_PASSWORD)).rejects.toBeInstanceOf(InvalidTokenError);
    await expect(world.service.reset(STRANGER, second, NEW_PASSWORD)).rejects.toBeInstanceOf(InvalidTokenError);
  });
});
