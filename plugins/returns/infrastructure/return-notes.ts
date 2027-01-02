import type { OrderCommentsService } from '@cod/plugin-order-ops';
import type { ReturnNotes } from '../domain/ports/return-processing.port';

export const notesOf = (comments: OrderCommentsService): ReturnNotes => ({
  add: async (caller, codOrderId, body, at) => {
    await comments.add(caller, codOrderId, { body }, at);
  },
  addRequiredReason: (caller, codOrderId, reason, at) => comments.addRequiredReason(caller, codOrderId, reason, at),
});
