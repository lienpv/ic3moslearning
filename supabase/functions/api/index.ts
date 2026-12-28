import { createApi } from './app.ts';
import { createRpcDb } from '../_shared/db.ts';

const config = {
  supabaseUrl: Deno.env.get('SUPABASE_URL')!,
  serviceRoleKey: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  appOrigin: Deno.env.get('APP_ORIGIN')!,
  secretPepper: Deno.env.get('SECRET_PEPPER')!,
  googleFormsClientId: Deno.env.get('GOOGLE_FORMS_CLIENT_ID'),
  geminiKey: Deno.env.get('GEMINI_API_KEY'),
  geminiModel: Deno.env.get('GEMINI_MODEL'),
  geminiThink: Deno.env.get('GEMINI_THINK'),
  aiMinIntervalMs: Number(Deno.env.get('AI_MIN_INTERVAL_MS') || '13000'),
  aiDailyLimit: Number(Deno.env.get('AI_DAILY_LIMIT') || '18'),
  aiWorkerSecret: Deno.env.get('AI_WORKER_SECRET')
};

if (!config.appOrigin || !config.secretPepper) throw Error('Missing API environment configuration');
const app = createApi({ db: createRpcDb(config.supabaseUrl, config.serviceRoleKey), config });

Deno.serve(request => {
  const url = new URL(request.url);
  url.pathname = url.pathname.replace(/^\/(?:functions\/v1\/)?api(?=\/api(?:\/|$))/, '');
  return app.fetch(new Request(url, request));
});
