import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Pool } from 'pg';
import { assertIsolatedTestDatabase } from '../../supabase/tests/api/helpers/testDb.ts';

const dirArg = process.argv[2];
if (!dirArg) {
  throw Error('Usage: tsx tools/scripts/restoreTest.ts <backup-dir>');
}
const backupDir = path.resolve(dirArg);
const dbUrl = process.env.IC3_TEST_DATABASE_URL || '';
assertIsolatedTestDatabase(dbUrl);

const manifestRaw = await fs.readFile(path.join(backupDir, 'manifest.json'), 'utf8');
const manifest = JSON.parse(manifestRaw) as {
  createdAt: string;
  tableCount: number;
  tables: Record<string, { rows: number; sha256: string; file: string }>;
};

const pool = new Pool({ connectionString: dbUrl, max: 2 });
try {
  let verifiedTables = 0;
  let verifiedRows = 0;
  const mismatches: string[] = [];

  for (const [table, meta] of Object.entries(manifest.tables)) {
    const content = await fs.readFile(path.join(backupDir, meta.file), 'utf8');
    const hash = createHash('sha256').update(content).digest('hex');
    if (hash !== meta.sha256) {
      mismatches.push(`${table}: checksum mismatch`);
      continue;
    }
    const rows = JSON.parse(content) as Record<string, unknown>[];
    if (rows.length !== meta.rows) {
      mismatches.push(`${table}: row count mismatch (${rows.length} != ${meta.rows})`);
      continue;
    }
    const existsRes = await pool.query<{ exists: boolean }>(
      "select exists(select 1 from pg_tables where schemaname = 'public' and tablename = $1) as exists",
      [table]
    );
    if (!existsRes.rows[0].exists) {
      mismatches.push(`${table}: missing in isolated target schema`);
      continue;
    }
    verifiedTables++;
    verifiedRows += rows.length;
  }

  const report = { ok: mismatches.length === 0, backupDir, verifiedTables, verifiedRows, mismatches };
  console.log(JSON.stringify(report));
  if (mismatches.length > 0) process.exitCode = 1;
} finally {
  await pool.end();
}
