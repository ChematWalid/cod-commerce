import { soldOutListQuerySchema, soldOutOrdersInputSchema } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import {
  type SoldOutOrdersOutcome,
  type SoldOutPage,
  type SoldOutProduct,
  SoldOutService,
} from '../application/sold-out.service';
import { asOperationContext } from '../domain/ports/operation-context';
import { parseInput } from './request-body';
import { scopeOf } from './store-scope-of';

/** One sold-out product as both API surfaces answer it (`CatalogSoldOutProduct`). */
export interface CatalogSoldOutProductDto {
  readonly productId: string;
  readonly title: string;
  readonly allowOutOfStockOrders: boolean | null;
}

/** One page of the sold-out products (`CatalogSoldOutProductList`). */
export interface CatalogSoldOutProductListDto {
  readonly items: readonly CatalogSoldOutProductDto[];
  readonly totalItems: number;
}

export interface CatalogSoldOutOrdersResultDto {
  readonly changed: readonly CatalogSoldOutProductDto[];
  readonly notSoldOut: readonly string[];
}

const toDto = ({ productId, title, allowOutOfStockOrders }: SoldOutProduct): CatalogSoldOutProductDto => ({
  productId,
  title,
  allowOutOfStockOrders,
});

const toListDto = (page: SoldOutPage): CatalogSoldOutProductListDto => ({
  items: page.items.map(toDto),
  totalItems: page.totalItems,
});

const toResultDto = ({ changed, notSoldOut }: SoldOutOrdersOutcome): CatalogSoldOutOrdersResultDto => ({
  changed: changed.map(toDto),
  notSoldOut,
});

/** One path per sold-out action for both API surfaces: parse, take the tenant from the request, run, shape. */
@Injectable()
export class SoldOutActions {
  constructor(private readonly soldOut: SoldOutService) {}

  async list(ctx: RequestContext, options: unknown): Promise<CatalogSoldOutProductListDto> {
    const page = parseInput(soldOutListQuerySchema, options);
    return toListDto(await this.soldOut.list(asOperationContext(ctx), scopeOf(ctx), page));
  }

  async stop(ctx: RequestContext, input: unknown): Promise<CatalogSoldOutOrdersResultDto> {
    const command = parseInput(soldOutOrdersInputSchema, input ?? {});
    return toResultDto(await this.soldOut.stopOrders(asOperationContext(ctx), scopeOf(ctx), command));
  }

  async resume(ctx: RequestContext, input: unknown): Promise<CatalogSoldOutOrdersResultDto> {
    const command = parseInput(soldOutOrdersInputSchema, input ?? {});
    return toResultDto(await this.soldOut.resumeOrders(asOperationContext(ctx), scopeOf(ctx), command));
  }
}
