import { RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import {
  IDEMPOTENCY_KEY_HEADER,
  idempotencyKeySchema,
  SIMULATION_ROUTES as R,
  studyBodySchema,
  studyCopyBodySchema,
  type StudyDefaults,
  type StudyView,
} from '@cod/shared';
import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  Post,
  Put,
  UseFilters,
} from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { StudiesService } from '../application/studies.service';
import { StudyKeyRequiredError } from '../domain/errors';
import { parsed, SimulatorRestErrorFilter } from './error-mapping';
import { SIMULATOR_PERMISSIONS as P } from './permissions';
import { StudyScopes } from './study-scopes';

const studyKeyOf = (key: unknown): string => {
  const read = idempotencyKeySchema.safeParse(key);
  if (!read.success) throw new StudyKeyRequiredError();
  return read.data;
};

@Controller()
@RequireJson()
@UseFilters(SimulatorRestErrorFilter)
export class StudiesController {
  constructor(
    @Inject(StudyScopes) private readonly scopes: StudyScopes,
    @Inject(StudiesService) private readonly studies: StudiesService,
  ) {}

  @Get(R.list)
  @requirePermission(P.view)
  async list(@Ctx() ctx: RequestContext): Promise<StudyView[]> {
    return this.studies.list(await this.scopes.ofHolderOnEveryStore(ctx, P.view));
  }

  @Get(R.defaults)
  @requirePermission(P.view)
  async defaults(@Ctx() ctx: RequestContext): Promise<StudyDefaults> {
    const scope = await this.scopes.ofHolderOnEveryStore(ctx, P.view);
    return this.studies.defaults(scope, await this.scopes.isHeldOnEveryStore(ctx, P.viewReturnFee));
  }

  @Get(R.one)
  @requirePermission(P.view)
  async get(@Ctx() ctx: RequestContext, @Param('id') id: string): Promise<StudyView> {
    return this.studies.get(await this.scopes.ofHolderOnEveryStore(ctx, P.view), id);
  }

  @Post(R.list)
  @requirePermission(P.manage)
  async create(
    @Ctx() ctx: RequestContext,
    @Body() body: unknown,
    @Headers(IDEMPOTENCY_KEY_HEADER) key: unknown,
  ): Promise<StudyView> {
    const scope = await this.scopes.ofHolderOnEveryStore(ctx, P.manage);
    return this.studies.create(scope, parsed(studyBodySchema, body), studyKeyOf(key));
  }

  @Put(R.one)
  @requirePermission(P.manage)
  async update(@Ctx() ctx: RequestContext, @Param('id') id: string, @Body() body: unknown): Promise<StudyView> {
    const scope = await this.scopes.ofHolderOnEveryStore(ctx, P.manage);
    return this.studies.update(scope, id, parsed(studyBodySchema, body));
  }

  @Post(R.duplicate)
  @requirePermission(P.manage)
  async duplicate(
    @Ctx() ctx: RequestContext,
    @Param('id') id: string,
    @Body() body: unknown,
    @Headers(IDEMPOTENCY_KEY_HEADER) key: unknown,
  ): Promise<StudyView> {
    const scope = await this.scopes.ofHolderOnEveryStore(ctx, P.view, P.manage);
    return this.studies.duplicate(scope, id, parsed(studyCopyBodySchema, body).name, studyKeyOf(key));
  }

  @Delete(R.one)
  @HttpCode(HttpStatus.NO_CONTENT)
  @requirePermission(P.delete)
  async remove(@Ctx() ctx: RequestContext, @Param('id') id: string): Promise<void> {
    await this.studies.remove(await this.scopes.ofHolderOnEveryStore(ctx, P.delete), id);
  }
}
