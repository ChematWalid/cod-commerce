import { SNOWFLAKE_ID_GENERATOR, type SnowflakeIdGeneratorPort } from '@cod/plugin-tenancy';
import type { Provider } from '@nestjs/common';
import { LedgerListService } from '../../application/wallets/ledger-list.service';
import { MoveMoneyService } from '../../application/wallets/move-money.service';
import { OverdraftCheck } from '../../application/wallets/overdraft-check.service';
import { RecordMovementService } from '../../application/wallets/record-movement.service';
import { SetBalanceService } from '../../application/wallets/set-balance.service';
import { WalletAdminService } from '../../application/wallets/wallet-admin.service';
import type { WalletDeskPorts } from '../../application/wallets/wallet-desk-ports';
import { WalletViews } from '../../application/wallets/wallet-views.service';
import { FINANCE_KEYS, type FinanceKeys } from '../../domain/ports/keys.port';
import { LEDGER_READS, type LedgerReads } from '../../domain/ports/ledger-reads.port';
import { LEDGER, type Ledger } from '../../domain/ports/ledger.port';
import { WALLET_USES, type WalletUses } from '../../domain/ports/wallet-uses.port';
import { WALLETS, type Wallets } from '../../domain/ports/wallets.port';
import { FinanceActivityAdapter } from '../finance-activity.adapter';
import { FinanceSignals } from '../finance.signals';
import { LedgerListQuery } from './ledger-list.query';

const WALLET_DESK_PORTS = Symbol('WalletDeskPorts');

const nothingUses: WalletUses = { isInUse: () => Promise.resolve(false) };

const SERVICES = [
  WalletAdminService,
  RecordMovementService,
  MoveMoneyService,
  SetBalanceService,
  OverdraftCheck,
  WalletViews,
  LedgerListService,
] as const;

export const WALLET_DESK_PROVIDERS: Provider[] = [
  FinanceActivityAdapter,
  { provide: LEDGER_READS, useClass: LedgerListQuery },
  { provide: WALLET_USES, useValue: nothingUses },
  {
    provide: WALLET_DESK_PORTS,
    useFactory: (
      ...[wallets, ledger, reads, keys, uses, activity, signals, ids]: [
        Wallets,
        Ledger,
        LedgerReads,
        FinanceKeys,
        WalletUses,
        FinanceActivityAdapter,
        FinanceSignals,
        SnowflakeIdGeneratorPort,
      ]
    ): WalletDeskPorts => ({
      wallets,
      ledger,
      reads,
      keys,
      uses,
      activity,
      signals,
      nextId: () => ids.next(),
    }),
    inject: [
      WALLETS,
      LEDGER,
      LEDGER_READS,
      FINANCE_KEYS,
      WALLET_USES,
      FinanceActivityAdapter,
      FinanceSignals,
      SNOWFLAKE_ID_GENERATOR,
    ],
  },
  ...SERVICES.map((Service) => ({
    provide: Service,
    useFactory: (ports: WalletDeskPorts) => new Service(ports),
    inject: [WALLET_DESK_PORTS],
  })),
];
