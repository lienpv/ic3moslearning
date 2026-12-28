export function logSkip(reason: string, ctx: Record<string, unknown> = {}): void {
  const safe: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(ctx)) {
    if (/token|password|pin|secret|pepper|key/i.test(key)) continue;
    safe[key] = value;
  }
  console.warn(JSON.stringify({ level: 'warn', event: 'skip', reason, at: new Date().toISOString(), ...safe }));
}
