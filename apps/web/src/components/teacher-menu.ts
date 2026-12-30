import {LayoutDashboard,School,UserCog,Users,Clock3,CalendarDays,CalendarPlus,GraduationCap,FolderOpen,BookOpen,ClipboardCheck,ClipboardList,TableProperties,MonitorCheck,Sparkles,CalendarRange,ChartNoAxesCombined,Settings,KeyRound,ShieldCheck,Database} from 'lucide-react';
export const teacherNavigation = [
 {id:'overview',title:'TỔNG QUAN',items:[{path:'/giao-vien',title:'Bảng điều khiển',icon:LayoutDashboard}]},
 {id:'catalog',title:'DANH MỤC',items:[{path:'/giao-vien/truong-trung-tam',title:'Trường/Trung tâm',icon:School},{path:'/giao-vien/giao-vien',title:'Giáo viên',icon:UserCog},{path:'/giao-vien/lop-hoc',title:'Lớp học',icon:School},{path:'/giao-vien/hoc-sinh',title:'Học sinh',icon:Users}]},
 {id:'schedule',title:'LỊCH BIỂU',items:[{path:'/giao-vien/gio-ra-vao',title:'Khung giờ học',icon:Clock3},{path:'/giao-vien/thoi-khoa-bieu',title:'Thời khóa biểu',icon:CalendarDays},{path:'/giao-vien/lich-hoc-bu',title:'Lịch học bù',icon:CalendarPlus,blank:true}]},
 {id:'questions',title:'NGÂN HÀNG ĐỀ',items:[{path:'/giao-vien/chuong-trinh',title:'Chương trình/Môn học',icon:GraduationCap},{path:'/giao-vien/chu-de',title:'Chủ đề',icon:FolderOpen},{path:'/giao-vien/bo-de',title:'Bộ đề',icon:BookOpen}]},
 {id:'teaching',title:'HOẠT ĐỘNG GIẢNG DẠY',items:[{path:'/giao-vien/diem-danh',title:'Điểm danh',icon:ClipboardCheck},{path:'/giao-vien/giao-bai',title:'Giao bài',icon:ClipboardList},{path:'/giao-vien/ket-qua',title:'Theo dõi kết quả',icon:TableProperties},{path:'/giao-vien/che-do-thi',title:'Chế độ thi/Ôn tập',icon:MonitorCheck},{path:'/giao-vien/ai-tich-hop',title:'AI & Tích hợp',icon:Sparkles}]},
 {id:'reports',title:'THỐNG KÊ - BÁO CÁO',items:[{path:'/giao-vien/thong-ke/so-tiet-day',title:'Số tiết dạy',icon:CalendarRange},{path:'/giao-vien/thong-ke/so-luong-hoc-sinh',title:'Số lượng học sinh',icon:ChartNoAxesCombined}]},
 {id:'system',title:'HỆ THỐNG',items:[{path:'/giao-vien/cau-hinh',title:'Cấu hình chung',icon:Settings},{path:'/giao-vien/dang-nhap',title:'Đăng nhập',icon:KeyRound},{path:'/giao-vien/phan-quyen',title:'Phân quyền',icon:ShieldCheck},{path:'/giao-vien/co-so-du-lieu',title:'Cơ sở dữ liệu',icon:Database,adminOnly:true}]}
];
export function teacherMenuItem(path:string){
 return teacherNavigation.flatMap(group=>group.items).find(item=>path===item.path||(item.path!=='/giao-vien'&&path.startsWith(item.path+'/')));
}
