/** A message of a dashboard's catalogue with its values, before it is put into a language. */
export interface Words {
  readonly id: string;
  readonly values?: Readonly<Record<string, string | number>>;
}
