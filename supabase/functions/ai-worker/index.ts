import { createRpcDb } from '../_shared/db.ts';
import { processOneAiJob } from '../api/ai/jobs.ts';

const config = {
  supabaseUrl: Deno.env.get('SUPABASE_URL')!,
  serviceRoleKey: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  appOrigin: Deno.env.get('APP_ORIGIN') || '',
  secretPepper: Deno.env.get('SECRET_PEPPER') || '',
  geminiKey: Deno.env.get('GEMINI_API_KEY'),
  geminiModel: Deno.env.get('GEMINI_MODEL'),
  geminiThink: Deno.env.get('GEMINI_THINK'),
  aiMinIntervalMs: Number(Deno.env.get('AI_MIN_INTERVAL_MS') || '13000'),
  aiDailyLimit: Number(Deno.env.get('AI_DAILY_LIMIT') || '18'),
  aiWorkerSecret: Deno.env.get('AI_WORKER_SECRET')
};

const db = createRpcDb(config.supabaseUrl, config.serviceRoleKey);

Deno.serve(async request => {
  if (request.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method Not Allowed' }), { status: 405, headers: { 'Content-Type': 'application/json' } });
  }
  const secret = request.headers.get('X-Worker-Secret') || '';
  if (!config.aiWorkerSecret || secret !== config.aiWorkerSecret) {
    return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401, headers: { 'Content-Type': 'application/json' } });
  }
  const result = await processOneAiJob({ db, config });
  return new Response(JSON.stringify(result), { status: 200, headers: { 'Content-Type': 'application/json' } });
});
