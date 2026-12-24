import { BadRequestException, Inject } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { VendurePlugin } from '@vendure/core';

/** What a caller reads when the body is not valid JSON; Node's own message quotes the body. */
export const MALFORMED_BODY_MESSAGE = 'The request body is not valid JSON';

/** The `type` body-parser gives an error raised while parsing. */
const PARSE_FAILED = 'entity.parse.failed';

type Next = (error?: unknown) => void;
type BodyParser = (req: unknown, res: unknown, next: Next) => void;

/** body-parser puts the raw body in `body` of its parse errors, and Node quotes it in the message and the stack. */
function withoutRequestBody(error: unknown): unknown {
  if (!(error instanceof Error) || !('body' in error)) return error;
  if ('type' in error && error.type === PARSE_FAILED) return new BadRequestException(MALFORMED_BODY_MESSAGE);
  delete error.body;
  return error;
}

/**
 * Keeps a request body, which may hold a carrier token or a password, out of every parse error. The error is replaced
 * inside the parser's own middleware, because the Express instrumentation records what a middleware passes to `next`
 * before any error handler runs. Nest still registers its own parsers, with its options and after CORS.
 */
@VendurePlugin({})
// eslint-disable-next-line @typescript-eslint/no-extraneous-class -- a Vendure plugin is a decorated class
export class PrivateRequestBodyPlugin {
  constructor(@Inject(HttpAdapterHost) { httpAdapter }: HttpAdapterHost) {
    const registerParsers = httpAdapter.registerParserMiddleware.bind(httpAdapter);
    httpAdapter.registerParserMiddleware = (...options: Parameters<typeof registerParsers>) => {
      const use = httpAdapter.use.bind(httpAdapter);
      httpAdapter.use = (parse: BodyParser): unknown =>
        use((req: unknown, res: unknown, next: Next) => {
          parse(req, res, (error) => {
            next(withoutRequestBody(error));
          });
        });
      try {
        registerParsers(...options);
      } finally {
        httpAdapter.use = use;
      }
    };
  }
}
