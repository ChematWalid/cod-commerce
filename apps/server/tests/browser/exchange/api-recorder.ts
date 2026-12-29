import { mkdir, writeFile } from 'node:fs/promises';
import { RETURN_ROUTES } from '@cod/shared';
import type { Page } from 'playwright-core';
import { expect } from 'vitest';
import { DASHBOARD_URL, SCREENSHOT_DIR } from '../dashboard-pages';
import { sectionOf } from './transcript';

const ORIGIN = new URL(DASHBOARD_URL).origin;
const API_DIR = `${SCREENSHOT_DIR}/api`;

export type ReturnRoute = keyof typeof RETURN_ROUTES;

export interface Call {
  readonly route: ReturnRoute;
  readonly title: string;
  /** The `:id` of the route, and its query string with the `?`. */
  readonly id?: string;
  readonly query?: string;
  /** A call with a body is a POST unless it says PUT, one without a GET. */
  readonly body?: unknown;
  readonly method?: 'PUT';
  readonly headers?: Readonly<Record<string, string>>;
  readonly status: number;
  readonly code?: string;
}

/** The headers a signed-in page sends: its cookies and its selected store. */
async function sessionHeaders(page: Page): Promise<Record<string, string>> {
  const cookies = await page.context().cookies(ORIGIN);
  const token = await page.evaluate(() => localStorage.getItem('vendure-selected-channel-token') ?? '');
  return {
    cookie: cookies.map(({ name, value }) => `${name}=${value}`).join('; '),
    'vendure-token': token,
  };
}

/** Calls the returns routes of the live server and keeps one transcript section for every answer. */
export function apiRecorder() {
  const sections = new Map<ReturnRoute, string[]>();

  /** The answer's body, once its status and code are the expected ones; a refused expectation keeps nothing. */
  async function call<T>(page: Page, { route, title, id = '', query = '', ...sent }: Call): Promise<T> {
    const url = `${ORIGIN}${RETURN_ROUTES[route].replace(':id', id)}${query}`;
    const method = sent.method ?? (sent.body === undefined ? 'GET' : 'POST');
    const data = sent.body === undefined ? null : JSON.stringify(sent.body);
    const session = await sessionHeaders(page);
    const json: Record<string, string> = data === null ? {} : { 'content-type': 'application/json' };
    const requestHeaders = { ...session, ...json, ...sent.headers };
    const response = await page.request.fetch(url, {
      method,
      headers: requestHeaders,
      ...(data === null ? {} : { data }),
    });
    const responseBody = await response.text();
    expect(response.status(), `${title}: ${responseBody}`).toBe(sent.status);
    const answer = JSON.parse(responseBody) as T & { code?: string };
    if (sent.code !== undefined) expect(answer.code).toBe(sent.code);
    const exchange = { method, url, requestHeaders, requestBody: data, status: response.status() };
    const section = sectionOf(title, { ...exchange, responseHeaders: response.headers(), responseBody });
    sections.set(route, [...(sections.get(route) ?? []), section]);
    return answer;
  }

  /** One markdown file per route; fails when a route was never called. */
  async function write(): Promise<void> {
    await mkdir(API_DIR, { recursive: true });
    for (const route of Object.keys(RETURN_ROUTES) as ReturnRoute[]) {
      const own = sections.get(route);
      expect(own, `no call of ${route}`).toBeDefined();
      const name = route.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
      const methods = [...new Set(own?.map((section) => /\n(GET|POST|PUT) /.exec(section)?.[1]))].join(', ');
      const text = [`# ${methods} ${RETURN_ROUTES[route]}`, ...(own ?? [])].join('\n\n');
      await writeFile(`${API_DIR}/${name}.md`, `${text}\n`);
    }
  }

  return { call, write };
}
