/** Who may call a handler: anyone, any signed-in administrator (`Owner`), or one who may update the business. */
export type Access = 'public' | 'owner' | 'business-update';

/** One GraphQL operation of the plugin, with a call that is valid in shape and carries nothing real. */
export interface OperationEntry {
  readonly api: 'admin' | 'shop';
  readonly operation: string;
  readonly access: Access;
  readonly document: string;
  readonly variables: Readonly<Record<string, unknown>>;
}
