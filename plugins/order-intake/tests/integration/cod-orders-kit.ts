import { randomBytes } from 'node:crypto';
import type { PermissionKey } from '@cod/shared';
import {
  type BusinessFixture,
  createMember,
  type CredentialsFixture,
  PLUGIN_TEST_DEFAULT_CHANNEL_TOKEN,
  type StoreFixture,
} from '@cod/testing';
import type { INestApplication } from '@nestjs/common';
import type { SimpleGraphQLClient } from '@vendure/testing';
import gql from 'graphql-tag';
import { sqlOf } from './order-mechanics-kit';

const CREATE_ROLE = gql`
  mutation ($input: CreateBusinessRoleInput!) {
    createBusinessRole(input: $input) {
      id
    }
  }
`;
const SET_ACCESS = gql`
  mutation ($input: SetMemberAccessInput!) {
    setMemberAccess(input: $input) {
      administratorId
    }
  }
`;

/** The `codOrders` query with every argument (D3419). */
export const COD_ORDERS = gql`
  query ($storeId: String, $status: String, $after: String, $first: Int) {
    codOrders(storeId: $storeId, status: $status, after: $after, first: $first) {
      items {
        id
        storeId
        status
        assigneeId
        orderNumber
        total
        createdAt
      }
      nextCursor
    }
  }
`;

/** One row of a `codOrders` page as the test reads it. */
export interface CodOrderItemView {
  readonly id: string;
  readonly storeId: string;
  readonly status: string;
  readonly assigneeId: string | null;
}

/** A `codOrders` answer. */
export interface CodOrdersAnswer {
  readonly codOrders: { readonly items: readonly CodOrderItemView[]; readonly nextCursor: string | null };
}

/** A `cod_order` row to plant; `createdAt` is UTC ISO text, to the microsecond. */
export interface CodOrderSeed {
  readonly id: string;
  readonly business: BusinessFixture;
  readonly store: StoreFixture;
  readonly createdAt: string;
  readonly assigneeId?: string;
  readonly status?: string;
}

/** The server, its Admin API client and the arrangements the `codOrders` tests share. */
export class CodOrdersKit {
  constructor(
    private readonly app: INestApplication,
    readonly client: SimpleGraphQLClient,
  ) {}

  /** Plants one `cod_order` row by SQL (test files are outside the data access gate). */
  async seed(seed: CodOrderSeed): Promise<void> {
    await sqlOf(this.app)(
      `INSERT INTO cod_order ("id", "businessId", "storeId", "orderId", "orderNumber", "status", "assigneeId",
         "wilayaCode", "communeOns", "deliveryType", "phoneE164", "customerName", "itemCount", "total",
         "discountTotal", "hasDiscount", "offerIds", "source", "channel", "signals", "lastStatusAt", "createdAt",
         "statusSince", "searchText", "quoteHash", "buyerOrdersBefore", "appliedOffers")
       VALUES ($1, $2, $3, $4, $5, $6, $7, '16', 1601, 'home', '+213555000001', 'Buyer', 1, 9100, 0, false, '{}',
         'storefront', 'storefront', '{}', $8, $8, $8, 'buyer', $9, 0, '[]')`,
      [
        seed.id,
        seed.business.businessId,
        seed.store.id,
        seed.id,
        `#${seed.id.padStart(8, '0')}`,
        seed.status ?? 'Pending',
        seed.assigneeId ?? null,
        seed.createdAt,
        seed.id.padStart(64, '0'),
      ],
    );
  }

  /** Signs in as `credentials` and makes `store` the channel of the following calls. */
  async signIn(credentials: CredentialsFixture, store: StoreFixture): Promise<void> {
    this.client.setChannelToken(PLUGIN_TEST_DEFAULT_CHANNEL_TOKEN);
    await this.client.asUserWithCredentials(credentials.email, credentials.password);
    this.client.setChannelToken(store.channelToken);
  }

  /** One `codOrders` page with the client's session and channel. */
  async codOrders(variables: Record<string, unknown> = {}): Promise<CodOrdersAnswer['codOrders']> {
    const answer = await this.client.query<CodOrdersAnswer>(COD_ORDERS, variables);
    return answer.codOrders;
  }

  /**
   * Signs in, on the business's first store, as a new member whose one role holds exactly `grants` on every store,
   * through rbac's API as the owner (pattern of the collections kit); answers the member's administrator id.
   */
  async signInAsMember(business: BusinessFixture, grants: readonly PermissionKey[]): Promise<string> {
    const member = await createMember(this.app, this.client, {
      code: `m-${randomBytes(4).toString('hex')}`,
      business,
      store: business.stores[0],
      permissions: [],
    });
    const [row] = await sqlOf(this.app)<{ id: number }>('SELECT id FROM administrator WHERE "emailAddress" = $1', [
      member.email,
    ]);
    const administratorId = String(row?.id);
    await this.signIn(business.owner, business.stores[0]);
    const { createBusinessRole } = await this.client.query<{ createBusinessRole: { id: string } }>(CREATE_ROLE, {
      input: { name: `Role ${randomBytes(4).toString('hex')}`, grants },
    });
    await this.client.query(SET_ACCESS, {
      input: { administratorId, roleIds: [createBusinessRole.id], storeAccess: 'all', storeIds: [] },
    });
    await this.signIn(member, business.stores[0]);
    return administratorId;
  }
}
