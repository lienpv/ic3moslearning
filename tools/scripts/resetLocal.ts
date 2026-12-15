import { execFileSync } from 'node:child_process';
import { assertLocalDatabase } from '../../supabase/tests/api/helpers/testDb.ts';
try { process.loadEnvFile('.env.local'); } catch {}
assertLocalDatabase(process.env.DATABASE_URL || '');
const npmCli=process.env.npm_execpath;
if(!npmCli)throw Error('Run this command through npm run migrate:local');
// This script deliberately cannot accept --linked, --db-url or extra CLI args.
execFileSync(process.execPath,[npmCli,'exec','--','supabase','db','reset','--local','--yes'],{stdio:'inherit'});
