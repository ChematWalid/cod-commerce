import { readRequestToken, sendForStore, type StoreScope, storeQuery } from '@cod/plugin-merchant-shell/shell-api';
import { SIMULATION_ROUTES, type StudyBody, type StudyDefaults, type StudyView } from '@cod/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { simulationRequest } from './api';
import { STUDIES_QUERY_KEY } from './constants';
import { type NewStudy, saveNew } from './model/new-study';

const routeOf = (route: string, id: string): string => route.replace(':id', id);

export function useStudies(scope: StoreScope | null) {
  return useQuery(
    storeQuery([...STUDIES_QUERY_KEY, 'list'], scope, () =>
      simulationRequest<readonly StudyView[]>(SIMULATION_ROUTES.list),
    ),
  );
}

export function useStudyDefaults(scope: StoreScope | null, allowed: boolean) {
  return useQuery({
    ...storeQuery([...STUDIES_QUERY_KEY, 'defaults'], scope, () =>
      simulationRequest<StudyDefaults>(SIMULATION_ROUTES.defaults),
    ),
    enabled: allowed && scope !== null,
  });
}

export type StudyWrite =
  | NewStudy
  | { readonly kind: 'update'; readonly id: string; readonly body: StudyBody }
  | { readonly kind: 'delete'; readonly id: string };

const create = (body: StudyBody, idempotencyKey: string): Promise<StudyView> =>
  simulationRequest<StudyView>(SIMULATION_ROUTES.list, { method: 'POST', body, idempotencyKey });

const update = (id: string, body: StudyBody): Promise<StudyView> =>
  simulationRequest<StudyView>(routeOf(SIMULATION_ROUTES.one, id), { method: 'PUT', body });

function send(write: StudyWrite): Promise<StudyView | undefined> {
  if (write.kind === 'delete') {
    return simulationRequest<undefined>(routeOf(SIMULATION_ROUTES.one, write.id), { method: 'DELETE' });
  }
  if (write.kind === 'duplicate') {
    return simulationRequest<StudyView>(routeOf(SIMULATION_ROUTES.duplicate, write.id), {
      method: 'POST',
      body: { name: write.name },
      idempotencyKey: write.key,
    });
  }
  return write.kind === 'create' ? saveNew(write, { create, update }) : update(write.id, write.body);
}

export function useStudyWrite(scope: StoreScope | null) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (write: StudyWrite) => sendForStore(scope?.channelToken ?? null, readRequestToken, () => send(write)),
    onSettled: () => void client.invalidateQueries({ queryKey: STUDIES_QUERY_KEY }),
  });
}
