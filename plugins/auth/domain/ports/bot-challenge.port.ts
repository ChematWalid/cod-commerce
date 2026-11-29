import type { ChallengeExpectation, ChallengeOutcome } from '@cod/shared';

/** `unavailable`: the provider could not answer, which lets the sign-up through (D35). */
export type BotChallengeOutcome = ChallengeOutcome;

/** Tells a person from a bot at sign-up (D35). */
export interface BotChallengePort {
  /**
   * Never throws: a provider that cannot be reached answers `unavailable`.
   *
   * @param expected the host, action and (optionally) cdata a passing answer must echo back (#150)
   */
  verify(token: string | undefined, expected: ChallengeExpectation): Promise<BotChallengeOutcome>;
}
