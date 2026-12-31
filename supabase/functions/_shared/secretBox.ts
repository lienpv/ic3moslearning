const enc = new TextEncoder();
const dec = new TextDecoder();

const CIPHERTEXT_RE = /^ic3-aesgcm\$1\$([a-f0-9]{24})\$([a-f0-9]{32,})$/;
const KEY_RE = /^[\x21-\x7e]{10,256}$/;

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}

function unhex(text: string): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(text.length / 2);
  for (let i = 0; i < bytes.length; i++) {
    bytes[i] = parseInt(text.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

async function deriveAesKey(pepper: string): Promise<CryptoKey> {
  if (!pepper || pepper.length < 32) {
    throw Error('SECRET_PEPPER must contain at least 32 characters');
  }
  const hmacKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(pepper),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const rawKey = await crypto.subtle.sign('HMAC', hmacKey, enc.encode('ic3-secret-box:v1:gemini-key'));
  return crypto.subtle.importKey('raw', rawKey, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

export async function encryptSecret(plain: string, pepper: string): Promise<string> {
  const key = await deriveAesKey(pepper);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(plain)));
  return `ic3-aesgcm$1$${hex(iv)}$${hex(encrypted)}`;
}

export async function decryptSecret(encoded: string, pepper: string): Promise<string | null> {
  if (typeof encoded !== 'string') return null;
  const match = CIPHERTEXT_RE.exec(encoded);
  if (!match) return null;
  try {
    const key = await deriveAesKey(pepper);
    const iv = unhex(match[1]);
    const ciphertext = unhex(match[2]);
    const decrypted = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ciphertext);
    const plain = dec.decode(decrypted).trim();
    return plain || null;
  } catch {
    return null;
  }
}

export function maskApiKey(plain: string): string {
  const trimmed = plain.trim();
  if (trimmed.length <= 10) return '••••' + trimmed.slice(-4);
  return trimmed.slice(0, 4) + '••••' + trimmed.slice(-4);
}

export function validateGeminiApiKey(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!KEY_RE.test(trimmed)) return null;
  return trimmed;
}
