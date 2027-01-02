import { type IncomingMessage, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import {
  type ArgumentsHost,
  Body,
  Catch,
  Controller,
  Delete,
  type ExceptionFilter,
  type INestApplication,
  Module,
  type ModuleMetadata,
  Post,
  type Provider,
  type Type,
} from '@nestjs/common';
import { APP_FILTER, APP_GUARD, NestFactory } from '@nestjs/core';
import { Logger } from '@vendure/core';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AcceptsOtherBody, RequireJson } from '../../guard';
import { RbacPlugin } from '../../rbac.plugin';

const handled: string[] = [];
const warnings: unknown[] = [];

@Catch()
class FaultFilter implements ExceptionFilter {
  catch(_error: unknown, host: ArgumentsHost): void {
    host.switchToHttp().getResponse<{ status(code: number): { end(): void } }>().status(500).end();
  }
}

@Controller('plain')
class PlainController {
  @Post()
  create(@Body() body: unknown): unknown {
    handled.push('create');
    return body;
  }

  @Delete(':id')
  remove(): void {
    handled.push('remove');
  }

  @Post('signed')
  @AcceptsOtherBody()
  signed(): void {
    handled.push('signed');
  }
}

@Controller('decorated')
@RequireJson()
class DecoratedController {
  @Post()
  create(): void {
    handled.push('decorated');
  }
}

const moduleOf = (metadata: ModuleMetadata): Type => {
  // eslint-disable-next-line @typescript-eslint/no-extraneous-class -- a Nest module is its metadata alone
  class TestModule {}
  Module(metadata)(TestModule);
  return TestModule;
};

const globalsOfRbac = (Reflect.getMetadata('providers', RbacPlugin) as (Provider & { provide?: unknown })[]).filter(
  ({ provide }) => provide === APP_GUARD || provide === APP_FILTER,
);

const engineFirst = moduleOf({
  imports: [
    moduleOf({ providers: [{ provide: APP_FILTER, useClass: FaultFilter }] }),
    moduleOf({ providers: globalsOfRbac, controllers: [PlainController, DecoratedController] }),
  ],
});

let app: INestApplication;
let port: number;

beforeAll(async () => {
  vi.spyOn(Logger, 'warn').mockImplementation((line) => void warnings.push(JSON.parse(line)));
  app = await NestFactory.create(engineFirst, { logger: false });
  await app.listen(0, '127.0.0.1');
  port = ((app.getHttpServer() as Server).address() as AddressInfo).port;
});

afterAll(async () => {
  await app.close();
  vi.restoreAllMocks();
});

beforeEach(() => {
  handled.length = 0;
  warnings.length = 0;
});

function statusOf(method: string, path: string, rawHeaders: string[], body = ''): Promise<number | undefined> {
  return new Promise((resolve, reject) => {
    const headers = ['Host', 'localhost', 'Content-Length', String(body.length), ...rawHeaders];
    const sent = request({ host: '127.0.0.1', port, method, path, headers }, (answer: IncomingMessage) => {
      answer.resume();
      answer.on('end', () => {
        resolve(answer.statusCode);
      });
    });
    sent.on('error', reject);
    sent.end(body);
  });
}

describe('the JSON guard of a server with RbacPlugin (D6363)', () => {
  it.each([
    ['no type', []],
    ['plain text', ['Content-Type', 'text/plain']],
    ['a form', ['Content-Type', 'application/x-www-form-urlencoded']],
    ['JSON as a parameter of plain text', ['Content-Type', 'text/plain; application/json']],
    ['JSON listed after plain text', ['Content-Type', 'text/plain, application/json']],
    ['a second header that says JSON', ['Content-Type', 'text/plain', 'Content-Type', 'application/json']],
  ])('refuses a write that sends %s with 415, before its handler', async (_label, headers) => {
    const statuses = [await statusOf('POST', '/plain', headers, '{}'), await statusOf('DELETE', '/plain/1', headers)];

    expect(statuses).toEqual([415, 415]);
    expect(handled).toEqual([]);
  });

  it.each([
    ['as is', ['Content-Type', 'application/json']],
    ['in upper case with a charset', ['CONTENT-TYPE', 'APPLICATION/JSON; CHARSET=UTF-8']],
    ['twice', ['Content-Type', 'application/json', 'Content-Type', 'application/json']],
  ])('lets a write through that says JSON %s, also without a body', async (_label, headers) => {
    const statuses = [await statusOf('POST', '/plain', headers, '{}'), await statusOf('DELETE', '/plain/1', headers)];

    expect(statuses).toEqual([201, 200]);
    expect(handled).toEqual(['create', 'remove']);
  });

  it('leaves the one route that takes another body alone', async () => {
    const status = await statusOf('POST', '/plain/signed', ['Content-Type', 'text/plain'], 'x');

    expect(status).toBe(201);
    expect(handled).toEqual(['signed']);
  });

  it('answers and logs a refusal once on a controller that still has its own guard', async () => {
    const status = await statusOf('POST', '/decorated', ['Content-Type', 'text/plain']);

    expect(status).toBe(415);
    expect(warnings).toEqual([expect.objectContaining({ route: '/decorated', contentType: 'text' })]);
  });
});
