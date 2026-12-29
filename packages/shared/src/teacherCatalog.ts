export interface TeacherClass {
  id: string;
  name: string;
  grade: number;
  note: string;
  locked: boolean;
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
  currentSchoolId: string;
  schools: SchoolRecord[];
}

export interface TeacherUserRecord {
  id: string;
  username: string;
  displayName: string;
  role: 'admin' | 'teacher';
  active: boolean;
  mustChangePassword: boolean;
  schoolId: string;
  schoolIds: string[];
  classes: number;
  hasHistory: boolean;
}

export interface TeacherUsersResponse {
  currentUserId: string;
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
