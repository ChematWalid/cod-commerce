import type { IncomingHttpHeaders } from 'node:http';
import { answeredJsonRequired, JsonRequiredError } from '@cod/plugin-tenancy';
import {
  type ArgumentsHost,
  applyDecorators,
  type CanActivate,
  Catch,
  type ExceptionFilter,
  type ExecutionContext,
  Injectable,
  SetMetadata,
  UseFilters,
  UseGuards,
} from '@nestjs/common';

const SAFE_METHODS: ReadonlySet<string> = new Set(['GET', 'HEAD', 'OPTIONS']);
const JSON_TYPE = /^application\/json\s*(?:;|$)/iu;
export const ACCEPTS_OTHER_BODY_METADATA = 'cod:accepts-other-body';

interface TypedRequest {
  readonly method: string;
  readonly headers: IncomingHttpHeaders;
}

const saysJson = ({ headers }: TypedRequest): boolean => {
  const type: unknown = headers['content-type'];
  return typeof type === 'string' && JSON_TYPE.test(type);
};

@Injectable()
export class RequireJsonGuard implements CanActivate {
  /** @throws JsonRequiredError for a write that does not say JSON */
  canActivate(context: ExecutionContext): boolean {
    if (context.getType() !== 'http') return true;
    const request = context.switchToHttp().getRequest<TypedRequest>();
    if (SAFE_METHODS.has(request.method.toUpperCase())) return true;
    if (Reflect.getMetadata(ACCEPTS_OTHER_BODY_METADATA, context.getHandler()) === true) return true;
    if (saysJson(request)) return true;
    throw new JsonRequiredError();
  }
}

@Catch(JsonRequiredError)
export class JsonRequiredFilter implements ExceptionFilter<JsonRequiredError> {
  catch(error: JsonRequiredError, host: ArgumentsHost): void {
    answeredJsonRequired(error, host);
  }
}

/** Takes one write route off the JSON guard (D6363): the route itself must refuse what a cross-site form can send. */
export const AcceptsOtherBody = (): MethodDecorator => SetMetadata(ACCEPTS_OTHER_BODY_METADATA, true);

/** The guard per controller (D4981), which the global one of `RbacPlugin` replaces. */
export function RequireJson(): ClassDecorator {
  return applyDecorators(UseGuards(RequireJsonGuard), UseFilters(JsonRequiredFilter));
}
