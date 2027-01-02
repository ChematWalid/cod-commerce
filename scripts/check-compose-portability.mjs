// Reads `docker compose config --format json` on stdin and fails when the stack
// would not move unchanged from a laptop to a VPS (bind mounts, host networking,
// hard-coded loopback in env, published ports that ignore their bind address: the api's
// API_BIND_ADDR, the storefront's STOREFRONT_BIND_ADDR, every other port's DATA_BIND_ADDR).
import { spawnSync } from 'node:child_process';
import console from 'node:console';
import { Buffer } from 'node:buffer';
import process from 'node:process';

const problems = [];
const LOOPBACK = /localhost|127\.0\.0\.1|host\.docker\.internal/;

// Only the api and the storefront face clients (through the reverse proxy); data and worker-health ports
// stay private. Every other service binds to DATA_BIND_ADDR.
const BIND_VARIABLES = { api: 'API_BIND_ADDR', storefront: 'STOREFRONT_BIND_ADDR' };
const DATA_BIND_VARIABLE = 'DATA_BIND_ADDR';

const bindMounts = ({ volumes }) =>
  (volumes ?? []).filter((volume) => volume.type === 'bind').map((volume) => `bind mount ${volume.source}`);

// healthcheck commands are exempt: only `environment` is inspected.
const loopbackSettings = ({ environment }) =>
  Object.entries(environment ?? {})
    .filter(([, value]) => LOOPBACK.test(String(value)))
    .map(([key]) => `env ${key} contains loopback`);

const wrongPorts = ({ ports }, variable, expected) =>
  (ports ?? [])
    .filter((port) => port.host_ip !== expected)
    .map((port) => `port ${port.published} binds ${port.host_ip}, expected ${expected} (${variable}=${expected})`);

function check(config, binds) {
  for (const [name, service] of Object.entries(config.services ?? {})) {
    const variable = BIND_VARIABLES[name] ?? DATA_BIND_VARIABLE;
    const found = [
      ...(service.network_mode === 'host' ? ['network_mode host'] : []),
      ...(service.extra_hosts ? ['extra_hosts'] : []),
      ...bindMounts(service),
      ...loopbackSettings(service),
      ...wrongPorts(service, variable, binds[variable]),
    ];
    problems.push(...found.map((problem) => `${name}: ${problem}`));
  }
}

const LOCAL = '127.0.0.1';
const WIDE = '0.0.0.0';
const chunks = [];
for await (const chunk of process.stdin) chunks.push(chunk);
const ALL_BIND_VARIABLES = [...Object.values(BIND_VARIABLES), DATA_BIND_VARIABLE];
const bindsFrom = (env) => Object.fromEntries(ALL_BIND_VARIABLES.map((variable) => [variable, env[variable] ?? LOCAL]));
const wideBinds = Object.fromEntries(ALL_BIND_VARIABLES.map((variable) => [variable, WIDE]));

check(JSON.parse(Buffer.concat(chunks).toString('utf8')), bindsFrom(process.env));

const wide = spawnSync('docker', ['compose', 'config', '--format', 'json'], {
  env: { ...process.env, ...wideBinds },
  encoding: 'utf8',
});
if (wide.status !== 0) {
  problems.push(`docker compose config failed with ${ALL_BIND_VARIABLES.join('=')}=${WIDE}: ${wide.stderr}`);
} else {
  check(JSON.parse(wide.stdout), wideBinds);
}

if (problems.length > 0) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log('compose config is portable');
