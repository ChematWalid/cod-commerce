import { randomBytes } from 'node:crypto';
import { type PermissionKey, vendurePermissionName } from '@cod/shared';
import {
  asChannel,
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

const ACTIVE_CHANNEL = gql`
  query {
    activeChannel {
      id
    }
  }
`;
const CREATE_CHANNEL_ROLE = gql`
  mutation ($input: CreateRoleInput!) {
    createRole(input: $input) {
      id
    }
  }
`;
const ADMINISTRATOR_ROLES = gql`
  query ($email: String!) {
    administrators(options: { filter: { emailAddress: { eq: $email } } }) {
      items {
        id
        user {
          roles {
            id
          }
        }
      }
    }
  }
`;
const UPDATE_ADMINISTRATOR = gql`
  mutation ($input: UpdateAdministratorInput!) {
    updateAdministrator(input: $input) {
      id
    }
  }
`;

interface AdministratorRoles {
  readonly administrators: {
    readonly items: readonly { readonly id: string; readonly user: { readonly roles: readonly { id: string }[] } }[];
  };
}

/** The Vendure names of catalog permission keys, as a raw `CreateRoleInput` takes them. */
const vendureNames = (grants: readonly PermissionKey[]): string[] => grants.map(vendurePermissionName);

/** The `codOrders` query with every argument (D3419). */
export const COD_ORDERS = gql`
  query ($storeId: String, $status: String, $after: String, $first: Int, $isDuplicate: Boolean) {
    codOrders(storeId: $storeId, status: $status, after: $after, first: $first, isDuplicate: $isDuplicate) {
      items {
        id
        storeId
        status
        isDuplicate
        riskLevel
        riskReasons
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
  readonly isDuplicate: boolean;
  readonly riskLevel: string | null;
  readonly riskReasons: readonly string[];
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
  /** The buyer's E.164 phone; one shared number when absent. */
  readonly phone?: string;
  /** The variant of the order's one line; no line when absent. */
  readonly variantId?: string;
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
       VALUES ($1, $2, $3, $4, $5, $6, $7, '16', 1601, 'home', $10, 'Buyer', 1, 9100, 0, false, '{}',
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
        seed.phone ?? '+213555000001',
      ],
    );
    if (seed.variantId === undefined) return;
    await sqlOf(this.app)(
      `INSERT INTO cod_order_item ("id", "businessId", "storeId", "codOrderId", "variantId", "quantity", "unitPrice",
         "totalPrice", "offerIds")
       VALUES ($1, $2, $3, $1, $4, 1, 9100, 9100, '{}')`,
      [seed.id, seed.business.businessId, seed.store.id, seed.variantId],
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

  /**
   * Signs in, on the business's first store, as a new member whose roles differ by store: `onFirst` on the first
   * store only and `onSecond` on the second only, as rbac's per-store-set assignments project them onto channels
   * (raw Vendure roles, as the superadmin); answers the member's administrator id.
   */
  async signInAsSplitMember(
    business: BusinessFixture,
    onFirst: readonly PermissionKey[],
    onSecond: readonly PermissionKey[],
  ): Promise<string> {
    const [first, second] = business.stores;
    const member = await createMember(this.app, this.client, {
      code: `s-${randomBytes(4).toString('hex')}`,
      business,
      store: second,
      permissions: vendureNames(onSecond),
    });
    const { activeChannel } = await asChannel(this.client, first.channelToken, () =>
      this.client.query<{ activeChannel: { id: string } }>(ACTIVE_CHANNEL),
    );
    const code = `f-${randomBytes(4).toString('hex')}`;
    const { createRole } = await this.client.query<{ createRole: { id: string } }>(CREATE_CHANNEL_ROLE, {
      input: { code, description: code, permissions: vendureNames(onFirst), channelIds: [activeChannel.id] },
    });
    const { administrators } = await this.client.query<AdministratorRoles>(ADMINISTRATOR_ROLES, {
      email: member.email,
    });
    const [administrator] = administrators.items;
    if (administrator === undefined) throw new Error(`No administrator for ${member.email}`);
    const roleIds = [...administrator.user.roles.map((role) => role.id), createRole.id];
    await this.client.query(UPDATE_ADMINISTRATOR, { input: { id: administrator.id, roleIds } });
    const [row] = await sqlOf(this.app)<{ id: number }>('SELECT id FROM administrator WHERE "emailAddress" = $1', [
      member.email,
    ]);
    await this.signIn(member, first);
    return String(row?.id);
  }
}
