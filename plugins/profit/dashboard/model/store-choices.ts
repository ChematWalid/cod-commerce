import { isolateName } from '@cod/shared';

interface NamedStore {
  readonly id: string;
  readonly name: string;
}

export interface StoresOfReport {
  readonly open: readonly NamedStore[];
  readonly archived: readonly NamedStore[];
}

export const storeChoicesOf = ({ open, archived }: StoresOfReport, archivedLabelOf: (name: string) => string) => [
  ...open.map(({ id, name }) => ({ value: id, label: name })),
  ...archived.map(({ id, name }) => ({ value: id, label: archivedLabelOf(isolateName(name)) })),
];
