import { describe, expect, it } from 'vitest';
import { ParcelTakeoverService } from '../../application/parcel-takeover.service';
import { TEST_TIMEOUT_MS } from './carriers-kit';
import { dispatchKit, dispatchSuite, fakes } from './dispatch-kit';
import { takeoverKit } from './parcel-takeover-kit';

const suite = dispatchSuite(864);
const kit = dispatchKit(suite);
const { planted } = takeoverKit(suite, kit);

const service = () => suite.app.get(ParcelTakeoverService);
const scopeOfA = () => kit.api().scopeOf(suite.fixtures.a);
const reported = (...trackingNumbers: string[]) => ({ trackingNumbers, reportedAt: new Date() });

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
