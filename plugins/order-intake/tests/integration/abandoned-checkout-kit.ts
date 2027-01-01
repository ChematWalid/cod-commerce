import { randomUUID } from 'node:crypto';
import type { SentCartLine } from '@cod/shared';
import type { StoreFixture } from '@cod/testing';
import type { INestApplication } from '@nestjs/common';
import gql from 'graphql-tag';
import { sql } from './order-intake-http-kit';

const PHONE_E164 = '+213555123456';
const DAY_MS = 86_400_000;

/** The `abandonedCheckouts` query with every argument (D3468). */
export const ABANDONED_CHECKOUTS = gql`
  query ($storeId: String, $after: String, $first: Int) {
    abandonedCheckouts(storeId: $storeId, after: $after, first: $first) {
      items {
        id
        storeId
        status
        customerName
        phoneE164
        items {
          variantId
          quantity
          contents {
            variantId
            quantity
          }
        }
      }
      nextCursor
    }
  }
`;

/** An `abandonedCheckouts` answer as the tests read it. */
export interface AbandonedPageView {
  readonly abandonedCheckouts: {
    readonly items: readonly {
      readonly id: string;
      readonly storeId: string;
      readonly customerName: string;
      readonly items: readonly {
        readonly variantId: string;
        readonly quantity: number;
        readonly contents: readonly { readonly variantId: string; readonly quantity: number }[] | null;
      }[];
    }[];
    readonly nextCursor: string | null;
  };
}

export interface PlantedRow {
  readonly businessId: string;
  readonly daysAgo: number;
  readonly name?: string;
  readonly items?: readonly SentCartLine[];
}

export async function plantRow(
  app: INestApplication,
  store: StoreFixture,
  { businessId, daysAgo, name = 'Old Buyer', items = [] }: PlantedRow,
): Promise<string> {
  const deviceId = randomUUID();
  const at = new Date(Date.now() - daysAgo * DAY_MS);
  await sql(
    app,
    `INSERT INTO abandoned_checkout ("id", "businessId", "storeId", "deviceId", "phoneE164", "customerName",
       "wilayaCode", "communeOns", "stopdesk", "items", "status", "createdAt", "updatedAt")
     VALUES ($1, $2, $3, $4, $5, $7, '16', 1601, false, $8, 'abandoned', $6, $6)`,
    [
      String(Date.now()) + String(Math.floor(Math.random() * 1000)),
      businessId,
      store.id,
      deviceId,
      PHONE_E164,
      at,
      name,
      JSON.stringify(items),
    ],
  );
  return deviceId;
}
