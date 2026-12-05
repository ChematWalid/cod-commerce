import { SPAM_RULE_ISSUES, SPAM_RULE_LIMITS } from '@cod/shared';
import type { HttpException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { parsedDraft, spamCall } from '../../api/spam-rest';
import {
  SpamRuleListsTooLargeError,
  SpamRuleNotFoundError,
  SpamRuleOrderError,
  SpamRulesFullError,
} from '../../domain/errors';

const answerOf = (attempt: () => unknown): [number, unknown] => {
  try {
    attempt();
  } catch (error: unknown) {
    return [(error as HttpException).getStatus(), (error as HttpException).getResponse()];
  }
  return [0, undefined];
};

const failureOf = (work: () => Promise<unknown>): Promise<[number, unknown]> =>
  spamCall(work).then(
    () => [0, undefined],
    (error: unknown) => [(error as HttpException).getStatus(), (error as HttpException).getResponse()],
  );

describe('spam REST answers of the rule API', () => {
  it('refuses a rule draft with each field path and its stable code, never the value', () => {
    // Arrange
    const draft = {
      name: '',
      enabled: true,
      action: 'spam',
      conditions: [{ field: 'phone', op: 'starts_with', value: ['05'] }],
    };

    // Act
    const [status, body] = answerOf(() => parsedDraft(draft));

    // Assert
    expect(status).toBe(400);
    expect(body).toMatchObject({
      code: 'spam.invalid-input',
      fields: ['name', 'conditions.0.value'],
      issues: [
        { path: 'name', code: SPAM_RULE_ISSUES.NAME_REQUIRED },
        { path: 'conditions.0.value', code: expect.any(String) as unknown },
      ],
    });
    expect(JSON.stringify(body)).not.toContain('"05"');
  });

  it('names zod refusals by their zod code', () => {
    // Act
    const [status, body] = answerOf(() => parsedDraft({ name: 'x', enabled: 'yes', action: 'spam', conditions: [] }));

    // Assert
    expect(status).toBe(400);
    expect((body as { issues: unknown[] }).issues).toContainEqual({ path: 'enabled', code: 'zod.invalid_type' });
  });

  it('answers a full rule list 409, an unknown rule 404 and a bad order 400 on ids', async () => {
    // Act
    const answers = await Promise.all(
      [new SpamRulesFullError(), new SpamRuleNotFoundError(), new SpamRuleOrderError()].map((error) =>
        failureOf(() => Promise.reject(error)),
      ),
    );

    // Assert
    expect(answers).toEqual([
      [409, { code: 'spam.rules-full' }],
      [404, { code: 'spam.rule-not-found' }],
      [400, { code: 'spam.invalid-input', fields: ['ids'] }],
    ]);
  });

  it("answers rules past the store's list-character cap 400 with the issue the builder translates (D4615)", async () => {
    // Act
    const answer = await failureOf(() => Promise.reject(new SpamRuleListsTooLargeError()));

    // Assert
    expect(answer).toEqual([
      400,
      {
        code: 'spam.invalid-input',
        fields: ['conditions'],
        issues: [
          {
            path: 'conditions',
            code: SPAM_RULE_ISSUES.LISTS_TOO_LARGE,
            params: { max: SPAM_RULE_LIMITS.maxListCharsBusiness },
          },
        ],
      },
    ]);
  });
});
