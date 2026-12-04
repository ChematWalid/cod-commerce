import { PartitionRegistry } from '@cod/plugin-platform-partitions';
import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { orderEventPartitionPolicy } from './order-event-schema';

/** Registers the retention of `order_event` in `onModuleInit`, before the partition registry closes (D106). */
@Injectable()
export class OrderEventsBootstrap implements OnModuleInit {
  constructor(@Inject(PartitionRegistry) private readonly partitions: PartitionRegistry) {}

  onModuleInit(): void {
    this.partitions.register(orderEventPartitionPolicy);
  }
}
