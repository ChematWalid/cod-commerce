import { existsSync } from 'node:fs';
import { join } from 'node:path';

const SERVER_ENV_FILE = join(__dirname, '../../../apps/server/.env');

if (existsSync(SERVER_ENV_FILE)) {
  process.loadEnvFile(SERVER_ENV_FILE);
}
