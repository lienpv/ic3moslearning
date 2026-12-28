import{it,expect}from'vitest';
import{createRpcDb}from'../../functions/_shared/db';
it('preserves safe exam codes through the hosted RPC adapter',async()=>{
 for(const code of ['EXAM_LOCKED','EXAM_CLOSED','EXAM_ATTEMPT_CANCELLED','EXAM_ATTEMPT_EXPIRED','EXAM_ATTEMPT_FINISHED']){
  const db=createRpcDb('https://example.supabase.co','fixture-key',async()=>Response.json({message:code},{status:400}));
  await expect(db.rpc('exam_student_redo',{})).rejects.toThrow(code);
 }
});
