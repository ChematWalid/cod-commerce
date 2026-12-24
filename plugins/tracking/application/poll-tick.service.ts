import type { PollableAccounts, PollQueue } from '../domain/ports/poll.port';

/** Accounts read at once. */
const PAGE = 200;

/** Starts a poll of every account whose carrier is polled: one job each, so one account's fault stays
 * its own. */
export class PollTickService {
  constructor(private readonly ports: { readonly accounts: PollableAccounts; readonly queue: PollQueue }) {}

  /** Safe to run twice for one `now`, and a run missed costs one interval. */
  async run(now: Date): Promise<{ accounts: number }> {
    let accounts = 0;
    let after: string | undefined = '0';
    while (after !== undefined) {
      const page = await this.ports.accounts.pollable(after, PAGE);
      for (const account of page) await this.ports.queue.add(account, now);
      accounts += page.length;
      after = page.length < PAGE ? undefined : page.at(-1)?.accountId;
    }
    return { accounts };
  }
}
