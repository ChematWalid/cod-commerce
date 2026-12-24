import { CUSTOMERS_ERROR_CODES } from '@cod/shared';
import {
  type ArgumentsHost,
  BadRequestException,
  Catch,
  type ExceptionFilter,
  ForbiddenException,
  HttpException,
  InternalServerErrorException,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Logger } from '@vendure/core';
import type { z } from 'zod';
import {
  BlockCancelRefusedError,
  CustomerNotFoundError,
  CustomerPhoneSearchForbiddenError,
  CustomerPhoneSearchInQueryError,
  CustomersForbiddenError,
  CustomerStandingForbiddenError,
} from '../domain/errors';

/**
 * The one error mapping of the customers REST API (§3a.8, copy of spam's): input that fails its schema is 400 with
 * the field paths (never the values), a phone search in a URL is 400 too, a store or business the caller holds no grant on and a masked viewer's phone
 * search are 403, an unknown customer or one outside the caller's stores 404, a block whose cancel reason or note the
 * order policy refuses 422 with that code. Anything else is a fault: logged here by
 * type and stack frames, answered as a bare 500 that never quotes a database message.
 */
export function parsed<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const fields = result.error.issues.map((issue) => issue.path.join('.'));
  throw new BadRequestException({ code: CUSTOMERS_ERROR_CODES.INVALID_INPUT, fields });
}

const LOG_CONTEXT = 'CustomersApi';
const INTERNAL_CODE = 'customers.internal';
/** A stack line naming a call site; the lines before them repeat the message, which may quote the caller's data. */
const STACK_FRAME = /^\s+at /u;

function faultOf(error: unknown): InternalServerErrorException {
  const fault = error instanceof Error ? error : new Error(`Non-error thrown: ${typeof error}`);
  const frames = (fault.stack ?? '')
    .split('\n')
    .filter((line) => STACK_FRAME.test(line))
    .join('\n');
  Logger.error(`Customers API fault: ${fault.name}`, LOG_CONTEXT, frames);
  return new InternalServerErrorException({ code: INTERNAL_CODE });
}

/** The HTTP answer of a customers refusal, or null for an error that is not one. */
function refusalOf(error: unknown): HttpException | null {
  if (
    error instanceof CustomersForbiddenError ||
    error instanceof CustomerPhoneSearchForbiddenError ||
    error instanceof CustomerStandingForbiddenError
  ) {
    return new ForbiddenException({ code: error.code });
  }
  if (error instanceof CustomerNotFoundError) return new NotFoundException({ code: error.code });
  if (error instanceof CustomerPhoneSearchInQueryError) return new BadRequestException({ code: error.code });
  if (error instanceof BlockCancelRefusedError) return new UnprocessableEntityException({ code: error.code });
  return error instanceof HttpException ? error : null;
}

/** Runs a handler body, turning the customers refusals into their 4xx answer and anything else into a logged 500. */
export async function customersCall<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error: unknown) {
    throw refusalOf(error) ?? faultOf(error);
  }
}

/** The part of the HTTP response the filter writes. */
interface FilterResponse {
  status(code: number): { json(body: unknown): void };
}

/**
 * Writes a customers answer's own body (`{code, ...}`): Vendure's global filter would replace it with its generic
 * `{statusCode, message}`, losing the stable code the clients branch on.
 */
@Catch(HttpException)
export class CustomersRestFilter implements ExceptionFilter<HttpException> {
  catch(error: HttpException, host: ArgumentsHost): void {
    host.switchToHttp().getResponse<FilterResponse>().status(error.getStatus()).json(error.getResponse());
  }
}
