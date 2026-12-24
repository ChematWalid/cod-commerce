import { idSchema, RETURN_ERROR_CODES } from '@cod/shared';
import { ReturnRefusalError } from '../domain/errors';

/** An id that names nothing reads as not found, like another business's. @throws {ReturnRefusalError} */
export const idOf = (id: string): string => {
  if (!idSchema.safeParse(id).success) throw new ReturnRefusalError(RETURN_ERROR_CODES.NOT_FOUND);
  return id;
};
