import { randomUUID } from 'node:crypto';
import { INTAKE_API_ROUTES } from '@cod/shared';
import type { StoreFixture } from '@cod/testing';
import type { INestApplication } from '@nestjs/common';
import { RequestContextService } from '@vendure/core';
import gql from 'graphql-tag';
import { VisitorFlushService } from '../../application/visitor-flush.service';
import { asOperationContext } from '../../domain/ports/operation-context.port';
import { signedFetch } from './order-intake-http-kit';

/** The `liveSnapshot` query (D3423). */
export const LIVE_SNAPSHOT = gql`
  query ($storeId: String) {
    liveSnapshot(storeId: $storeId) {
      visitors
    }
  }
`;

/** A `liveSnapshot` answer. */
export interface LiveSnapshotView {
  readonly liveSnapshot: { readonly visitors: number };
}

/** A new device id, as the storefront keeps one per browser. */
export const aDevice = (): string => randomUUID();

/** A page view body of `deviceId`, with `extra` keys beside the contract's. */
export const aTrack = (deviceId: string, extra: Readonly<Record<string, unknown>> = {}): Record<string, unknown> => ({
  deviceId,
  path: '/product/kaftan',
  referrer: 'https://ads.example/',
  attribution: { utmSource: 'facebook', utmCampaign: 'eid' },
  ...extra,
});

/** A live beacon body of `deviceId`. */
export const aBeacon = (deviceId: string): Record<string, unknown> => ({ deviceId, path: '/product/kaftan' });

/** What a visitor call names: the store the stand-in signature covers and, when given, the buyer address. */
export interface VisitorCall {
  readonly store: StoreFixture;
  readonly body: unknown;
  readonly clientIp?: string;
}

const post = (app: INestApplication, path: string, { store, body, clientIp }: VisitorCall): Promise<Response> =>
  signedFetch(app, { path, storeId: store.id, body, ...(clientIp === undefined ? {} : { clientIp }) });

/** `POST /store/visitors/track`, answered as the raw response. */
export const track = (app: INestApplication, call: VisitorCall): Promise<Response> =>
  post(app, INTAKE_API_ROUTES.visitorsTrack, call);

/** `POST /store/live/beacon`, answered as the raw response. */
export const beacon = (app: INestApplication, call: VisitorCall): Promise<Response> =>
  post(app, INTAKE_API_ROUTES.liveBeacon, call);

let addressCount = 0;

/** A documentation address (TEST-NET-3) no other call of the file names, so its address bucket starts full. */
export function uniqueIp(): string {
  addressCount += 1;
  return `203.0.113.${String(addressCount)}`;
}

/** Runs the beacon flush once, as the scheduled task does. */
export async function flushVisitors(app: INestApplication): Promise<Record<string, number>> {
  const ctx = await app.get(RequestContextService).create({ apiType: 'admin' });
  return app.get(VisitorFlushService).flush(asOperationContext(ctx), new Date());
}
