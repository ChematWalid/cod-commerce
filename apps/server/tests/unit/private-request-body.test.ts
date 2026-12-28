import { MAX_ORDER_UNITS, MAX_QUOTE_LINES, MAX_QUOTE_TOKEN_LENGTH, ORDER_BODY_LIMIT_BYTES } from '@cod/shared';
import { Body, Controller, type INestApplication, Post } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MALFORMED_BODY_MESSAGE, PrivateRequestBodyPlugin } from '../../src/config/private-request-body.plugin';

@Controller()
class EchoController {
  @Post(['orders', 'orders/:id/edit', 'auth/login'])
  sizeOf(@Body() body: unknown): { readonly size: number } {
    return { size: JSON.stringify(body).length };
  }
}

const ORDINARY_LIMIT_BYTES = 102_400;
const paddedTo = (bytes: number): string => JSON.stringify({ pad: 'x'.repeat(bytes - '{"pad":""}'.length) });

const contents = Array.from({ length: MAX_ORDER_UNITS / MAX_QUOTE_LINES - 1 }, (_, index) => ({
  variantId: String(2_147_483_000 + index),
  quantity: 1,
}));
const largestCart = JSON.stringify({
  quoteToken: 'q'.repeat(MAX_QUOTE_TOKEN_LENGTH),
  orderItems: Array.from({ length: MAX_QUOTE_LINES }, () => ({ variantId: '2147483647', quantity: 1, contents })),
});

describe('the JSON body limit of the server', () => {
  let app: INestApplication;
  let origin: string;

  beforeAll(async () => {
    app = await NestFactory.create(
      { module: PrivateRequestBodyPlugin, controllers: [EchoController] },
      { logger: false },
    );
    await app.listen(0, '127.0.0.1');
    origin = await app.getUrl();
  });

  afterAll(async () => {
    await app.close();
  });

  const post = async (path: string, body: string, type = 'application/json') => {
    const answer = await fetch(`${origin}${path}`, { method: 'POST', headers: { 'content-type': type }, body });
    return { status: answer.status, text: await answer.text() };
  };

  it.each(['/orders', '/orders/1001/edit'])('reads the largest cart an order may hold on %s', async (path) => {
    expect(await post(path, largestCart)).toEqual({ status: 201, text: JSON.stringify({ size: largestCart.length }) });
  });

  it('reads a body of order lines up to the limit and refuses one byte more with 413', async () => {
    const answers = [
      await post('/orders', paddedTo(ORDER_BODY_LIMIT_BYTES)),
      await post('/orders', paddedTo(ORDER_BODY_LIMIT_BYTES + 1)),
    ];

    expect(answers.map(({ status }) => status)).toEqual([201, 413]);
  });

  it('keeps every other route at the ordinary limit', async () => {
    const answers = [
      await post('/auth/login', paddedTo(ORDINARY_LIMIT_BYTES)),
      await post('/auth/login', paddedTo(ORDINARY_LIMIT_BYTES + 1)),
    ];

    expect(answers.map(({ status }) => status)).toEqual([201, 413]);
  });

  it('keeps a body that is not valid JSON out of the answer, on a route with order lines too', async () => {
    const answers = [await post('/orders', '{"secret'), await post('/auth/login', '{"secret')];

    for (const { status, text } of answers) {
      expect(status).toBe(400);
      expect(text).toContain(MALFORMED_BODY_MESSAGE);
      expect(text).not.toContain('secret');
    }
  });

  it('does not read another content type as JSON', async () => {
    expect((await post('/orders', '{"a":1}', 'text/plain')).text).not.toContain('"size":7');
  });
});
