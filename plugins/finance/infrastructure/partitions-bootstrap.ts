import { PartitionRegistry } from '@cod/plugin-platform-partitions';
import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { walletTransactionPartitionPolicy } from './wallets/wallet-transaction-schema';

@Injectable()
export class FinancePartitions implements OnModuleInit {
  constructor(@Inject(PartitionRegistry) private readonly partitions: PartitionRegistry) {}

  onModuleInit(): void {
    this.partitions.register(walletTransactionPartitionPolicy);
  }
}
