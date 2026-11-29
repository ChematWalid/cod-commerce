import { createTestEnvironment } from '@vendure/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { UPLOAD_PROBE_MUTATION, UploadProbePlugin, uploadProbeCalls } from './fixtures/upload-probe.plugin';
import { buildE2eConfig, E2E_INITIAL_DATA, e2eBullPrefix, removeBullKeys } from './support/e2e-config';
import { E2E_PORTS } from './support/ports';

const SUITE = 'csrf-prevention';
const PORT = E2E_PORTS.csrfPrevention;
const ADMIN_API_URL = `http://localhost:${String(PORT)}/admin-api`;
/** The non-simple header the dashboard's API client sends with every request (`@vendure/dashboard`). */
const PREFLIGHT_HEADER = 'apollo-require-preflight';

interface GraphqlBody {
  readonly data?: { readonly e2eUploadProbe?: number } | null;
}

/** A GraphQL multipart request (`graphql-multipart-request-spec`): the content type a cross-site form can send. */
function postUpload(headers: Record<string, string>): Promise<Response> {
  const form = new FormData();
  form.set('operations', JSON.stringify({ query: UPLOAD_PROBE_MUTATION, variables: { file: null } }));
  form.set('map', JSON.stringify({ '0': ['variables.file'] }));
  form.set('0', new Blob(['province,price\r\n'], { type: 'text/csv' }), 'pricing.csv');
  return fetch(ADMIN_API_URL, { method: 'POST', headers, body: form });
}

describe('Apollo CSRF prevention on GraphQL multipart uploads (#312)', () => {
  const { server } = createTestEnvironment(
    buildE2eConfig({ plugins: [UploadProbePlugin] }, { suite: SUITE, port: PORT }),
  );

  beforeAll(async () => {
    await server.init({ initialData: E2E_INITIAL_DATA, customerCount: 0 });
  });

  beforeEach(() => {
    uploadProbeCalls.count = 0;
  });

  afterAll(async () => {
    await server.destroy();
    await removeBullKeys(e2eBullPrefix(SUITE));
  });

  it('refuses a multipart mutation without a preflight header before its resolver runs', async () => {
    // Act
    const response = await postUpload({});

    // Assert
    expect(response.status).toBe(400);
    expect(uploadProbeCalls.count).toBe(0);
  });

  it('runs a multipart mutation that carries the header the dashboard sends', async () => {
    // Act
    const response = await postUpload({ [PREFLIGHT_HEADER]: 'true' });

    // Assert
    expect(response.status).toBe(200);
    expect(((await response.json()) as GraphqlBody).data?.e2eUploadProbe).toBe(1);
    expect(uploadProbeCalls.count).toBe(1);
  });

  it('runs a multipart mutation that names its operation in x-apollo-operation-name', async () => {
    // Act
    const response = await postUpload({ 'x-apollo-operation-name': 'UploadProbe' });

    // Assert
    expect(response.status).toBe(200);
    expect(uploadProbeCalls.count).toBe(1);
  });
});
