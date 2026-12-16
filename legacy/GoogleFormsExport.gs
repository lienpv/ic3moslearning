/**
 * IC3 Forms source export v1. Add this as a NEW file in the OLD TEACHER project.
 * Reads Forms/Firestore metadata only. Writes a private export folder in your Drive.
 * Does not change Forms, student records, source caches, settings or sharing.
 * Requires the existing teacher helpers: apiGet(fid), fbGetDoc(path).
 */
var IC3_EXPORT_ONLY_IDS = []; // Optional topic IDs for the first sample; [] = all topics.
var IC3_EXPORT_EXTRA_FORMS = []; // Optional [{id,khoi,cd,t,fid,type}] not yet in the old topic list.
var IC3_EXPORT_SOURCE_SHEET_ID = ''; // Optional Sheet ID with Topic and Students tabs; blank uses old Firestore metadata.
var IC3_EXPORT_VERSION = 'ic3-forms-source/1';
var IC3_EXPORT_POINTER = 'IC3_FORMS_EXPORT_V1';

function IC3ExportFormsStart() {
  return ic3xLocked_(function () {
    var previous = ic3xLoad_();
    if (previous && previous.state.status === 'RUNNING') throw new Error('EXPORT_ALREADY_RUNNING: chạy IC3ExportFormsContinue để tiếp tục.');
    var source = ic3xSource_(), topics = source.topics;
    if (!topics.length) throw new Error('NO_TOPICS: chưa có danh mục bộ đề để xuất.');
    var ids = {};
    topics.forEach(function (t) {
      if (!t || !t.id || !/^[A-Za-z0-9_-]{10,}$/.test(String(t.fid || '')) || ids[String(t.id)]) throw new Error('INVALID_TOPIC: kiểm tra mã đề và ID tài liệu Forms.');
      ids[String(t.id)] = true;
    });
    var runId = Utilities.getUuid(), folder = DriveApp.createFolder('IC3-Forms-Export-' + runId);
    var state = {schemaVersion: IC3_EXPORT_VERSION, runId: runId, startedAt: new Date().toISOString(), timezone: 'Asia/Ho_Chi_Minh', status: 'RUNNING',
      folderId: folder.getId(), assetsFolderId: folder.createFolder('assets').getId(), sourceHash: ic3xHash_(ic3xCanonical_(source)),
      topics: topics, formIndex: 0, verifyIndex: 0, stage: 'forms', current: null, completed: [], warnings: [], files: [],
      sourceFingerprint: {scope: 'exporter version and critical reader helpers; not the whole deployed project',
        exporter: IC3_EXPORT_VERSION, readersSha256: ic3xHash_(String(apiGet) + '\n' + String(fbGetDoc) + '\n' + String(ic3xSource_))}};
    ic3xWrite_(folder, 'source-meta.json', {version: source.version, topics: source.topics, students: source.students || null}, state);
    var stateFile = folder.createFile('state.json', JSON.stringify(state), 'application/json');
    PropertiesService.getScriptProperties().setProperty(IC3_EXPORT_POINTER, JSON.stringify({folderId: folder.getId(), stateFileId: stateFile.getId()}));
    ic3xSave_(stateFile, state);
    return ic3xStatus_(state);
  });
}

// Each run is bounded by 12 operations / 90 seconds. Run again until DONE.
function IC3ExportFormsContinue() {
  return ic3xLocked_(function () {
    var loaded = ic3xLoad_();
    if (!loaded) throw new Error('NO_EXPORT: chạy IC3ExportFormsStart trước.');
    var state = loaded.state, stateFile = loaded.file;
    if (state.status !== 'RUNNING') {
      // A previous invocation may have persisted state but failed before writing its manifest.
      ic3xSave_(stateFile, state); return ic3xStatus_(state);
    }
    if (state.sourceHash !== ic3xHash_(ic3xCanonical_(ic3xSource_()))) {
      state.status = 'STALE'; state.warnings.push({code: 'SOURCE_CHANGED'}); ic3xSave_(stateFile, state);
      throw new Error('SOURCE_CHANGED: danh mục/phiên bản nguồn đã đổi; chạy IC3ExportFormsStart để tạo phiên mới.');
    }
    var until = Date.now() + 90000;
    for (var operation = 0; operation < 12 && Date.now() < until && state.status === 'RUNNING'; operation++) {
      try { ic3xStep_(state); } catch (error) {
        if (String(error.message).indexOf('FORM_CHANGED') === 0) {
          state.status = 'STALE'; state.warnings.push({code: 'FORM_CHANGED', index: state.formIndex});
        }
        ic3xSave_(stateFile, state); throw error;
      }
      ic3xSave_(stateFile, state);
    }
    // Check metadata once more even when this invocation just completed the run.
    if (state.sourceHash !== ic3xHash_(ic3xCanonical_(ic3xSource_()))) {
      state.status = 'STALE'; state.warnings.push({code: 'SOURCE_CHANGED'}); ic3xSave_(stateFile, state);
      throw new Error('SOURCE_CHANGED: nguồn đổi trong lúc xuất; cần tạo phiên mới.');
    }
    return ic3xStatus_(state);
  });
}

function IC3ExportFormsStatus() {
  var loaded = ic3xLoad_();
  if (!loaded) throw new Error('NO_EXPORT');
  return ic3xStatus_(loaded.state);
}

function ic3xStep_(state) {
  var folder = DriveApp.getFolderById(state.folderId);
  if (state.stage === 'verify') {
    if (state.verifyIndex < state.completed.length) {
      var saved = state.completed[state.verifyIndex], current = apiGet(saved.formId);
      if (!current.revisionId || current.revisionId !== saved.revisionId) throw new Error('FORM_CHANGED: tài liệu Forms đổi trong lúc xuất; cần tạo phiên mới.');
      state.verifyIndex++; return;
    }
    state.status = state.warnings.length ? 'DONE_WITH_WARNINGS' : 'DONE'; state.finishedAt = new Date().toISOString();
    return;
  }
  if (state.formIndex >= state.topics.length) { state.stage = 'verify'; return; }
  if (!state.current) {
    var topic = state.topics[state.formIndex], api = apiGet(topic.fid);
    if (!api || api.formId !== String(topic.fid) || !api.revisionId || !Array.isArray(api.items)) throw new Error('FORM_READ_FAILED: chưa đọc đủ tài liệu Forms. Không bỏ qua bộ đề; kiểm tra quyền và chạy tiếp.');
    var nativeItems = FormApp.openById(topic.fid).getItems(), assets = [], uris = {};
    var layout = nativeItems.map(function (item, index) {
      if (item.getType() == FormApp.ItemType.IMAGE) assets.push({kind: 'layout', itemId: String(item.getId()), position: index, status: 'pending'});
      return {id: String(item.getId()), title: item.getTitle(), type: String(item.getType()), position: index};
    });
    // Keep the complete API document, including unsupported questions and original answer keys.
    (function walk(value) {
      if (!value || typeof value !== 'object') return;
      Object.keys(value).forEach(function (key) {
        if (key === 'contentUri' && typeof value[key] === 'string' && !uris[value[key]]) { uris[value[key]] = true; assets.push({kind: 'uri', uri: value[key], status: 'pending'}); }
        else if (value[key] && typeof value[key] === 'object') walk(value[key]);
      });
    })(api.items);
    var name = 'form-' + ('0000' + (state.formIndex + 1)).slice(-4) + '.json';
    var document = {schemaVersion: IC3_EXPORT_VERSION, topic: topic, capturedAt: new Date().toISOString(), form: api, layout: layout, assets: assets};
    var record = ic3xWrite_(folder, name, document, state);
    state.current = {fileId: record.id, name: name, document: document, assetIndex: 0};
    return;
  }
  var job = state.current, doc = job.document;
  if (job.assetIndex < doc.assets.length) {
    var asset = doc.assets[job.assetIndex];
    try {
      var blob;
      if (asset.kind === 'layout') blob = FormApp.openById(doc.topic.fid).getItemById(Number(asset.itemId)).asImageItem().getImage();
      else {
        // No OAuth token is attached to an arbitrary URI; Google image URLs are fetched without credentials.
        if (!/^https:\/\/([A-Za-z0-9-]+\.)*(googleusercontent\.com|ggpht\.com|gstatic\.com)\//i.test(asset.uri)) throw new Error('IMAGE_HOST_UNSUPPORTED');
        var response = UrlFetchApp.fetch(asset.uri, {muteHttpExceptions: true, followRedirects: false});
        if (response.getResponseCode() !== 200) throw new Error('IMAGE_READ_FAILED');
        blob = response.getBlob();
      }
      var mime = blob.getContentType();
      if (!/^image\/(png|jpeg|gif|webp|bmp)$/i.test(mime)) throw new Error('IMAGE_TYPE_UNSUPPORTED');
      var bytes = blob.getBytes();if (bytes.length > 10 * 1024 * 1024) throw new Error('IMAGE_TOO_LARGE');
      var uri = 'data:' + mime + ';base64,' + Utilities.base64Encode(bytes), sha = ic3xHash_(uri);
      var imageFile = ic3xWrite_(DriveApp.getFolderById(state.assetsFolderId), sha + '.json', {mime: mime, data: uri}, state, 'assets/');
      asset.status = 'ok'; asset.file = 'assets/' + imageFile.name; asset.sha256 = imageFile.sha256;
    } catch (error) {
      asset.status = 'failed'; asset.error = 'IMAGE_READ_FAILED';
      state.warnings.push({code: 'IMAGE_READ_FAILED', formIndex: state.formIndex, assetIndex: job.assetIndex});
    }
    job.assetIndex++;
    ic3xWrite_(folder, job.name, doc, state);
    return;
  }
  var check = apiGet(doc.topic.fid);
  if (check.revisionId !== doc.form.revisionId) throw new Error('FORM_CHANGED: bộ đề đã đổi trong khi đọc ảnh.');
  state.completed.push({topicId: String(doc.topic.id), formId: String(doc.topic.fid), revisionId: doc.form.revisionId, file: job.name,
    sourceItems: doc.form.items.length, layoutItems: doc.layout.length, assets: doc.assets.length, failedAssets: doc.assets.filter(function (a) { return a.status !== 'ok'; }).length,
    linkedSheetId: doc.form.linkedSheetId || null});
  state.current = null; state.formIndex++;
}

function ic3xSource_() {
  var topics, version, students;
  if (IC3_EXPORT_SOURCE_SHEET_ID) {
    var sheet = SpreadsheetApp.openById(IC3_EXPORT_SOURCE_SHEET_ID), topicSheet = sheet.getSheetByName('Topic'), studentSheet = sheet.getSheetByName('Students');
    if (!topicSheet || !studentSheet) throw new Error('SOURCE_SHEET_NOT_FOUND: cần hai tab Topic và Students.');
    var rows = topicSheet.getDataRange().getValues();
    if (String(rows[0][0]) !== 'Khối' || String(rows[0][3]) !== 'Link Form' || String(rows[0][4]) !== 'Mã') throw new Error('SOURCE_SHEET_HEADERS: tiêu đề Topic chưa khớp.');
    topics = rows.slice(1).filter(function (r) { return r.some(function (v) { return v !== ''; }); }).map(function (r) {
      var match = String(r[3]).trim().match(/^https:\/\/docs\.google\.com\/forms\/(?:u\/\d+\/)?d\/([A-Za-z0-9_-]{10,})\/edit(?:[?/#].*)?$/);
      if (!match) throw new Error('SOURCE_FORM_LINK: cần link chỉnh sửa Forms.');
      return {id: String(r[4]).trim(), khoi: String(r[0]), cd: String(r[1]), t: String(r[2]), fid: match[1], type: Number(r[5])};
    });
    students = studentSheet.getDataRange().getValues().slice(1).filter(function (r) { return r.some(function (v) { return v !== ''; }); });
    version = {source: 'google-sheet', sourceId: IC3_EXPORT_SOURCE_SHEET_ID};
  } else {
    var raw = fbGetDoc('meta/topics'); topics = (raw && raw.list) || []; version = fbGetDoc('meta/ver') || {};
  }
  topics = topics.concat(IC3_EXPORT_EXTRA_FORMS);
  if (IC3_EXPORT_ONLY_IDS.length) topics = topics.filter(function (t) { return IC3_EXPORT_ONLY_IDS.indexOf(String(t.id)) >= 0; });
  return students ? {version: version, topics: topics, students: students} : {version: version, topics: topics};
}
function ic3xCanonical_(value) {
  if (Array.isArray(value)) return '[' + value.map(ic3xCanonical_).join(',') + ']';
  if (value && typeof value === 'object') return '{' + Object.keys(value).sort().map(function (key) { return JSON.stringify(key) + ':' + ic3xCanonical_(value[key]); }).join(',') + '}';
  return JSON.stringify(value);
}
function ic3xHash_(text) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, text, Utilities.Charset.UTF_8).map(function (b) { return ('0' + ((b + 256) % 256).toString(16)).slice(-2); }).join('');
}
function ic3xWrite_(folder, name, value, state, prefix) {
  var text = JSON.stringify(value), existing = folder.getFilesByName(name), file;
  if (existing.hasNext()) { file = existing.next(); file.setContent(text); }
  else file = folder.createFile(name, text, 'application/json');
  var path = (prefix || '') + name, record = {id: file.getId(), name: name, path: path, sha256: ic3xHash_(text)};
  state.files = state.files.filter(function (f) { return f.path !== path; }); state.files.push(record);
  return record;
}
function ic3xSave_(file, state) {
  state.updatedAt = new Date().toISOString();file.setContent(JSON.stringify(state));
  var manifest = {schemaVersion: IC3_EXPORT_VERSION, runId: state.runId, startedAt: state.startedAt, updatedAt: state.updatedAt,
    finishedAt: state.finishedAt || null, timezone: state.timezone, status: state.status, sourceHash: state.sourceHash,
    sourceFingerprint: state.sourceFingerprint, completedForms: state.completed, warnings: state.warnings, files: state.files,
    limitations: ['Forms source archive only; no historical submissions/Sheets/Firestore collections exported.', 'Missing/unsupported data must be reported by the importer; this manifest does not publish a quiz.']};
  var folder = DriveApp.getFolderById(state.folderId), files = folder.getFilesByName('manifest.json'), text = JSON.stringify(manifest);
  if (files.hasNext()) files.next().setContent(text);else folder.createFile('manifest.json', text, 'application/json');
}
function ic3xLoad_() {
  var text = PropertiesService.getScriptProperties().getProperty(IC3_EXPORT_POINTER);
  if (!text) return null;var pointer = JSON.parse(text), file = DriveApp.getFileById(pointer.stateFileId);
  return {file: file, state: JSON.parse(file.getBlob().getDataAsString())};
}
function ic3xLocked_(run) {
  var lock = LockService.getScriptLock();if (!lock.tryLock(1000)) throw new Error('EXPORT_BUSY: đang có một lần xuất khác chạy.');
  try { return run(); } finally { lock.releaseLock(); }
}
function ic3xStatus_(state) {
  var result = {status: state.status, completedForms: state.completed.length, totalForms: state.topics.length, warnings: state.warnings.length,
    folderUrl: DriveApp.getFolderById(state.folderId).getUrl(), next: state.status === 'RUNNING' ? 'IC3ExportFormsContinue' : null};
  console.log(JSON.stringify(result));return result;
}
