import { ServerFaultFilter } from '@cod/plugin-tenancy';
import { DomainError, SIMULATION_ERROR_CODES as C } from '@cod/shared';
import { type ArgumentsHost, Catch, HttpStatus } from '@nestjs/common';
import { type I18nError, parseContext } from '@vendure/core';
import type { z } from 'zod';
import { StudyInputError } from '../domain/errors';

const STATUS_OF_CODE: ReadonlyMap<string, HttpStatus> = new Map([
  [C.INVALID_INPUT, HttpStatus.BAD_REQUEST],
  [C.NOT_FOUND, HttpStatus.NOT_FOUND],
  [C.FULL, HttpStatus.CONFLICT],
  [C.KEY_REQUIRED, HttpStatus.BAD_REQUEST],
  [C.KEY_REUSED, HttpStatus.UNPROCESSABLE_ENTITY],
]);

const refusedFields = (issue: z.core.$ZodIssue): string[] => {
  const paths = issue.code === 'unrecognized_keys' ? issue.keys.map((key) => [...issue.path, key]) : [issue.path];
  return paths.map((path) => path.join('.'));
};

export function parsed<T extends z.ZodType>(schema: T, body: unknown): z.output<T> {
  const result = schema.safeParse(body);
  if (result.success) return result.data;
  throw new StudyInputError(result.error.issues.flatMap(refusedFields));
}

@Catch()
export class SimulatorRestErrorFilter extends ServerFaultFilter {
  override catch(error: Error, host: ArgumentsHost): I18nError | undefined {
    const status = error instanceof DomainError ? STATUS_OF_CODE.get(error.code) : undefined;
    if (!(error instanceof DomainError) || status === undefined) return super.catch(error, host);
    const detail = error instanceof StudyInputError ? { fields: error.fields } : {};
    parseContext(host)
      .res.status(status)
      .json({ statusCode: status, code: error.code, ...detail });
    return undefined;
  }
}
