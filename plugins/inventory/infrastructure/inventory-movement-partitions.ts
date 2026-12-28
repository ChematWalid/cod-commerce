import { PartitionRegistry } from '@cod/plugin-platform-partitions';
import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { inventoryMovementPartitionPolicy } from './inventory-movement-schema';

@Injectable()
export class InventoryMovementPartitions implements OnModuleInit {
  constructor(@Inject(PartitionRegistry) private readonly partitions: PartitionRegistry) {}

  onModuleInit(): void {
    this.partitions.register(inventoryMovementPartitionPolicy);
  }
}
