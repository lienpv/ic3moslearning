import { describe, expect, it } from 'vitest';
import {
  buildSchoolTree,
  formatClassOptionLabel,
  type SchoolRecord,
} from '../src/teacherCatalog';
import { autoClassForSchools } from '../src/timetable';

const baseSchool = (overrides: Partial<SchoolRecord>): SchoolRecord => ({
  id: 's',
  name: 'School',
  code: null,
  address: '',
  phone: '',
  note: '',
  aiEnabled: false,
  examEnabled: false,
  teachers: 0,
  classes: 0,
  students: 0,
  createdAt: '2026-12-01T00:00:00Z',
  ...overrides,
});

describe('multi-school helpers', () => {
  it('builds a parent-branch tree with rolled-up totals', () => {
    const rows = buildSchoolTree([
      baseSchool({ id: 'b1', parentId: 'p1', name: 'Cơ sở 2', classes: 2, students: 50, teachers: 1 }),
      baseSchool({ id: 'p1', name: 'TH Lê Lợi', classes: 3, students: 90, teachers: 2 }),
      baseSchool({ id: 'p2', name: 'TH Nguyễn Huệ', classes: 1, students: 30, teachers: 1 }),
    ]);
    expect(rows.map(r => [r.id, r.isBranch])).toEqual([
      ['p1', false],
      ['b1', true],
      ['p2', false],
    ]);
    expect(rows[0].totalClasses).toBe(5);
    expect(rows[0].totalStudents).toBe(140);
    expect(rows[0].branchCount).toBe(1);
    expect(rows[1].parentName).toBe('TH Lê Lợi');
  });

  it('appends school label to class option only when multiple schools exist', () => {
    const oneSchool = [{ id: 'c1', name: '4.1', schoolId: 's1', schoolLabel: 'TH A' }];
    expect(formatClassOptionLabel(oneSchool[0], oneSchool)).toBe('4.1');

    const twoSchools = [
      { id: 'c1', name: '4.1', schoolId: 's1', schoolLabel: 'TH A' },
      { id: 'c2', name: '4.1', schoolId: 's2', schoolLabel: 'TH B — CS2' },
    ];
    expect(formatClassOptionLabel(twoSchools[1], twoSchools)).toBe('4.1 — TH B — CS2');
  });

  it('auto-selects class using per-school period times', () => {
    // 2026-12-29 is Tuesday (weekday 2). 08:15 VN = 01:15 UTC.
    const now = new Date('2026-12-29T01:15:00Z');
    const versions = [
      {
        name: 'HK1',
        from: '2026-09-01',
        cells: {
          '1': ['', '', '', '', '', '', '', ''],
          '2': ['4.1 — TH B', '', '', '', '', '', '', ''],
          '3': ['', '', '', '', '', '', '', ''],
          '4': ['', '', '', '', '', '', '', ''],
          '5': ['', '', '', '', '', '', '', ''],
        },
      },
    ];
    const classes = [
      { id: 'c1', name: '4.1', schoolId: 's1', schoolLabel: 'TH A' },
      { id: 'c2', name: '4.1', schoolId: 's2', schoolLabel: 'TH B' },
    ];
    const match = autoClassForSchools(
      versions,
      ['07:00-07:35', '', '', '', '', '', '', ''],
      { s2: ['08:00-08:40', '', '', '', '', '', '', ''] },
      classes,
      now,
    );
    expect(match?.id).toBe('c2');
  });
});
