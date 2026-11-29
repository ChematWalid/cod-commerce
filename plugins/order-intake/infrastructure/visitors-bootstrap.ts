import { PartitionRegistry } from '@cod/plugin-platform-partitions';
import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { visitorEventPartitionPolicy } from './visitor-event-schema';

/** Registers the retention of `visitor_event` in `onModuleInit`, before the partition registry closes (D106). */
@Injectable()
export class VisitorsBootstrap implements OnModuleInit {
  constructor(@Inject(PartitionRegistry) private readonly partitions: PartitionRegistry) {}

  onModuleInit(): void {
    this.partitions.register(visitorEventPartitionPolicy);
  }
}
