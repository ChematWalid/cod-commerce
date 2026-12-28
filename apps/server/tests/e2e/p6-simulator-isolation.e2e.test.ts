import { SIMULATION_ROUTES } from '@cod/shared';
import { expect } from 'vitest';
import { asOwner } from '../isolation/carriers-world';
import {
  newStudyKey,
  SIMULATOR_SWEEP,
  type SimulatorRows,
  studyBody,
  UNKNOWN_SIMULATOR_ROWS,
} from '../isolation/simulator-operations';
import { describeP5Sweep } from './support/p5-sweep-suite';
import { E2E_PORTS } from './support/ports';

describeP5Sweep<SimulatorRows>('P6 isolation: product studies stay inside their business', {
  suite: 'p6-simulator-isolation',
  port: E2E_PORTS.p6SimulatorIsolation,
  sweep: SIMULATOR_SWEEP,
  grants: ['finance.study.view', 'finance.study.manage', 'finance.study.delete'],
  unknownRows: UNKNOWN_SIMULATOR_ROWS,
  statements: { studies: 'SELECT * FROM cod_simulation WHERE "businessId" = ANY($1::bigint[]) ORDER BY id' },
  seed: async ({ http }, business) => {
    const studyName = `Study ${business.label} ${business.businessId}`;
    const saved = await asOwner(http, business, 'POST', {
      path: SIMULATION_ROUTES.list,
      body: studyBody(studyName),
      headers: newStudyKey(),
    });
    return { businessId: business.businessId, studyId: String(saved['id']), studyName };
  },
  ownReads: async ({ http, business, own }) => {
    const listed = await asOwner(http, business, 'GET', { path: SIMULATION_ROUTES.list });
    expect(listed).toEqual([expect.objectContaining({ id: own.studyId, name: own.studyName })]);
  },
});
