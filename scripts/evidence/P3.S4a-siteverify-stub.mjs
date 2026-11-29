// A local stand-in for Turnstile's siteverify, for scripts/evidence/P3.S4a.sh (D3431). It runs in a container on the
// evidence compose network; the api's TURNSTILE_SITEVERIFY_URL points at it. Cloudflare's published test secret reports
// hostname example.com and no action, which the intake's hostname/action/cdata check refuses (ADR 0012 amendment), so a
// stub answers with what a genuine token of the challenge page and the store would report.
//
//   node P3.S4a-siteverify-stub.mjs <port>
//
//   POST /siteverify   form `secret`, `response`: answers the configured JSON; a token seen before gets
//                      timeout-or-duplicate, as the real one does (tokens are single-use), except Cloudflare's published
//                      dummy token, which the test site keys issue every time
//   POST /__answer     JSON body: the answer to give next
//   GET  /__seen       one line per check: whether the token was a duplicate and how long the token and secret were
//                      (the values themselves are never kept)
/* global process, console, URLSearchParams */
import { createServer } from 'node:http';

const DUMMY_TOKEN = 'XXXX.DUMMY.TOKEN.XXXX';
const DUPLICATE_ANSWER = { success: false, 'error-codes': ['timeout-or-duplicate'] };
const port = Number(process.argv[2] ?? 8787);

let answer = { success: false, 'error-codes': ['invalid-input-response'] };
const spent = new Set();
const seen = [];

function readBody(request) {
  return new Promise((resolve) => {
    let body = '';
    request.on('data', (chunk) => {
      body += chunk.toString();
    });
    request.on('end', () => resolve(body));
  });
}

function json(response, status, body) {
  response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
}

async function siteverify(request, response) {
  const form = new URLSearchParams(await readBody(request));
  const token = form.get('response') ?? '';
  const duplicate = token !== DUMMY_TOKEN && spent.has(token);
  spent.add(token);
  seen.push({ duplicate, tokenLength: token.length, secretLength: (form.get('secret') ?? '').length });
  json(response, 200, duplicate ? DUPLICATE_ANSWER : answer);
}

createServer((request, response) => {
  const route = `${request.method} ${request.url}`;
  if (route === 'POST /siteverify') return void siteverify(request, response);
  if (route === 'POST /__answer') {
    return void readBody(request).then((body) => {
      answer = JSON.parse(body);
      json(response, 200, { ok: true });
    });
  }
  if (route === 'GET /__seen') return json(response, 200, seen);
  return json(response, 404, { code: 'not_found' });
}).listen(port, '0.0.0.0', () => {
  console.log(`siteverify stub on ${port}`);
});
