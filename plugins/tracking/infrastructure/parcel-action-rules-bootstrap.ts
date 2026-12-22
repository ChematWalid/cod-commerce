import { ParcelActionHandlers } from '@cod/plugin-carriers';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { RefreshService } from '../application/refresh.service';
import { UndispatchService } from '../application/undispatch.service';
import { ValidateService } from '../application/validate.service';

/** Tells the carriers' worker what each answer means for an order (D5214), before the first job runs. */
@Injectable()
export class ParcelActionRulesBootstrap implements OnModuleInit {
  constructor(
    private readonly handlers: ParcelActionHandlers,
    private readonly undispatch: UndispatchService,
    private readonly validate: ValidateService,
    private readonly refresh: RefreshService,
  ) {}

  onModuleInit(): void {
    this.handlers.register('undispatch', this.undispatch);
    this.handlers.register('validate', this.validate);
    this.handlers.register('refresh', this.refresh);
  }
}
