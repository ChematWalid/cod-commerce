import { PLATFORM_CLOCK, type PlatformClock } from '@cod/plugin-platform-jobs';
import { CarrierNoAnswerError } from '@cod/shared';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { ParcelTakeoverService } from '../../application/parcel-takeover.service';
import { LOOKUPS_UNANSWERED_MAX, LOOKUPS_UNANSWERED_WINDOW_MS } from '../../domain/constants';
import { DispatchScan } from '../../infrastructure/dispatch.scan';
import { UnconfirmedParcelRepository } from '../../infrastructure/unconfirmed-parcel.repository';
import { TEST_TIMEOUT_MS } from './carriers-kit';
import { dispatchKit, dispatchSuite, fakes } from './dispatch-kit';
import { takeoverKit } from './parcel-takeover-kit';
import { takeEveryCall } from './unlimited-rate';

const suite = dispatchSuite(864);
const kit = dispatchKit(suite);
const { planted } = takeoverKit(suite, kit);

const WINDOW_MS = LOOKUPS_UNANSWERED_WINDOW_MS + 1_000;
const clock = () => suite.app.get<PlatformClock>(PLATFORM_CLOCK);
const service = () => suite.app.get(ParcelTakeoverService);
const scopeOfA = () => kit.api().scopeOf(suite.fixtures.a);
const reported = (...trackingNumbers: string[]) => ({ trackingNumbers, reportedAt: new Date() });

afterEach(async () => {
  vi.spyOn(clock(), 'now').mockRestore();
  fakes.finds.onFind = () => Promise.resolve();
  await kit.api().sql(`UPDATE parcel SET "stateAt" = now() - interval '31 days' WHERE state = 'failed'`);
});

describe('a parcel the carrier said it does not have (issue 699)', { timeout: TEST_TIMEOUT_MS }, () => {
  it('is left alone for six hours, however often an unknown number is reported', async () => {
    const accountId = await kit.account('finds');
    const { parcelId } = await planted(accountId);
    const answeredAgo = (interval: string) =>
      kit.api().sql(
        `UPDATE parcel SET "lookupAt" = now() - $2::interval, "nextAttemptAt" = now() - $2::interval,
           "callStartedAt" = now() - $2::interval - interval '20 minutes' WHERE id = $1`,
        [parcelId, interval],
      );
    const callsOfAReport = async () => {
      const before = fakes.finds.finds;
      const heard = await service().byNumbers(await scopeOfA(), accountId, reported('T-unknown'));
      return [heard, fakes.finds.finds - before];
    };

    await answeredAgo('2 minutes');
    expect(await callsOfAReport()).toEqual(['done', 0]);

    await answeredAgo('6 hours');
    expect(await callsOfAReport()).toEqual(['done', 1]);
  });
});

describe('a carrier that answers no lookup of one account (issue 698)', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeAll(() => {
    takeEveryCall(suite.app);
  });

  const plantedMany = async (accountId: string, count: number) => {
    const parcels = [];
    for (let made = 0; made < count; made += 1) parcels.push(await planted(accountId));
    return parcels;
  };

  const silentAbout = (parcels: readonly { readonly reference: string }[]) => {
    const silent = new Set(parcels.map(({ reference }) => reference));
    const asked: string[] = [];
    fakes.finds.onFind = (reference) => {
      if (!silent.has(reference)) return Promise.resolve();
      asked.push(reference);
      return Promise.reject(new CarrierNoAnswerError());
    };
    return asked;
  };

  const windowsPass = async (accountId: string, passed: number) => {
    vi.spyOn(clock(), 'now').mockImplementation(() => Date.now() + passed * WINDOW_MS);
    await kit
      .api()
      .sql(
        `UPDATE parcel SET "lookupAt" = "lookupAt" - $2::int * interval '1 millisecond' WHERE "carrierAccountId" = $1`,
        [accountId, WINDOW_MS],
      );
  };

  it('is asked up to the limit in a window, about every parcel in turn, and still takes new parcels', async () => {
    const silentAccount = await kit.account('finds');
    const silent = await plantedMany(silentAccount, 8);
    const asked = silentAbout(silent);

    await service().runDue();
    await service().runDue();
    expect(asked).toHaveLength(LOOKUPS_UNANSWERED_MAX);

    const order = await kit.confirmed();
    const parcelId = await kit.parcel(order, silentAccount);
    await kit.run(parcelId);
    expect(await kit.rowOf(parcelId)).toMatchObject({ state: 'dispatched' });

    for (let window = 1; window < silent.length / LOOKUPS_UNANSWERED_MAX; window += 1) {
      await windowsPass(silentAccount, window);
      await service().runDue();
    }
    expect([...asked].sort()).toEqual(silent.map(({ reference }) => reference).sort());
  });

  it('does not take the places of another account in a run', async () => {
    const [silentAccount, otherAccount] = [await kit.account('finds'), await kit.account('finds')];
    await plantedMany(silentAccount, 3);
    const other = await planted(otherAccount);

    const due = await suite.app.get(DispatchScan).unconfirmedDue({
      askedBefore: new Date(),
      since: new Date(Date.now() - 60 * 60_000),
      noneAnsweredBefore: new Date(),
      settledAfterMs: 0,
      limit: 2,
    });

    expect(due.map(({ id }) => id)).toContain(other.parcelId);
  });

  it('is asked no more often when several reports are heard at once', async () => {
    const accountId = await kit.account('finds');
    const asked = silentAbout(await plantedMany(accountId, 4));
    const scope = await scopeOfA();

    const heard = await Promise.all(
      ['T-1', 'T-2', 'T-3', 'T-4'].map((number) =>
        service().byNumbers(scope, accountId, reported(`unknown-${number}`)),
      ),
    );

    expect(heard).toEqual(Array(4).fill('unanswered'));
    expect(asked).toHaveLength(LOOKUPS_UNANSWERED_MAX);
    expect(new Set(asked).size).toBe(LOOKUPS_UNANSWERED_MAX);
  });

  it('uses up no turn of another business (two-business isolation)', async () => {
    const accountId = await kit.account('finds');
    silentAbout([await planted(accountId)]);
    await service().runDue();
    const unansweredFor = async (business: typeof suite.fixtures.a) =>
      suite.app
        .get(UnconfirmedParcelRepository)
        .lookupsUnansweredSince(await kit.api().scopeOf(business), accountId, new Date(Date.now() - 60_000));

    expect(await unansweredFor(suite.fixtures.a)).toBe(1);
    expect(await unansweredFor(suite.fixtures.b)).toBe(0);
  });
});
