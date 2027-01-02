import { z } from 'zod';
import { idSchema } from '../ids/id-schema';

/** One `salary.paid` event per payment, in whole DZD; the business is the event's own. */
export const salaryPaidPayloadSchema = z.object({
  memberId: idSchema,
  administratorId: z.int32().min(1),
  amount: z.int().min(0),
  paymentId: idSchema,
  paidAt: z.iso.datetime({ offset: true }),
});

export type SalaryPaidPayload = z.output<typeof salaryPaidPayloadSchema>;
