import {it,expect} from 'vitest';
import {assertIsolatedTestDatabase} from './helpers/testDb';
it('allows only the dedicated loopback integration DB and rejects remote/query overrides',()=>{
 expect(()=>assertIsolatedTestDatabase('postgresql://u:p@127.0.0.1:65425/postgres')).not.toThrow();
 for(const url of ['postgresql://u:p@db.example.com:65425/postgres','postgresql://u:p@127.0.0.1:65422/postgres','postgresql://u:p@127.0.0.1:65425/real','postgresql://u:p@127.0.0.1:65425/postgres?host=remote'])expect(()=>assertIsolatedTestDatabase(url)).toThrow();
});