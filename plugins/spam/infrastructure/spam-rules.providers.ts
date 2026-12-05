import type { Provider } from '@nestjs/common';
import { SPAM_TRANSACTIONS, type SpamTransactionPort } from '../application/ports/spam-blocks.port';
import {
  SPAM_GATE_RULES,
  SPAM_RULES,
  SPAM_RULES_LOCK,
  type SpamRuleStore,
  type SpamRulesLock,
} from '../application/ports/spam-rules.port';
import { ORDER_SAMPLES, type OrderSamplesPort } from '../application/ports/order-samples.port';
import { SpamRuleBacktestService } from '../application/spam-rule-backtest.service';
import { SpamRulesService } from '../application/spam-rules.service';
import { GateSpamRules } from './gate-spam-rules';
import { OrderIntakeOrderSamples } from './order-intake-order-samples.adapter';
import { PgSpamRulesLock } from './pg-spam-rules-lock';
import { OtelSpamSignals } from './spam-signals';
import { TypeOrmSpamRules } from './spam-rule.repository';

/** A store's spam rules (P4.S6): the adapters behind their ports and the Nest-free use case built from them. */
export const SPAM_RULES_PROVIDERS: Provider[] = [
  { provide: SPAM_RULES, useClass: TypeOrmSpamRules },
  { provide: SPAM_RULES_LOCK, useClass: PgSpamRulesLock },
  { provide: SPAM_GATE_RULES, useClass: GateSpamRules },
  { provide: ORDER_SAMPLES, useClass: OrderIntakeOrderSamples },
  {
    provide: SpamRuleBacktestService,
    useFactory: (samples: OrderSamplesPort, signals: OtelSpamSignals) => new SpamRuleBacktestService(samples, signals),
    inject: [ORDER_SAMPLES, OtelSpamSignals],
  },
  {
    provide: SpamRulesService,
    useFactory: (rules: SpamRuleStore, lock: SpamRulesLock, transactions: SpamTransactionPort) =>
      new SpamRulesService({ rules, lock, transactions }),
    inject: [SPAM_RULES, SPAM_RULES_LOCK, SPAM_TRANSACTIONS],
  },
];
