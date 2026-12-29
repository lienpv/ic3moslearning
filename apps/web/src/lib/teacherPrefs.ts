const STORAGE_PREFIX = 'ic3.teacher.prefs.';

function readMap(accountKey: string): Record<string, string> {
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + accountKey);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const result: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (typeof v === 'string') result[k] = v;
    }
    return result;
  } catch {
    return {};
  }
}

export function readTeacherPref(accountKey: string | undefined, key: string): string | null {
  if (!accountKey) return null;
  const map = readMap(accountKey);
  return Object.prototype.hasOwnProperty.call(map, key) ? map[key] : null;
}

export function writeTeacherPref(accountKey: string | undefined, key: string, value: string): void {
  if (!accountKey) return;
  try {
    const map = readMap(accountKey);
    map[key] = value;
    localStorage.setItem(STORAGE_PREFIX + accountKey, JSON.stringify(map));
  } catch {
    // Ignore storage quota or private browsing errors.
  }
}

export function resolveSavedClassId(
  saved: string | null,
  classes: readonly { id: string }[],
  fallback: string,
): string {
  if (saved === '') return '';
  if (saved !== null && classes.some(c => c.id === saved)) return saved;
  return fallback;
}
