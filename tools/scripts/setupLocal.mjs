import { randomBytes } from 'node:crypto';
import { writeFile } from 'node:fs/promises';

const file = new URL('../../.env.local', import.meta.url);
const contents = [
  'APP_ORIGIN=http://localhost:5173',
  `SECRET_PEPPER=${randomBytes(32).toString('hex')}`,
  'DATABASE_URL=postgresql://postgres:postgres@127.0.0.1:65422/postgres',
  '',
].join('\n');
try {
  await writeFile(file, contents, { flag: 'wx', mode: 0o600 });
  console.log('Created .env.local for local development. Keep this file private.');
} catch (error) {
  if (error.code !== 'EEXIST') throw error;
  console.log('.env.local already exists; kept its current values.');
}
