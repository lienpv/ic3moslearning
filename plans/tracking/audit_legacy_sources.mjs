import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

// Read local source only: never execute Apps Script or contact Google/Firebase.
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const base = path.join(root, 'legacy/apps-script');
const entries = [];
for (const project of ['student', 'teacher']) {
  for (const name of (await fs.readdir(path.join(base, project))).sort()) {
    if (!/\.(gs|html|json)$/.test(name)) continue;
    const relative = `legacy/apps-script/${project}/${name}`;
    const bytes = await fs.readFile(path.join(root, relative));
    const code = bytes.toString('utf8').replace(/^\uFEFF/, '');
    if (name.endsWith('.gs')) new vm.Script(code, { filename: relative });
    if (name.endsWith('.json')) JSON.parse(code);
    const functions = name.endsWith('.gs')
      ? [...code.matchAll(/^function\s+(\w+)\s*\(/gm)].map(m => m[1]) : [];
    entries.push({ path: relative, bytes: bytes.length, sha256: crypto.createHash('sha256').update(bytes).digest('hex'),
      lines: code.split(/\r?\n/).length,
      check: name.endsWith('.gs') ? 'JavaScript syntax parsed; not executed' : name.endsWith('.json') ? 'JSON parsed' : 'Inventoried; not browser-tested',
      ...(functions.length ? { functions } : {}) });
  }
}
const byPath = new Map(entries.map(e => [e.path, e]));
const identicalSharedFiles = ['Fb.gs', 'Quiz.gs'].map(name => ({ name,
  identical: byPath.get(`legacy/apps-script/student/${name}`)?.sha256 === byPath.get(`legacy/apps-script/teacher/${name}`)?.sha256 }));
const teacherFunctions = new Set(entries.filter(e => e.path.includes('/teacher/')).flatMap(e => e.functions || []));
const studentFunctions = new Set(entries.filter(e => e.path.includes('/student/')).flatMap(e => e.functions || []));
const result = { inspectedAt: new Date().toISOString(), source: 'Files supplied by project owner on 2026-12-15',
  limitations: ['No live Firestore/Form/Sheet records read', 'No deployment version verified', 'Syntax checks do not validate Google service calls'],
  files: entries, identicalSharedFiles,
  exporterDependencies: Object.fromEntries(['quizRaw', 'keyOf', 'quizBuild', 'apiGet', 'fbQuery'].map(name => [name,
    { student: studentFunctions.has(name), teacher: teacherFunctions.has(name) }])) };
await fs.writeFile(path.join(root, 'plans/reviews/CB-01-source-inventory.json'), JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify({ files: entries.length, gasParsed: entries.filter(e => e.path.endsWith('.gs')).length,
  jsonParsed: entries.filter(e => e.path.endsWith('.json')).length, identicalSharedFiles,
  exporterDependencies: result.exporterDependencies }));
