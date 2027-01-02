import { catchUpTask } from '@cod/plugin-platform-jobs';
import { OutboxSweeper } from '../application/outbox-sweeper';
import { RemovedConsumers } from '../application/removed-consumers';
import { OUTBOX_SWEEPER_TASK_ID } from '../domain/constants';

export const outboxSweeperTask = catchUpTask({
  id: OUTBOX_SWEEPER_TASK_ID,
  schedule: '* * * * *',
  description: 'Queues the relay of outbox events still pending after a minute',
  async run(injector, now) {
    const { enqueued } = await injector.get(OutboxSweeper).sweep(now);
    const { ended } = await injector.get(RemovedConsumers).end(now);
    return { enqueued, ended };
  },
});
