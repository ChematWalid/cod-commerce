import type { Provider } from '@nestjs/common';
import { ChargeListService } from '../../application/charges/charge-list.service';
import type { ChargePorts } from '../../application/charges/charge-ports';
import { CorrectChargeService } from '../../application/charges/correct-charge.service';
import { PayChargesService } from '../../application/charges/pay-charges.service';
import { PostReturnFeeService } from '../../application/charges/post-return-fee.service';
import { ReverseReturnFeeService } from '../../application/charges/reverse-return-fee.service';
import { UndoPaymentService } from '../../application/charges/undo-payment.service';
import { FinanceSettingsService } from '../../application/finance-settings.service';
import { FINANCE_KEYS } from '../../domain/ports/keys.port';
import { LEDGER } from '../../domain/ports/ledger.port';
import { EndedParcelsAdapter } from '../ended-parcels.adapter';
import { FinanceActivityAdapter } from '../finance-activity.adapter';
import { FinanceSettingsRepository } from '../finance-settings.repository';
import { CarriersAdapter } from './carriers.adapter';
import { ChargeLog } from './charge.signals';
import { ChargesRepository } from './charges.repository';
import { PgCarrierLock } from './pg-carrier-lock';
import { ReturnFeeConsumer } from './return-fee.consumer';

const CHARGE_PORTS = Symbol('ChargePorts');

const SERVICES = [
  PostReturnFeeService,
  ReverseReturnFeeService,
  PayChargesService,
  CorrectChargeService,
  UndoPaymentService,
  ChargeListService,
  FinanceSettingsService,
] as const;

type Ports = [
  ChargePorts['carriers'],
  ChargePorts['lock'],
  ChargePorts['charges'],
  ChargePorts['settings'],
  ChargePorts['ledger'],
  ChargePorts['keys'],
  ChargePorts['activity'],
  ChargePorts['signals'],
];

export const CHARGE_PROVIDERS: Provider[] = [
  CarriersAdapter,
  PgCarrierLock,
  ChargesRepository,
  FinanceSettingsRepository,
  EndedParcelsAdapter,
  ReturnFeeConsumer,
  ChargeLog,
  {
    provide: CHARGE_PORTS,
    useFactory: (...[carriers, lock, charges, settings, ledger, keys, activity, signals]: Ports): ChargePorts => ({
      ...{ carriers, lock, charges, settings },
      ...{ ledger, keys, activity, signals },
    }),
    inject: [
      CarriersAdapter,
      PgCarrierLock,
      ChargesRepository,
      FinanceSettingsRepository,
      LEDGER,
      FINANCE_KEYS,
      FinanceActivityAdapter,
      ChargeLog,
    ],
  },
  ...SERVICES.map((Service) => ({
    provide: Service,
    useFactory: (ports: ChargePorts) => new Service(ports),
    inject: [CHARGE_PORTS],
  })),
];
