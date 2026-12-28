import {
  IDEMPOTENCY_KEY_HEADER,
  SIMULATION_ERROR_CODES as C,
  SIMULATION_ROUTES as R,
  type StudyInputs,
} from '@cod/shared';
import { randomUUID } from 'node:crypto';
import type { CarrierCall, Refusal, SweptCarrierRoute } from './carriers-sweep';

export interface SimulatorRows {
  readonly businessId: string;
  readonly studyId: string;
  readonly studyName: string;
}

export const UNKNOWN_SIMULATOR_ROWS: SimulatorRows = {
  businessId: '9007199254740901',
  studyId: '9007199254740903',
  studyName: 'no such study',
};

const INPUTS: StudyInputs = {
  buyPrice: 1200,
  salePrice: 3500,
  packagingCost: 50,
  codFee: 0,
  returnFee: 200,
  deliveryFeeDifference: -100,
  fixedCostsPerDay: 1000,
  adBudgetPerDayUsd: 20,
  adCostPerOrderUsd: 1.25,
  usdRate: 245.5,
  confirmationRate: 60,
  deliveryRate: 70,
};

export const newStudyKey = () => ({ [IDEMPOTENCY_KEY_HEADER]: randomUUID() });

export const studyBody = (name: string) => ({ name, inputs: INPUTS });

type Route = SweptCarrierRoute<SimulatorRows>;

const NO_STUDY: Refusal = { status: 404, code: C.NOT_FOUND };
const NEEDS_EVERY_STORE: Refusal = { status: 403, code: 'FORBIDDEN' };

const reading = (route: string): Route => ({
  method: 'GET',
  route,
  call: () => ({ path: route }),
  foreign: [],
  secondStoreMember: NEEDS_EVERY_STORE,
});

const naming = (method: Route['method'], route: string, body?: CarrierCall['body']): Route => {
  const of = ({ studyId }: SimulatorRows): CarrierCall => ({
    path: route.replace(':id', studyId),
    ...(body === undefined ? {} : { body }),
    ...(method === 'POST' ? { headers: newStudyKey() } : {}),
  });
  return {
    method,
    route,
    call: of,
    foreign: [{ label: 'their study', call: (_own, theirs) => of(theirs), refusal: NO_STUDY }],
    secondStoreMember: NEEDS_EVERY_STORE,
  };
};

export const SIMULATOR_SWEEP: readonly Route[] = [
  reading(R.list),
  reading(R.defaults),
  naming('GET', R.one),
  {
    method: 'POST',
    route: R.list,
    call: () => ({ path: R.list, body: studyBody('Swept'), headers: newStudyKey() }),
    foreign: [
      {
        label: 'their business named in the body',
        call: (_own, { businessId }) => ({
          path: R.list,
          body: { ...studyBody('Swept'), businessId },
          headers: newStudyKey(),
        }),
        refusal: { status: 400, code: C.INVALID_INPUT },
      },
    ],
    secondStoreMember: NEEDS_EVERY_STORE,
  },
  naming('PUT', R.one, studyBody('Taken over')),
  naming('POST', R.duplicate, { name: 'Taken over' }),
  naming('DELETE', R.one),
];
