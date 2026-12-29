import { LOCATIONS_SHORT_SOURCE, type LocationsShortSource } from '@cod/shared';
import { ModuleRef } from '@nestjs/core';

export class ModuleLocationsShort implements LocationsShortSource {
  constructor(private readonly modules: ModuleRef) {}

  countShort(): Promise<number> {
    return this.modules.get<LocationsShortSource>(LOCATIONS_SHORT_SOURCE, { strict: false }).countShort();
  }
}
