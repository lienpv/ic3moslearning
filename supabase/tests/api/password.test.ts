import { it, expect } from 'vitest';
import { hashSecret, verifySecret } from '../../functions/_shared/password.ts';
const pepper='local-test-pepper-not-production-'.repeat(2);
it('uses independently salted PBKDF2 and preserves the leading zero in a PIN',async()=>{
 const first=await hashSecret('0012',pepper),second=await hashSecret('0012',pepper);
 expect(first).toMatch(/^ic3-pbkdf2\$1\$600000\$[a-f0-9]{32}\$[a-f0-9]{64}$/);expect(first).not.toBe(second);
 expect(await verifySecret('0012',first,pepper)).toBe(true);expect(await verifySecret('12',first,pepper)).toBe(false);
 expect(await verifySecret('0012',first,pepper+'different')).toBe(false);
});
it('fails closed on malformed or attacker-selected work factors',async()=>{
 expect(await verifySecret('anything','ic3-pbkdf2$1$99999999999$00$00',pepper)).toBe(false);
 expect(await verifySecret('anything','bad-format',pepper)).toBe(false);
});
it('refuses to hash with an absent or weak environment pepper',async()=>{
 await expect(hashSecret('0012','')).rejects.toThrow();
});
