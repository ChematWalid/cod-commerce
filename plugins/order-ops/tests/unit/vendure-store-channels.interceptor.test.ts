import type { PlatformStoreLookup } from '@cod/plugin-tenancy';
import type { ExecutionContext } from '@nestjs/common';
import { internal_setRequestContext, RequestContext } from '@vendure/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { VendureStoreChannelsInterceptor } from '../../api/vendure-store-channels.interceptor';
import { ORDER_OPS_ERROR_CODES } from '../../domain/constants';

const STORE_CHANNEL = '7';
const STORELESS = 8;
const handle = vi.fn();
const findStoreByChannel = vi.fn((_ctx: unknown, channelId: string) =>
  Promise.resolve(channelId === STORE_CHANNEL ? { id: '70' } : undefined),
);

const calling = (fieldName: string, args: unknown): Promise<unknown> => {
  const req = {} as Parameters<typeof internal_setRequestContext>[0];
  const call = [undefined, args, { req }, { fieldName, parentType: { name: 'Mutation' } }] as const;
  const execution = {
    getType: () => 'graphql',
    getClass: () => Object,
    getHandler: () => handle,
    getArgs: () => call,
    getArgByIndex: (index: number) => call[index],
  } as unknown as ExecutionContext;
  internal_setRequestContext(req, RequestContext.empty(), execution);
  const stores = { findStoreByChannel } as unknown as PlatformStoreLookup;
  return new VendureStoreChannelsInterceptor(stores).intercept(execution, { handle });
};

describe("deleting channels through Vendure's own mutations", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each([
    ['deleteChannel', { id: Number(STORE_CHANNEL) }],
    ['deleteChannels', { ids: [STORELESS, Number(STORE_CHANNEL)] }],
  ])('%s refuses %j, whose channel is a store', async (mutation, args) => {
    await expect(calling(mutation, args)).rejects.toMatchObject({
      extensions: { code: ORDER_OPS_ERROR_CODES.VENDURE_STORE_DELETE_REFUSED },
    });

    expect(handle).not.toHaveBeenCalled();
  });

  it.each([
    ['deleteChannel', { id: STORELESS }],
    ['deleteChannels', { ids: [STORELESS] }],
    ['deleteSeller', { id: Number(STORE_CHANNEL) }],
  ])('%s lets %j through, which deletes no store', async (mutation, args) => {
    await calling(mutation, args);

    expect(handle).toHaveBeenCalledOnce();
  });
});
