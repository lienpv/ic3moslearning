export type StudentLoginMode = 'attendance' | 'pin' | 'free';
export type UserRole = 'admin' | 'manager' | 'teacher';
export type PermissionKey =
  | 'manage_schools'
  | 'manage_teachers'
  | 'manage_classes'
  | 'manage_login'
  | 'manage_bank'
  | 'view_reports';
export type UserPermissions = Partial<Record<PermissionKey, boolean>>;

export const PERMISSION_DEFINITIONS: {
  key: PermissionKey;
  label: string;
  description: string;
}[] = [
  {
    key: 'manage_schools',
    label: 'Quản lý Trường/Trung tâm',
    description: 'Thêm, sửa, xóa trường học và chi nhánh.',
  },
  {
    key: 'manage_teachers',
    label: 'Quản lý Giáo viên',
    description: 'Thêm, sửa hồ sơ, cấp lại mật khẩu và xóa giáo viên trong phạm vi trường.',
  },
  {
    key: 'manage_classes',
    label: 'Quản lý Lớp học & Học sinh',
    description: 'Quản lý lớp và danh sách học sinh trong các trường được phân công.',
  },
  {
    key: 'manage_login',
    label: 'Quản lý chế độ Đăng nhập HS',
    description: 'Chuyển chế độ Điểm danh / Mã PIN / Tự do cho học sinh.',
  },
  {
    key: 'manage_bank',
    label: 'Quản lý Ngân hàng đề chung',
    description: 'Quản lý chương trình, chủ đề và bộ đề phạm vi trường/chung.',
  },
  {
    key: 'view_reports',
    label: 'Xem Thống kê – Báo cáo toàn trường',
    description: 'Xem thống kê số tiết dạy và số lượng học sinh của các lớp.',
  },
];

export function defaultPermissionsForRole(role: UserRole): Record<PermissionKey, boolean> {
  if (role === 'admin') {
    return {
      manage_schools: true,
      manage_teachers: true,
      manage_classes: true,
      manage_login: true,
      manage_bank: true,
      view_reports: true,
    };
  }
  if (role === 'manager') {
    return {
      manage_schools: false,
      manage_teachers: true,
      manage_classes: true,
      manage_login: true,
      manage_bank: true,
      view_reports: true,
    };
  }
  return {
    manage_schools: false,
    manage_teachers: false,
    manage_classes: false,
    manage_login: true,
    manage_bank: false,
    view_reports: false,
  };
}

export function effectivePermissions(
  role: UserRole | undefined,
  overrides?: UserPermissions | null,
): Record<PermissionKey, boolean> {
  const safeRole: UserRole = role === 'admin' || role === 'manager' ? role : 'teacher';
  const base = defaultPermissionsForRole(safeRole);
  if (safeRole === 'admin' || !overrides) return base;
  for (const def of PERMISSION_DEFINITIONS) {
    if (typeof overrides[def.key] === 'boolean') {
      base[def.key] = overrides[def.key] as boolean;
    }
  }
  return base;
}

export function hasPermission(
  user: { role?: UserRole; permissions?: UserPermissions | null } | null | undefined,
  perm: PermissionKey,
): boolean {
  if (!user) return false;
  return effectivePermissions(user.role, user.permissions)[perm];
}

export function roleLabel(role: UserRole | undefined): string {
  if (role === 'admin') return 'Admin';
  if (role === 'manager') return 'Manager';
  return 'Giáo viên';
}

export function resolveLoginMode(
  cls: Pick<TeacherClass, 'locked' | 'loginMode'>,
): StudentLoginMode {
  if (cls.loginMode === 'attendance' || cls.loginMode === 'pin' || cls.loginMode === 'free') {
    return cls.loginMode;
  }
  return cls.locked ? 'attendance' : 'pin';
}

export function loginModeLabel(mode: StudentLoginMode): string {
  if (mode === 'pin') return 'Theo mã PIN';
  if (mode === 'free') return 'Tự do';
  return 'Theo Điểm danh';
}

export interface TeacherClass {
  id: string;
  name: string;
  grade: number;
  note: string;
  locked: boolean;
  loginMode?: StudentLoginMode;
  students: number;
  schoolId?: string;
  schoolName?: string;
  parentSchoolId?: string | null;
  parentSchoolName?: string | null;
  schoolLabel?: string;
  teacherId?: string;
  teacherName?: string;
}

export interface TeacherStudent {
  id: string;
  classId: string;
  externalId: string | null;
  fullName: string;
  birthDate?: string | null;
  note: string;
  active?: boolean;
}

export interface TeacherTopic {
  id: string;
  externalId: string | null;
  grade: number;
  subject: string;
  title: string;
  kind: 'shared' | 'teacher';
  formId: string | null;
  ready: boolean;
  questions: number;
  programId?: string;
  subjectId?: string;
  programTitle?: string;
  ownerId?: string | null;
  effectiveScope?: 'private' | 'school' | 'system';
  effectiveSchoolId?: string | null;
  version?: number;
  canEdit?: boolean;
  canShare?: boolean;
}

export interface TeacherCatalog {
  actorId?: string;
  classes: TeacherClass[];
  students: TeacherStudent[];
  topics: TeacherTopic[];
}

export interface SchoolRecord {
  id: string;
  parentId?: string | null;
  parentName?: string | null;
  name: string;
  code: string | null;
  address: string;
  phone: string;
  note: string;
  aiEnabled: boolean;
  examEnabled: boolean;
  assigned?: boolean;
  teachers: number;
  classes: number;
  students: number;
  branchCount?: number;
  createdAt: string;
}

export interface SchoolsResponse {
  canManage: boolean;
  canAddTeacher?: boolean;
  currentSchoolId: string;
  schools: SchoolRecord[];
}

export interface TeacherUserRecord {
  id: string;
  username: string;
  displayName: string;
  phone?: string;
  note?: string;
  role: UserRole;
  permissions?: UserPermissions;
  active: boolean;
  mustChangePassword: boolean;
  schoolId: string;
  schoolIds: string[];
  classes: number;
  hasHistory: boolean;
}

export interface TeacherUsersResponse {
  currentUserId: string;
  canManagePermissions?: boolean;
  canManageTeachers?: boolean;
  users: TeacherUserRecord[];
}

export interface SchoolTreeRow extends SchoolRecord {
  isBranch: boolean;
  totalTeachers: number;
  totalClasses: number;
  totalStudents: number;
  branchCount: number;
}

export function formatSchoolLabel(
  school: Pick<SchoolRecord, 'name' | 'parentName'>,
): string {
  return school.parentName ? `${school.parentName} — ${school.name}` : school.name;
}

export function buildSchoolTree(schools: readonly SchoolRecord[]): SchoolTreeRow[] {
  const byId = new Map(schools.map(s => [s.id, s]));
  const childrenByParent = new Map<string, SchoolRecord[]>();
  const roots: SchoolRecord[] = [];

  for (const s of schools) {
    if (s.parentId && byId.has(s.parentId)) {
      const list = childrenByParent.get(s.parentId) ?? [];
      list.push(s);
      childrenByParent.set(s.parentId, list);
    } else {
      roots.push(s);
    }
  }

  const byName = (a: SchoolRecord, b: SchoolRecord) =>
    a.name.localeCompare(b.name, 'vi', { numeric: true, sensitivity: 'base' });

  roots.sort(byName);
  const rows: SchoolTreeRow[] = [];

  for (const root of roots) {
    const branches = (childrenByParent.get(root.id) ?? []).sort(byName);
    const branchCount = Math.max(root.branchCount ?? 0, branches.length);
    const totalClasses = root.classes + branches.reduce((sum, b) => sum + b.classes, 0);
    const totalStudents = root.students + branches.reduce((sum, b) => sum + b.students, 0);
    const totalTeachers = Math.max(
      root.teachers,
      ...branches.map(b => b.teachers),
    );
    rows.push({
      ...root,
      isBranch: false,
      branchCount,
      totalClasses,
      totalStudents,
      totalTeachers,
    });
    for (const branch of branches) {
      rows.push({
        ...branch,
        parentName: branch.parentName || root.name,
        isBranch: true,
        branchCount: 0,
        totalClasses: branch.classes,
        totalStudents: branch.students,
        totalTeachers: branch.teachers,
      });
    }
  }

  return rows;
}

export function formatClassOptionLabel(
  cls: Pick<TeacherClass, 'name' | 'schoolId' | 'schoolName' | 'schoolLabel'>,
  classes: readonly Pick<TeacherClass, 'schoolId'>[],
): string {
  const schoolCount = new Set(classes.map(c => c.schoolId).filter(Boolean)).size;
  if (schoolCount <= 1) return cls.name;
  const label = cls.schoolLabel || cls.schoolName;
  return label ? `${cls.name} — ${label}` : cls.name;
}
