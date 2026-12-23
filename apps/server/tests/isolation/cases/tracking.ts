import { TRACKING_ROUTES } from '@cod/shared';
import { type CarrierCall, type CarrierRows } from '../carriers-sweep';
import { asOwner, seedCarriers } from '../carriers-world';
import type { IsolationHttp } from '../http';
import type { IntakeWorldPorts } from '../intake-world';
import { ownChannel } from '../matrix';
import type { TrackingRows } from '../tracking-operations';
import type { BusinessWorld } from '../world';

/** What seeding one business's tracking rows runs through. */
export interface TrackingSeed {
  readonly app: ReturnType<IntakeWorldPorts['app']>;
  readonly ports: IntakeWorldPorts;
  readonly http: IsolationHttp;
  readonly sql: <T>(statement: string, parameters?: unknown[]) => Promise<T>;
}

const CREATE_LABEL = `mutation($name: String!) {
  createCustomStatus(input: { name: $name, color: "red", kind: "label" }) { id }
}`;

/** A finished refresh of the dispatched parcel: a Private Courier is never asked over the network, so none is queued. */
const INSERT_ACTION = `INSERT INTO parcel_action
    ("id", "businessId", "storeId", "batchId", "groupId", "parcelId", "carrierAccountId", "kind", "status",
     "requestedById", "createdAt")
  SELECT $1, "businessId", "storeId", $1, $1, "id", "carrierAccountId", 'refresh', 'done', $2, now()
  FROM parcel WHERE "businessId" = $3 AND "state" = 'dispatched'`;

/** A finished PDF of the dispatched order's label, asked for by the owner on the first store. */
const INSERT_LABEL_JOB = `INSERT INTO parcel_label_job
    ("id", "businessId", "status", "orderIds", "requestedByUserId", "requestedChannelId", "createdAt", "updatedAt")
  SELECT $1, $2, 'done', $3, administrator."userId", store."channelId", now(), now()
  FROM administrator, store WHERE administrator."id" = $4 AND store."id" = $5`;

async function labelStatusOf({ http }: TrackingSeed, business: BusinessWorld): Promise<string> {
  const answer = await http.send({
    method: 'POST',
    path: '/admin-api',
    caller: business.owner,
    channel: ownChannel(business),
    body: { query: CREATE_LABEL, variables: { name: `Label ${business.label} ${business.businessId}` } },
  });
  const { data } = answer.body as { data?: { createCustomStatus: { id: string } } };
  if (data === undefined) throw new Error(`createCustomStatus: ${JSON.stringify(answer.body)}`);
  return data.createCustomStatus.id;
}

/** The carriers rows, then a history row, a label status, a parcel request and a label PDF. */
export async function seedTracking(seed: TrackingSeed, business: BusinessWorld): Promise<TrackingRows> {
  const carriers: CarrierRows = await seedCarriers(seed.app, seed.ports, seed.http, business);
  // The dispatch worker settles the parcel in its own time; a staff update before that answers busy.
  const moved: CarrierCall = {
    path: TRACKING_ROUTES.parcel.replace(':id', carriers.dispatchedOrderId),
    body: { trackingStatus: 'in-desk' },
  };
  for (let attempt = 0; ; attempt += 1) {
    try {
      await asOwner(seed.http, business, 'PATCH', moved);
      break;
    } catch (error: unknown) {
      if (attempt === 60) throw error;
      await new Promise((resolve) => setTimeout(resolve, 1_000));
    }
  }
  const actionBatchId = `${String(Date.now())}${business.label === 'A' ? '1' : '2'}`;
  const requester = business.owner.administratorId.replace(/^T_/, '');
  await seed.sql(INSERT_ACTION, [actionBatchId, requester, business.businessId]);
  const labelJobId = `${actionBatchId}1`;
  const storeId = business.stores[0].id;
  const orderIds = JSON.stringify([carriers.dispatchedOrderId]);
  await seed.sql(INSERT_LABEL_JOB, [labelJobId, business.businessId, orderIds, requester, storeId]);
  return {
    ...carriers,
    storeId,
    labelStatusId: await labelStatusOf(seed, business),
    actionBatchId,
    labelJobId,
  };
}
