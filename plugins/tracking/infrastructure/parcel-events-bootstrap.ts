import { PartitionRegistry } from '@cod/plugin-platform-partitions';
import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { parcelEventPartitionPolicy } from './parcel-event-schema';

/** Registers the retention of `parcel_event` in `onModuleInit`, before the partition registry closes (D106). */
@Injectable()
export class ParcelEventsBootstrap implements OnModuleInit {
  constructor(@Inject(PartitionRegistry) private readonly partitions: PartitionRegistry) {}

  onModuleInit(): void {
    this.partitions.register(parcelEventPartitionPolicy);
  }
}
