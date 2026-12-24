import { z } from 'zod';

const HTTP_SUCCESS_FROM = 200;
const HTTP_SUCCESS_TO = 299;
const HTTP_BAD_REQUEST = 400;
const HTTP_NOT_FOUND = 404;
const HTTP_CONFLICT = 409;
const HTTP_UNPROCESSABLE = 422;
/** The statuses that can say no: a bad request, something not found, a conflict, a rule not met. */
const REFUSALS = [HTTP_BAD_REQUEST, HTTP_NOT_FOUND, HTTP_CONFLICT, HTTP_UNPROCESSABLE];

const problem = z.object({ title: z.string().min(1), status: z.number().int() });

/** The carrier's code for a parcel it does not have. */
export const PARCEL_NOT_FOUND = 'Parcels.NotFound';

/** Whether the carrier did what was asked. */
export const isSuccess = (status: number): boolean => status >= HTTP_SUCCESS_FROM && status <= HTTP_SUCCESS_TO;

/** The code of the carrier's own "no" (problem details of that status), or null for anything something else answered. */
export function problemTitleOf(status: number, json: unknown): string | null {
  const { data } = problem.safeParse(json);
  return REFUSALS.includes(status) && data?.status === status ? data.title : null;
}
