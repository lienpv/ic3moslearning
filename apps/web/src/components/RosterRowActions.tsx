import {Button} from './ui/button';
import type {TeacherClass,TeacherStudent} from '../../../../packages/shared/src/teacherCatalog';
import type {RosterAction} from './RosterDialog';
export function ClassRowActions({cls,onAction,canResetPin,onResetPin}:{cls:TeacherClass;onAction:(action:RosterAction)=>void;canResetPin?:boolean;onResetPin?:(cls:TeacherClass)=>void}){
 return <div className="roster-row-actions"><Button size="sm" variant="ghost" aria-label={'Sửa lớp '+cls.name} onClick={()=>onAction({kind:'class.edit',cls})}>Sửa</Button>{onResetPin&&<Button size="sm" variant="ghost" aria-label={'Đặt lại PIN cho lớp '+cls.name} disabled={!canResetPin} onClick={()=>onResetPin(cls)}>Đặt lại PIN</Button>}<Button size="sm" variant="ghost" aria-label={'Xóa lớp '+cls.name} onClick={()=>onAction({kind:'class.delete',cls})}>Xóa</Button></div>;
}
export function StudentRowActions({student,onAction}:{student:TeacherStudent;onAction:(action:RosterAction)=>void}){
 return <div className="roster-row-actions"><Button size="sm" variant="ghost" aria-label={'Sửa học sinh '+student.fullName} onClick={()=>onAction({kind:'student.edit',student})}>Sửa</Button><Button size="sm" variant="ghost" aria-label={'Đặt lại PIN cho '+student.fullName} disabled={student.active===false} onClick={()=>onAction({kind:'student.reset',student})}>Đặt lại PIN</Button><Button size="sm" variant="ghost" aria-label={'Xóa học sinh '+student.fullName} onClick={()=>onAction({kind:'student.delete',student})}>Xóa</Button></div>;
}
