import { requireAnyPermission, RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import {
  createWalletBodySchema,
  FINANCE_ROUTES as R,
  type PostedView,
  setBalanceBodySchema,
  updateWalletBodySchema,
  type WalletsView,
  type WalletView,
} from '@cod/shared';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Patch, Post, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { SetBalanceService } from '../../application/wallets/set-balance.service';
import { WalletAdminService } from '../../application/wallets/wallet-admin.service';
import { WalletViews } from '../../application/wallets/wallet-views.service';
import { FinanceRestErrorFilter } from '../error-mapping';
import { FinanceDesk } from '../finance-desk';
import { FinanceGate } from '../finance-gate';
import { keyedRequestOf, walletIdOf } from '../finance-request';
import { FINANCE_KEYS_OF as K, NAMES_A_WALLET, SEES_BALANCES } from '../permissions';

@Controller()
@RequireJson()
@UseFilters(FinanceRestErrorFilter)
export class WalletsController {
  // eslint-disable-next-line max-params -- Nest injection: one argument per collaborator
  constructor(
    private readonly gate: FinanceGate,
    private readonly desk: FinanceDesk,
    private readonly wallets: WalletAdminService,
    private readonly balances: SetBalanceService,
    private readonly views: WalletViews,
  ) {}

  @Get(R.wallets)
  @requireAnyPermission(...NAMES_A_WALLET)
  async list(@Ctx() ctx: RequestContext): Promise<WalletsView> {
    await this.gate.requireAny(ctx, NAMES_A_WALLET);
    const seesBalances = await this.gate.seesBalances(ctx);
    return this.desk.run(ctx, ({ scope }) => this.views.all(scope, seesBalances));
  }

  @Post(R.wallets)
  @requirePermission(K.manageWallets)
  async create(@Ctx() ctx: RequestContext, @Body() body: unknown): Promise<WalletView> {
    await this.gate.require(ctx, K.manageWallets);
    const { input, request } = keyedRequestOf(createWalletBodySchema, 'wallet', body);
    const seesBalances = await this.gate.seesBalances(ctx);
    return this.desk.run(ctx, async (caller) => {
      const { id } = await this.wallets.create(caller, input, request);
      return this.views.one(caller.scope, id, seesBalances);
    });
  }

  @Patch(R.wallet)
  @requirePermission(K.manageWallets)
  async update(@Ctx() ctx: RequestContext, @Param('id') id: string, @Body() body: unknown): Promise<WalletView> {
    await this.gate.require(ctx, K.manageWallets);
    const walletId = walletIdOf(id);
    const { input, request } = keyedRequestOf(updateWalletBodySchema, `wallet:${walletId}`, body);
    if (input.archived !== undefined) await this.gate.require(ctx, ...SEES_BALANCES);
    const seesBalances = await this.gate.seesBalances(ctx);
    return this.desk.run(ctx, async (caller) => {
      await this.wallets.change(caller, walletId, input, request);
      return this.views.one(caller.scope, walletId, seesBalances);
    });
  }

  @Post(R.balance)
  @HttpCode(HttpStatus.OK)
  @requirePermission(K.correctWallets)
  async setBalance(@Ctx() ctx: RequestContext, @Param('id') id: string, @Body() body: unknown): Promise<PostedView> {
    await this.gate.require(ctx, K.correctWallets, ...SEES_BALANCES);
    const walletId = walletIdOf(id);
    const { input, request } = keyedRequestOf(setBalanceBodySchema, `balance:${walletId}`, body);
    const operation = await this.desk.run(ctx, (caller) => this.balances.set(caller, { ...input, walletId }, request));
    return { id: operation?.id ?? null };
  }
}
