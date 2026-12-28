import { RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import {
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
import { parsed, SimulatorRestErrorFilter } from './error-mapping';
import { SIMULATOR_PERMISSIONS as P } from './permissions';
import { StudyScopes } from './study-scopes';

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
    return this.studies.defaults(await this.scopes.ofHolderOnEveryStore(ctx, P.view));
  }

  @Get(R.one)
  @requirePermission(P.view)
  async get(@Ctx() ctx: RequestContext, @Param('id') id: string): Promise<StudyView> {
    return this.studies.get(await this.scopes.ofHolderOnEveryStore(ctx, P.view), id);
  }

  @Post(R.list)
  @requirePermission(P.manage)
  async create(@Ctx() ctx: RequestContext, @Body() body: unknown): Promise<StudyView> {
    const scope = await this.scopes.ofHolderOnEveryStore(ctx, P.manage);
    return this.studies.create(scope, parsed(studyBodySchema, body));
  }

  @Put(R.one)
  @requirePermission(P.manage)
  async update(@Ctx() ctx: RequestContext, @Param('id') id: string, @Body() body: unknown): Promise<StudyView> {
    const scope = await this.scopes.ofHolderOnEveryStore(ctx, P.manage);
    return this.studies.update(scope, id, parsed(studyBodySchema, body));
  }

  @Post(R.duplicate)
  @requirePermission(P.manage)
  async duplicate(@Ctx() ctx: RequestContext, @Param('id') id: string, @Body() body: unknown): Promise<StudyView> {
    const scope = await this.scopes.ofHolderOnEveryStore(ctx, P.view, P.manage);
    return this.studies.duplicate(scope, id, parsed(studyCopyBodySchema, body).name);
  }

  @Delete(R.one)
  @HttpCode(HttpStatus.NO_CONTENT)
  @requirePermission(P.delete)
  async remove(@Ctx() ctx: RequestContext, @Param('id') id: string): Promise<void> {
    await this.studies.remove(await this.scopes.ofHolderOnEveryStore(ctx, P.delete), id);
  }
}
