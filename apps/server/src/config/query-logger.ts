import { TypeOrmLogger } from '@vendure/core/dist/config/logger/typeorm-logger';

/** What a failed statement's error is, without its message, which may quote a value: its class and its SQLSTATE. */
const kindOf = (error: string | Error): string => {
  if (typeof error === 'string') return 'Error';
  const { code } = error as { code?: unknown };
  return typeof code === 'string' ? `${error.name} ${code}` : error.name;
};

/** Vendure's query logger without the values: a failed or slow statement's parameters hold buyers' data (#593). */
export class QueryLogger extends TypeOrmLogger {
  override logQueryError(error: string | Error, query: string): void {
    super.logQueryError(kindOf(error), `${query} -- ${kindOf(error)}`);
  }

  override logQuerySlow(time: number, query: string): void {
    super.logQuerySlow(time, query);
  }
}
