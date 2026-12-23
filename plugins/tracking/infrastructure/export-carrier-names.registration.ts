import { CarrierShipments } from '@cod/plugin-carriers';
import { ExportCarrierNames } from '@cod/plugin-order-ops';
import { Injectable, type OnModuleInit } from '@nestjs/common';

/** Gives order-ops' deliveries export the carrier accounts' names. */
@Injectable()
export class ExportCarrierNamesRegistration implements OnModuleInit {
  constructor(
    private readonly names: ExportCarrierNames,
    private readonly shipments: CarrierShipments,
  ) {}

  onModuleInit(): void {
    this.names.register(async (scope, accountIds) => {
      const found = new Map<string, string>();
      for (const id of accountIds) {
        const carrier = await this.shipments.of(scope, id);
        if (carrier !== null) found.set(id, carrier.name);
      }
      return found;
    });
  }
}
