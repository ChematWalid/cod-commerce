interface Recorded {
  readonly actorId?: string | null;
  readonly corrections?: readonly { readonly actorId: string | null }[];
}

export const recordersOf = (rows: readonly Recorded[]): readonly (string | null)[] =>
  rows.flatMap(({ actorId = null, corrections = [] }) => [actorId, ...corrections.map((made) => made.actorId)]);
