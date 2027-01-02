import { posix, sep } from 'node:path';
import type { SourceFile } from './handler-permissions';

const DECLARED_TOKEN = /export const (\w+_REGISTRAR)\b/g;
const PLUGIN_NAME_SEGMENT = 1;

const pluginOf = ({ path }: SourceFile): string =>
  path.split(sep).join(posix.sep).split('/')[PLUGIN_NAME_SEGMENT] ?? '';

function registersOn(token: string, text: string): boolean {
  const injected = new RegExp(`@Inject\\(${token}\\)\\s+(?:(?:private|protected|public|readonly)\\s+)*(\\w+)`).exec(
    text,
  );
  if (injected !== null) return new RegExp(`\\bthis\\.${injected[1] ?? ''}\\s*\\.register\\(`).test(text);
  return new RegExp(`\\binject: \\[[^\\]]*\\b${token}\\b`).test(text) && /\.register\(/.test(text);
}

/** Every exported `*_REGISTRAR` token on which no plugin but its owner registers anything. */
export function unservedRegistrars(sources: readonly SourceFile[]): string[] {
  const declared = sources.flatMap((source) =>
    [...source.text.matchAll(DECLARED_TOKEN)].map(([, token = '']) => ({ token, owner: pluginOf(source) })),
  );
  return declared
    .filter(
      ({ token, owner }) => !sources.some((source) => pluginOf(source) !== owner && registersOn(token, source.text)),
    )
    .map(({ token }) => token)
    .sort();
}
