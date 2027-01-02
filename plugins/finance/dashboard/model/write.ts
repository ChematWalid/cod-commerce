export interface Write {
  readonly path: string;
  readonly method?: 'POST' | 'PATCH' | 'PUT';
  readonly body: object;
}
