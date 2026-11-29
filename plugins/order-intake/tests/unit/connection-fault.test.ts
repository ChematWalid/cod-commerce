import { createRequire } from 'node:module';
import { connect } from 'node:net';
import { QueryFailedError } from 'typeorm';
import { describe, expect, it } from 'vitest';
import { isConnectionFault, isTransientFault } from '../../domain/connection-fault';

/*
 * Real error shapes (D3424): node-postgres and its protocol parser are TypeORM's own driver, reached from where TypeORM
 * resolves them, so the test builds the errors the intake sees in production rather than look-alikes.
 */
const requireFromTypeorm = createRequire(require.resolve('typeorm'));
const requireFromPg = createRequire(requireFromTypeorm.resolve('pg'));

interface PgClient {
  connect(): Promise<void>;
  end(): Promise<void>;
}
type PgClientType = new (config: { host: string; port: number; connectionTimeoutMillis: number }) => PgClient;
type DatabaseErrorType = new (message: string, length: number, name: string) => Error & { code?: string };

const { Client } = requireFromTypeorm('pg') as { Client: PgClientType };
const { DatabaseError } = requireFromPg('pg-protocol') as { DatabaseError: DatabaseErrorType };

/** A local port nothing listens on: the discard port, closed on any dev or CI machine. */
const CLOSED_PORT = 9;

/** What node-postgres throws when the server refuses the connection. */
async function pgRefusal(): Promise<unknown> {
  const client = new Client({ host: '127.0.0.1', port: CLOSED_PORT, connectionTimeoutMillis: 2000 });
  try {
    await client.connect();
  } catch (error: unknown) {
    return error;
  }
  await client.end();
  throw new Error('the closed port accepted a connection');
}

/** What a raw Node socket emits on a refused connection to `host`. */
function socketRefusal(host: string): Promise<unknown> {
  return new Promise((resolve) => {
    const socket = connect({ host, port: CLOSED_PORT });
    socket.on('error', resolve);
  });
}

/** A server error as node-postgres parses it, with its SQLSTATE. */
function serverError(code: string, message: string): Error {
  const error = new DatabaseError(message, message.length, 'error');
  error.code = code;
  return error;
}

describe('connection-class errors (D3424)', () => {
  it('counts a refused node-postgres connection as a connection fault', async () => {
    const error = await pgRefusal();

    expect(isConnectionFault(error)).toBe(true);
  });

  it('counts a refused socket to localhost, an aggregate of both address families, as a connection fault', async () => {
    const error = await socketRefusal('localhost');

    expect(isConnectionFault(error)).toBe(true);
  });

  it('counts an administrator shutdown wrapped by TypeORM as a connection fault', () => {
    const driverError = serverError('57P01', 'terminating connection due to administrator command');
    const error = new QueryFailedError('SELECT 1', [], driverError);

    expect(isConnectionFault(error)).toBe(true);
  });

  it('counts any SQLSTATE of class 08 as a connection fault', () => {
    const error = new QueryFailedError('BEGIN', [], serverError('08006', 'connection failure'));

    expect(isConnectionFault(error)).toBe(true);
  });

  it('counts a dropped connection and a pool timeout, which carry no code, as connection faults', () => {
    const dropped = new Error('Connection terminated unexpectedly');
    const pool = new Error('timeout exceeded when trying to connect');

    expect([isConnectionFault(dropped), isConnectionFault(pool)]).toEqual([true, true]);
  });

  it('counts too many connections and a closed client as connection faults, so the spool sheds load too', () => {
    const tooMany = new QueryFailedError('SELECT 1', [], serverError('53300', 'too many connections'));
    const closed = new Error('Client was closed and is not queryable');

    expect([isConnectionFault(tooMany), isConnectionFault(closed)]).toEqual([true, true]);
  });

  it('follows a cause chain to the connection fault', () => {
    const error = new Error('the intake transaction failed', { cause: serverError('57P03', 'cannot connect now') });

    expect(isConnectionFault(error)).toBe(true);
  });

  it('does not count a unique violation, a refused statement or a plain error', () => {
    const unique = new QueryFailedError('INSERT', [], serverError('23505', 'duplicate key value'));
    const syntax = new QueryFailedError('SELEC', [], serverError('42601', 'syntax error'));

    expect([isConnectionFault(unique), isConnectionFault(syntax), isConnectionFault(new Error('boom'))]).toEqual([
      false,
      false,
      false,
    ]);
  });

  it('does not count a value that is not an error', () => {
    expect([isConnectionFault(null), isConnectionFault('ECONNREFUSED'), isConnectionFault(undefined)]).toEqual([
      false,
      false,
      false,
    ]);
  });

  it('does not count a Node code that only starts like a connection SQLSTATE', () => {
    const error = Object.assign(new Error('odd'), { code: '0800000' });

    expect(isConnectionFault(error)).toBe(false);
  });

  it('counts a lock timeout, a statement timeout, a deadlock and a serialization failure as transient', () => {
    const errors = [
      new QueryFailedError('UPDATE', [], serverError('55P03', 'lock timeout')),
      new QueryFailedError('SELECT', [], serverError('57014', 'canceling statement due to statement timeout')),
      new Error('the intake failed', { cause: serverError('40P01', 'deadlock detected') }),
      new QueryFailedError('INSERT', [], serverError('40001', 'could not serialize access')),
    ];

    expect(errors.map((error) => [isTransientFault(error), isConnectionFault(error)])).toEqual([
      [true, false],
      [true, false],
      [true, false],
      [true, false],
    ]);
  });

  it('does not count a unique violation or a plain error as transient', () => {
    const unique = new QueryFailedError('INSERT', [], serverError('23505', 'duplicate key value'));

    expect([isTransientFault(unique), isTransientFault(new Error('boom'))]).toEqual([false, false]);
  });
});
