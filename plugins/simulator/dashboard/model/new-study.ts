import type { StudyBody, StudyInputs, StudyView } from '@cod/shared';

export interface CreateStudy {
  readonly kind: 'create';
  readonly key: string;
  readonly first: StudyBody;
  readonly body: StudyBody;
}

export interface CopyStudy {
  readonly kind: 'duplicate';
  readonly key: string;
  readonly id: string;
  readonly name: string;
}

export type NewStudy = CreateStudy | CopyStudy;

interface StudyRequests {
  readonly create: (body: StudyBody, key: string) => Promise<StudyView>;
  readonly update: (id: string, body: StudyBody) => Promise<StudyView>;
}

export const createOf = (unanswered: NewStudy | null, body: StudyBody, newKey: () => string): CreateStudy =>
  unanswered?.kind === 'create' ? { ...unanswered, body } : { kind: 'create', key: newKey(), first: body, body };

export const copyOf = (unanswered: NewStudy | null, id: string, name: string, newKey: () => string): CopyStudy =>
  unanswered?.kind === 'duplicate' && unanswered.id === id && unanswered.name === name
    ? unanswered
    : { kind: 'duplicate', key: newKey(), id, name };

const holds = (study: StudyView, { name, inputs }: StudyBody): boolean =>
  study.name === name &&
  (Object.keys(inputs) as (keyof StudyInputs)[]).every((field) => study.inputs[field] === inputs[field]);

export async function saveNew({ key, first, body }: CreateStudy, requests: StudyRequests): Promise<StudyView> {
  const study = await requests.create(first, key);
  return holds(study, body) ? study : requests.update(study.id, body);
}
