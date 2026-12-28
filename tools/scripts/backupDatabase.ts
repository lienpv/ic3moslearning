import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { Pool } from 'pg';

const args = process.argv.slice(2);
const outIdx = args.indexOf('--out');
const dbIdx = args.indexOf('--db-url');
const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
const outDir = path.resolve(outIdx >= 0 && args[outIdx + 1] ? args[outIdx + 1] : `.superpowers/backups/backup-${timestamp}`);
const dbUrl = dbIdx >= 0 && args[dbIdx + 1]
  ? args[dbIdx + 1]
  : process.env.IC3_TEST_DATABASE_URL || process.env.DATABASE_URL || '';

if (!dbUrl) {
  throw Error('Provide --db-url or set IC3_TEST_DATABASE_URL / DATABASE_URL.');
}

const pool = new Pool({ connectionString: dbUrl, max: 2 });
try {
  await fs.mkdir(outDir, { recursive: true });
  const tablesRes = await pool.query<{ tablename: string }>(
    "select tablename from pg_tables where schemaname = 'public' order by tablename"
  );
  const manifest: {
    createdAt: string;
    tableCount: number;
    tables: Record<string, { rows: number; sha256: string; file: string }>;
  } = {
    createdAt: new Date().toISOString(),
    tableCount: tablesRes.rows.length,
    tables: {}
  };

  for (const { tablename } of tablesRes.rows) {
    const safeName = tablename.replace(/[^a-z0-9_]/gi, '');
    if (safeName !== tablename) throw Error('Unexpected table name: ' + tablename);
    const dataRes = await pool.query(`select * from public."${safeName}"`);
    const content = JSON.stringify(dataRes.rows, null, 2);
    const file = `${safeName}.json`;
    await fs.writeFile(path.join(outDir, file), content, 'utf8');
    const sha256 = createHash('sha256').update(content).digest('hex');
    manifest.tables[safeName] = { rows: dataRes.rows.length, sha256, file };
  }

  await fs.writeFile(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2), 'utf8');
  console.log(JSON.stringify({ ok: true, outDir, tableCount: manifest.tableCount }));
} finally {
  await pool.end();
}
