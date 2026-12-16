import {expect,it} from 'vitest';
import {readBootstrapUsers,requireInitialPassword} from '../../../tools/scripts/bootstrapAccount';
const initial={username:'lienpv',must_change_password:true};
it('reads the exact CLI account result and permits an account awaiting its first password change',()=>{
 const users=readBootstrapUsers({boundary:'diagnostic',rows:[initial],warning:'metadata'});
 expect(users).toEqual([initial]);expect(()=>requireInitialPassword(users,'lienpv')).not.toThrow();
});
it('fails closed on missing rows or malformed account data instead of assuming an empty database',()=>{
 for(const result of [null,{}, {error:{message:'unavailable'}},{rows:{}},{rows:[{username:'lienpv',must_change_password:'false'}]},{rows:[null]}]){
  expect(()=>readBootstrapUsers(result)).toThrow('Không đọc được trạng thái tài khoản');
 }
});
it('distinguishes a missing username from a password already changed',()=>{
 expect(()=>requireInitialPassword([],'lienpv')).toThrow('Không tìm thấy tài khoản');
 expect(()=>requireInitialPassword([{...initial,must_change_password:false}],'lienpv')).toThrow('Mật khẩu đã được đổi');
});
