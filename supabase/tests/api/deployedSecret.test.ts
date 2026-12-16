import {it,expect} from 'vitest';import {readDeployedSecretDigest} from '../../../tools/scripts/deployedSecret';
it('supports the CLI secret metadata value digest and explicit digest form without accepting plaintext',()=>{
 const digest='ab'.repeat(32);expect(readDeployedSecretDigest({secrets:[{name:'SECRET_PEPPER',value:digest}]},'SECRET_PEPPER')).toBe(digest);expect(readDeployedSecretDigest([{name:'SECRET_PEPPER',digest}],'SECRET_PEPPER')).toBe(digest);
});
it('fails closed on missing/malformed metadata',()=>{for(const value of [null,{},[],{secrets:[{name:'SECRET_PEPPER',value:'plain-value'}]}])expect(()=>readDeployedSecretDigest(value,'SECRET_PEPPER')).toThrow();});
