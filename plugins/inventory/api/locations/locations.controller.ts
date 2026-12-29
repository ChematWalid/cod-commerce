import { RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import {
  createLocationBodySchema,
  IDEMPOTENCY_KEY_HEADER,
  idSchema,
  LOCATION_ROUTES as R,
  type LocationView,
  updateLocationBodySchema,
} from '@cod/shared';
import { Body, Controller, Get, Headers, HttpCode, HttpStatus, Param, Patch, Post, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { LocationAdminService } from '../../application/locations/location-admin.service';
import { LocationNotFoundError } from '../../domain/locations/errors';
import type { StockLocation } from '../../domain/locations/stock-location';
import { InventoryRestErrorFilter } from '../error-mapping';
import { parsed } from '../parsed-body';
import { INVENTORY_KEYS as K } from '../permissions';
import { StockDesk } from '../stock-desk';
import { stockRequestOf } from '../stock-request';

@Controller()
@RequireJson()
@UseFilters(InventoryRestErrorFilter)
export class LocationsController {
  constructor(
    private readonly desk: StockDesk,
    private readonly locations: LocationAdminService,
  ) {}

  @Get(R.all)
  @requirePermission(K.viewLocations)
  async list(@Ctx() ctx: RequestContext): Promise<{ locations: readonly LocationView[] }> {
    const locations = await this.desk.run(ctx, (caller) => this.locations.ofStore(caller));
    return { locations: locations.map(viewOf) };
  }

  @Post(R.all)
  @requirePermission(K.manageLocations)
  async create(
    @Ctx() ctx: RequestContext,
    @Headers(IDEMPOTENCY_KEY_HEADER) key: unknown,
    @Body() body: unknown,
  ): Promise<{ id: string }> {
    const details = parsed(createLocationBodySchema, body);
    const request = stockRequestOf(key, 'location', details);
    return { id: await this.desk.run(ctx, (caller) => this.locations.create(caller, details, request)) };
  }

  @Patch(R.one)
  @HttpCode(HttpStatus.NO_CONTENT)
  @requirePermission(K.manageLocations)
  change(@Ctx() ctx: RequestContext, @Param('id') id: string, @Body() body: unknown): Promise<void> {
    const locationId = locationIdOf(id);
    const change = parsed(updateLocationBodySchema, body);
    return this.desk.run(ctx, (caller) => this.locations.change(caller, locationId, change));
  }

  @Post(R.makeDefault)
  @HttpCode(HttpStatus.NO_CONTENT)
  @requirePermission(K.manageLocations)
  makeDefault(@Ctx() ctx: RequestContext, @Param('id') id: string): Promise<void> {
    const locationId = locationIdOf(id);
    return this.desk.run(ctx, (caller) => this.locations.makeDefault(caller, locationId));
  }

  @Post(R.close)
  @HttpCode(HttpStatus.NO_CONTENT)
  @requirePermission(K.manageLocations)
  close(@Ctx() ctx: RequestContext, @Param('id') id: string): Promise<void> {
    const locationId = locationIdOf(id);
    return this.desk.run(ctx, (caller) => this.locations.close(caller, locationId));
  }

  @Post(R.reopen)
  @HttpCode(HttpStatus.NO_CONTENT)
  @requirePermission(K.manageLocations)
  reopen(@Ctx() ctx: RequestContext, @Param('id') id: string): Promise<void> {
    const locationId = locationIdOf(id);
    return this.desk.run(ctx, (caller) => this.locations.reopen(caller, locationId));
  }
}

function locationIdOf(id: string): string {
  if (!idSchema.safeParse(id).success) throw new LocationNotFoundError();
  return id;
}

const viewOf = (location: StockLocation): LocationView => ({
  id: location.id,
  name: location.name,
  kind: location.kind,
  wilayaCode: location.wilayaCode,
  address: location.address,
  shipsFromHere: location.shipsFromHere,
  isDefault: location.isDefault,
  holdsRest: location.holdsRest,
  isOpen: location.isOpen,
});
