/**
 * ระบบ Smart Classroom: เช็คชื่อ + บันทึกคะแนน + สื่อการสอน (วิทยาลัยอาชีวศึกษาสุรินทร์)
 * ---------------------------------------------------------------
 * ไฟล์นี้คือ "สมอง" ของเว็บแอป (ฝั่งเซิร์ฟเวอร์) เขียนด้วย Google Apps Script
 * ทำงานร่วมกับ Google Sheet 1 ไฟล์ ที่สร้างขึ้นอัตโนมัติในการใช้งานครั้งแรก
 *
 * รองรับหลายห้องเรียนและหลายรายวิชาในระบบเดียวกัน (เลือกได้จากแถบด้านบนทุกหน้า)
 * ข้อมูลเช็คชื่อ/คะแนน/จิตพิสัย/คะแนนสอบ/สื่อการสอน แยกตาม (ห้องเรียน, รายวิชา)
 * ส่วนรายชื่อนักเรียนแยกตามห้องเรียนเท่านั้น (ใช้ร่วมกันได้ทุกวิชาของห้องนั้น)
 *
 * วิธีติดตั้ง: ดูไฟล์ README.md ที่แนบมาด้วย
 */

// ============================================================
// 0) การตั้งค่าหลัก (ปรับได้ตามต้องการ)
// ============================================================
const CONFIG = {
  SCHOOL_NAME: 'วิทยาลัยอาชีวศึกษาสุรินทร์',
  APP_TITLE: 'ระบบ Smart Classroom เช็คชื่อ-บันทึกคะแนน',

  SS_ID_PROPERTY: 'DATA_SPREADSHEET_ID',
  SS_FILE_NAME: 'ข้อมูล Smart Classroom (วิทยาลัยอาชีวศึกษาสุรินทร์)',

  // จำนวนสัปดาห์เริ่มต้นตามระดับชั้น (ตั้งห้องเรียนแต่ละห้องเองได้ที่หน้า "ตั้งค่าห้องเรียน")
  LEVEL_WEEKS: { 'ปวช.': 18, 'ปวส.': 15 },

  // โครงสร้างคะแนนรวม 100 คะแนน
  MAX_KEEP: 30,
  MAX_MID: 25,
  MAX_FINAL: 25,
  MAX_AFFECTIVE: 20,

  STATUSES: ['มา', 'ขาด', 'ลา', 'สาย'],

  ATTEND_RISK: 60,
  ATTEND_WATCH: 80,

  // รายวิชาเริ่มต้น (สร้างให้อัตโนมัติถ้ายังไม่มีรายวิชาในระบบเลย)
  DEFAULT_SUBJECTS: ['การจัดซื้อ', 'การส่งเสริมการตลาด', 'การคิดเชิงสร้างสรรค์ทางการตลาด'],

  // สื่อการสอน "เกม" ที่มีอยู่ในระบบ จะถูกเพิ่มให้อัตโนมัติเป็นสื่อบทที่ 2 ของวิชาที่ชื่อตรงกัน
  GAME_BY_SUBJECT: {
    'การจัดซื้อ': { page: 'GamePurchasing', title: '🎮 เกมล่าตำแหน่งจัดซื้อ (บทที่ 2)' },
    'การส่งเสริมการตลาด': { page: 'GamePromotion', title: '🎮 เกมสื่อสารพิชิตใจลูกค้า (บทที่ 2)' },
    'การคิดเชิงสร้างสรรค์ทางการตลาด': { page: 'GameCreative', title: '🎮 เกมนักคิดสร้างสรรค์พิชิตตลาด (บทที่ 2)' }
  }
};

// ชื่อชีตและหัวคอลัมน์ของแต่ละชีต
const SHEETS = {
  CLASSROOM: { name: 'ห้องเรียน', headers: ['รหัสห้อง', 'ชื่อห้องเรียน', 'ระดับ', 'จำนวนสัปดาห์', 'วันเริ่มเทอม'] },
  SUBJECT: { name: 'รายวิชา', headers: ['รหัสวิชา', 'ชื่อวิชา'] },
  ROSTER: { name: 'รายชื่อนักเรียน', headers: ['รหัสห้อง', 'เลขที่', 'รหัสนักศึกษา', 'ชื่อ-นามสกุล', 'ชื่อเล่น', 'หมายเหตุ'] },
  // 'ครั้งที่ในสัปดาห์' และ 'ชั่วโมง' ต่อท้าย (ไม่แทรกกลาง) เพื่อไม่ให้ข้อมูลเช็คชื่อเก่าที่มีอยู่แล้วเลื่อนคอลัมน์ผิด
  ATTEND: { name: 'เช็คชื่อ', headers: ['รหัสห้อง', 'รหัสวิชา', 'บันทึกเมื่อ', 'สัปดาห์ที่', 'วันที่', 'เลขที่', 'ชื่อ-นามสกุล', 'สถานะ', 'หมายเหตุ', 'ครั้งที่ในสัปดาห์', 'ชั่วโมง'] },
  SCHEDULE: { name: 'ตารางเรียน', headers: ['รหัสห้อง', 'รหัสวิชา', 'ครั้งต่อสัปดาห์', 'ชั่วโมงต่อครั้ง'] },
  SCORE: { name: 'บันทึกคะแนน', headers: ['รหัสห้อง', 'รหัสวิชา', 'บันทึกเมื่อ', 'รายการ', 'เลขที่', 'ชื่อ-นามสกุล', 'ได้', 'เต็ม', 'หมายเหตุ'] },
  AFFECT: { name: 'จิตพิสัย', headers: ['รหัสห้อง', 'รหัสวิชา', 'บันทึกเมื่อ', 'รายการ', 'เลขที่', 'ชื่อ-นามสกุล', 'คะแนน', 'หมายเหตุ'] },
  EXAM: { name: 'คะแนนสอบ', headers: ['รหัสห้อง', 'รหัสวิชา', 'เลขที่', 'ชื่อ-นามสกุล', 'กลางภาค', 'ปลายภาค', 'บันทึกเมื่อ'] },
  MATERIAL: { name: 'สื่อการสอน', headers: ['รหัสห้อง', 'รหัสวิชา', 'รหัสสื่อ', 'บทที่', 'ชื่อสื่อการสอน', 'ประเภท', 'ค่าลิงก์หรือหน้า', 'บันทึกเมื่อ'] },
  GAME: { name: 'คะแนนเกม', headers: ['รหัสห้อง', 'รหัสวิชา', 'รหัสสื่อ', 'บันทึกเมื่อ', 'ชื่อผู้เล่น', 'คะแนน', 'เวลา(ms)', 'ตอบถูก'] }
};

const ALLOWED_PAGES = [
  'Menu', 'Setup', 'Roster', 'Attendance', 'AttendanceSummary',
  'ScoreEntry', 'ScoreSummary', 'Affective', 'GrandSummary', 'Materials',
  'GamePurchasing', 'GamePromotion', 'GameCreative', 'StudentView'
];

// ============================================================
// 1) Web app entry point
// ============================================================
function doGet(e) {
  ensureSheets_();
  seedDefaultSubjects_();

  const page = (e && e.parameter && e.parameter.page) || 'Menu';
  const safePage = ALLOWED_PAGES.indexOf(page) === -1 ? 'Menu' : page;

  const ctx = resolveContext_(e && e.parameter && e.parameter.classroom, e && e.parameter && e.parameter.subject);

  const tmpl = HtmlService.createTemplateFromFile(safePage);
  tmpl.config = CONFIG;
  tmpl.appUrl = ScriptApp.getService().getUrl();
  tmpl.classrooms = ctx.classrooms;
  tmpl.subjects = ctx.subjects;
  tmpl.classroomId = ctx.classroomId;
  tmpl.subjectId = ctx.subjectId;
  tmpl.classroom = ctx.classroom;
  tmpl.subject = ctx.subject;
  tmpl.materialId = (e && e.parameter && e.parameter.material) || '';
  const rawClassroomParam = (e && e.parameter && e.parameter.classroom) || '';
  tmpl.classroomLocked = !!(rawClassroomParam && ctx.classrooms.some(function (c) { return c.id === String(rawClassroomParam); }));

  return tmpl.evaluate()
    .setTitle(CONFIG.APP_TITLE)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function include(filename, data) {
  const tmpl = HtmlService.createTemplateFromFile(filename);
  tmpl.appUrl = ScriptApp.getService().getUrl();
  if (data) {
    Object.keys(data).forEach(function (k) { tmpl[k] = data[k]; });
  }
  return tmpl.evaluate().getContent();
}

function getScriptUrl() {
  return ScriptApp.getService().getUrl();
}

// ตัดสินใจว่าห้องเรียน/รายวิชา "ปัจจุบัน" ของการเรียกหน้านี้คือห้อง/วิชาไหน
// (จาก query string ถ้าถูกต้อง ไม่งั้น fallback ไปห้อง/วิชาแรกในระบบ หรือค่าว่างถ้ายังไม่มีเลย)
function resolveContext_(classroomParam, subjectParam) {
  const classrooms = listClassrooms();
  const subjects = listSubjects();
  let classroomId = classroomParam && classrooms.some(function (c) { return c.id === String(classroomParam); }) ? String(classroomParam) : (classrooms[0] ? classrooms[0].id : '');
  let subjectId = subjectParam && subjects.some(function (s) { return s.id === String(subjectParam); }) ? String(subjectParam) : (subjects[0] ? subjects[0].id : '');
  const classroom = classrooms.find(function (c) { return c.id === classroomId; }) || null;
  const subject = subjects.find(function (s) { return s.id === subjectId; }) || null;
  return { classrooms: classrooms, subjects: subjects, classroomId: classroomId, subjectId: subjectId, classroom: classroom, subject: subject };
}

// ให้หน้าเว็บเรียกครั้งเดียวได้ครบ (ใช้ตอนสลับห้อง/วิชาจาก dropdown โดยไม่ reload ก็ยังพอใช้ได้)
function getContext(classroomParam, subjectParam) {
  return resolveContext_(classroomParam, subjectParam);
}

// ============================================================
// 2) จัดการสเปรดชีตข้อมูล
// ============================================================
function getSS_() {
  const props = PropertiesService.getScriptProperties();
  let id = props.getProperty(CONFIG.SS_ID_PROPERTY);
  let ss;
  if (id) {
    try { ss = SpreadsheetApp.openById(id); } catch (err) { ss = null; }
  }
  if (!ss) {
    const lock = LockService.getScriptLock();
    lock.waitLock(30000);
    try {
      id = props.getProperty(CONFIG.SS_ID_PROPERTY);
      if (id) {
        try { ss = SpreadsheetApp.openById(id); } catch (err2) { ss = null; }
      }
      if (!ss) {
        ss = SpreadsheetApp.create(CONFIG.SS_FILE_NAME);
        props.setProperty(CONFIG.SS_ID_PROPERTY, ss.getId());
      }
    } finally {
      lock.releaseLock();
    }
  }
  return ss;
}

function getSheet_(key) {
  const ss = getSS_();
  const def = SHEETS[key];
  let sheet = ss.getSheetByName(def.name);
  if (!sheet) sheet = ss.insertSheet(def.name);
  const firstRow = sheet.getRange(1, 1, 1, def.headers.length).getValues()[0];
  const needsHeader = def.headers.some(function (h, i) { return firstRow[i] !== h; });
  if (needsHeader) {
    sheet.getRange(1, 1, 1, def.headers.length).setValues([def.headers]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

function ensureSheets_() {
  Object.keys(SHEETS).forEach(function (key) { getSheet_(key); });
  const ss = getSS_();
  const def = ss.getSheetByName('Sheet1') || ss.getSheetByName('แผ่นงาน1');
  if (def && ss.getSheets().length > 1 && def.getLastRow() === 0 && def.getLastColumn() <= 1) {
    ss.deleteSheet(def);
  }
}

function getSpreadsheetUrl() {
  return getSS_().getUrl();
}

function readSheetAsObjects_(key) {
  const sheet = getSheet_(key);
  const lastRow = sheet.getLastRow();
  const def = SHEETS[key];
  if (lastRow < 2) return [];
  const values = sheet.getRange(2, 1, lastRow - 1, def.headers.length).getValues();
  return values
    .filter(function (row) { return row.join('') !== ''; })
    .map(function (row, idx) {
      const obj = { _row: idx + 2 };
      def.headers.forEach(function (h, i) { obj[h] = row[i]; });
      return obj;
    });
}

function fmtDate_(d) {
  if (!d) return '';
  if (typeof d === 'string') return d;
  return Utilities.formatDate(new Date(d), Session.getScriptTimeZone() || 'Asia/Bangkok', 'yyyy-MM-dd');
}

function nowStr_() {
  return Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Bangkok', 'yyyy-MM-dd HH:mm:ss');
}

// รหัสอัตโนมัติแบบตัวเลขเรียงต่อ ใช้กับห้องเรียน/รายวิชา/สื่อการสอน (คืนเป็น string เสมอ เทียบง่ายกับ query param)
function nextId_(sheet, idColIndex1) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return '1';
  const ids = sheet.getRange(2, idColIndex1, lastRow - 1, 1).getValues()
    .map(function (r) { return Number(r[0]) || 0; });
  const max = ids.length ? Math.max.apply(null, ids) : 0;
  return String(max + 1);
}

function removeRowsWhere_(sheet, headers, predicate) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return 0;
  const values = sheet.getRange(2, 1, lastRow - 1, headers.length).getValues();
  const rowsToDelete = [];
  values.forEach(function (row, idx) {
    const obj = {};
    headers.forEach(function (h, i) { obj[h] = row[i]; });
    if (predicate(obj)) rowsToDelete.push(idx + 2);
  });
  rowsToDelete.sort(function (a, b) { return b - a; }).forEach(function (r) { sheet.deleteRow(r); });
  return rowsToDelete.length;
}

// ============================================================
// 3) ห้องเรียน (Classroom)
// ============================================================
function listClassrooms() {
  const rows = readSheetAsObjects_('CLASSROOM');
  return rows.map(function (r) {
    const weeks = Number(r['จำนวนสัปดาห์']) || 15;
    const startDate = fmtDate_(r['วันเริ่มเทอม']);
    return {
      id: String(r['รหัสห้อง']),
      name: String(r['ชื่อห้องเรียน'] || ''),
      level: String(r['ระดับ'] || ''),
      weeks: weeks,
      startDate: startDate,
      endDate: startDate ? computeWeekDate_(startDate, weeks) : ''
    };
  }).sort(function (a, b) { return Number(a.id) - Number(b.id); });
}

// สัปดาห์ที่ N เริ่มวันที่เท่าไร (นับทุก 7 วันจากวันเริ่มเทอม สัปดาห์ที่ 1 = วันเริ่มเทอม)
function computeWeekDate_(startDateStr, weekNo) {
  const start = new Date(startDateStr + 'T00:00:00');
  const d = new Date(start.getTime() + (weekNo - 1) * 7 * 24 * 60 * 60 * 1000);
  return Utilities.formatDate(d, Session.getScriptTimeZone() || 'Asia/Bangkok', 'yyyy-MM-dd');
}

// รายละเอียดสัปดาห์ทั้งหมดของห้องเรียนหนึ่ง (ใช้ในหน้าเช็คชื่อ/ตั้งค่าห้องเรียน)
function getClassroomWeeks(classroomId) {
  const c = listClassrooms().find(function (x) { return x.id === String(classroomId); });
  if (!c) return { weeks: [], classroom: null };
  // วันที่คำนวณนี้เป็นแค่ตัวเลขสัปดาห์ไว้ไล่ลำดับ ไม่ได้บังคับว่าต้องเช็คชื่อวันนั้นจริง (ครูพิมพ์วันที่จริงเองตอนเช็คชื่อได้เสมอ)
  const weeks = [];
  for (let w = 1; w <= c.weeks; w++) weeks.push({ week: w, date: c.startDate ? computeWeekDate_(c.startDate, w) : '' });
  return { weeks: weeks, classroom: c };
}

function saveClassroom(classroom) {
  const sheet = getSheet_('CLASSROOM');
  const level = classroom.level || 'ปวช.';
  const weeks = Number(classroom.weeks) || CONFIG.LEVEL_WEEKS[level] || 15;
  const name = String(classroom.name || '').trim();
  const startDate = String(classroom.startDate || '').trim();
  if (!name) return { ok: false, message: 'กรุณาตั้งชื่อห้องเรียน' };
  if (classroom.id) {
    const lastRow = sheet.getLastRow();
    if (lastRow >= 2) {
      const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
      for (let i = 0; i < ids.length; i++) {
        if (String(ids[i][0]) === String(classroom.id)) {
          sheet.getRange(i + 2, 2, 1, 4).setValues([[name, level, weeks, startDate]]);
          return { ok: true, id: String(classroom.id) };
        }
      }
    }
  }
  const id = nextId_(sheet, 1);
  sheet.appendRow([id, name, level, weeks, startDate]);
  return { ok: true, id: id };
}

function deleteClassroom(classroomId) {
  const sheet = getSheet_('CLASSROOM');
  const removed = removeRowsWhere_(sheet, SHEETS.CLASSROOM.headers, function (obj) { return String(obj['รหัสห้อง']) === String(classroomId); });
  return { ok: removed > 0 };
}

// ============================================================
// 4) รายวิชา (Subject)
// ============================================================
function listSubjects() {
  return readSheetAsObjects_('SUBJECT').map(function (r) {
    return { id: String(r['รหัสวิชา']), name: String(r['ชื่อวิชา'] || '') };
  }).sort(function (a, b) { return Number(a.id) - Number(b.id); });
}

function seedDefaultSubjects_() {
  const existing = listSubjects();
  if (existing.length) return;
  const sheet = getSheet_('SUBJECT');
  CONFIG.DEFAULT_SUBJECTS.forEach(function (name) {
    const id = nextId_(sheet, 1);
    sheet.appendRow([id, name]);
  });
}

function saveSubject(subject) {
  const sheet = getSheet_('SUBJECT');
  const name = String(subject.name || '').trim();
  if (!name) return { ok: false, message: 'กรุณาตั้งชื่อรายวิชา' };
  if (subject.id) {
    const lastRow = sheet.getLastRow();
    if (lastRow >= 2) {
      const ids = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
      for (let i = 0; i < ids.length; i++) {
        if (String(ids[i][0]) === String(subject.id)) {
          sheet.getRange(i + 2, 2, 1, 1).setValues([[name]]);
          return { ok: true, id: String(subject.id) };
        }
      }
    }
  }
  const id = nextId_(sheet, 1);
  sheet.appendRow([id, name]);
  return { ok: true, id: id };
}

function deleteSubject(subjectId) {
  const sheet = getSheet_('SUBJECT');
  const removed = removeRowsWhere_(sheet, SHEETS.SUBJECT.headers, function (obj) { return String(obj['รหัสวิชา']) === String(subjectId); });
  return { ok: removed > 0 };
}

function getSubjectName_(subjectId) {
  const s = listSubjects().find(function (x) { return x.id === String(subjectId); });
  return s ? s.name : '';
}

// ============================================================
// 5) รายชื่อนักเรียน (Roster) — แยกตามห้องเรียน ใช้ร่วมกันทุกวิชาของห้องนั้น
// ============================================================
function getRoster(classroomId) {
  const rows = readSheetAsObjects_('ROSTER').filter(function (r) { return String(r['รหัสห้อง']) === String(classroomId); });
  rows.sort(function (a, b) { return Number(a['เลขที่']) - Number(b['เลขที่']); });
  return rows.map(function (r) {
    return {
      no: Number(r['เลขที่']),
      code: String(r['รหัสนักศึกษา'] || ''),
      name: String(r['ชื่อ-นามสกุล'] || ''),
      nick: String(r['ชื่อเล่น'] || ''),
      note: String(r['หมายเหตุ'] || '')
    };
  });
}

function nextRosterNo_(sheet, classroomId) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return 1;
  const values = sheet.getRange(2, 1, lastRow - 1, 2).getValues();
  const nos = values.filter(function (r) { return String(r[0]) === String(classroomId); }).map(function (r) { return Number(r[1]) || 0; });
  return nos.length ? Math.max.apply(null, nos) + 1 : 1;
}

function saveStudent(classroomId, student) {
  const sheet = getSheet_('ROSTER');
  const lastRow = sheet.getLastRow();
  if (student.no) {
    if (lastRow >= 2) {
      const values = sheet.getRange(2, 1, lastRow - 1, 2).getValues();
      for (let i = 0; i < values.length; i++) {
        if (String(values[i][0]) === String(classroomId) && Number(values[i][1]) === Number(student.no)) {
          sheet.getRange(i + 2, 3, 1, 4).setValues([[student.code || '', student.name || '', student.nick || '', student.note || '']]);
          return { ok: true, no: student.no };
        }
      }
    }
  }
  const no = nextRosterNo_(sheet, classroomId);
  sheet.appendRow([classroomId, no, student.code || '', student.name || '', student.nick || '', student.note || '']);
  return { ok: true, no: no };
}

function deleteStudent(classroomId, no) {
  const sheet = getSheet_('ROSTER');
  const removed = removeRowsWhere_(sheet, SHEETS.ROSTER.headers, function (obj) {
    return String(obj['รหัสห้อง']) === String(classroomId) && Number(obj['เลขที่']) === Number(no);
  });
  return removed > 0 ? { ok: true } : { ok: false, message: 'ไม่พบรายชื่อ' };
}

function importRosterFromInput(classroomId, input) {
  const id = extractDriveId_(input);
  if (!id) return { ok: false, message: 'อ่านลิงก์ไม่ได้ กรุณาวางลิงก์ Google ฟอร์ม หรือ ลิงก์ชีตคำตอบของฟอร์ม' };

  let rows = null;
  let sourceDesc = '';

  try {
    const form = FormApp.openById(id);
    sourceDesc = 'ฟอร์ม Google Forms: ' + form.getTitle();
    const responses = form.getResponses();
    rows = responses.map(function (resp) {
      const rec = { name: '', nick: '', code: '' };
      resp.getItemResponses().forEach(function (ir) {
        assignByTitle_(rec, ir.getItem().getTitle(), ir.getResponse());
      });
      return rec;
    });
  } catch (err) {
    rows = null;
  }

  if (!rows) {
    try {
      const ss = SpreadsheetApp.openById(id);
      sourceDesc = 'ชีตคำตอบ: ' + ss.getName();
      const sheet0 = ss.getSheets()[0];
      const data = sheet0.getDataRange().getValues();
      if (data.length < 2) return { ok: false, message: 'ไม่พบข้อมูลคำตอบในชีตนี้' };
      const header = data[0];
      rows = data.slice(1).map(function (r) {
        const rec = { name: '', nick: '', code: '' };
        header.forEach(function (h, i) { assignByTitle_(rec, String(h), r[i]); });
        return rec;
      });
    } catch (err2) {
      return { ok: false, message: 'เปิดลิงก์นี้ไม่ได้ (ไม่ใช่ฟอร์มหรือชีตที่เข้าถึงได้): ' + err2.message };
    }
  }

  rows = rows.filter(function (r) { return String(r.name).trim() !== ''; });
  if (!rows.length) return { ok: false, message: 'ไม่พบคำตอบที่มีชื่อ-นามสกุลในแหล่งข้อมูลนี้' };

  const sheet = getSheet_('ROSTER');
  const existing = getRoster(classroomId);
  const existingCodes = {};
  existing.forEach(function (s) { if (s.code) existingCodes[String(s.code).trim()] = true; });
  const existingNames = {};
  existing.forEach(function (s) { existingNames[String(s.name).trim()] = true; });

  let no = nextRosterNo_(sheet, classroomId);
  let added = 0, skipped = 0;
  const toAppend = [];
  rows.forEach(function (r) {
    const code = String(r.code || '').trim();
    const name = String(r.name || '').trim();
    const dupe = (code && existingCodes[code]) || (!code && existingNames[name]);
    if (dupe) { skipped++; return; }
    toAppend.push([classroomId, no, code, name, String(r.nick || '').trim(), '']);
    if (code) existingCodes[code] = true;
    existingNames[name] = true;
    no++;
    added++;
  });
  if (toAppend.length) {
    sheet.getRange(sheet.getLastRow() + 1, 1, toAppend.length, 6).setValues(toAppend);
  }
  return { ok: true, added: added, skipped: skipped, total: rows.length, source: sourceDesc };
}

// นำเข้ารายชื่อจากข้อความที่คัดลอกมาวาง (เช่น จาก Excel/Google Sheets)
// หนึ่งบรรทัดต่อนักเรียนหนึ่งคน คั่นแต่ละช่องด้วย Tab (วางจากตารางโดยตรง) หรือจุลภาค
// เรียงเป็น: ชื่อ-นามสกุล, ชื่อเล่น (ไม่บังคับ), รหัสนักศึกษา (ไม่บังคับ)
// ถ้าวางมาเป็นชื่อล้วนบรรทัดละชื่อ (ไม่มี Tab/จุลภาค) ก็ใช้ได้เช่นกัน
function importRosterFromPaste(classroomId, text) {
  const lines = String(text || '').split(/\r\n|\r|\n/).map(function (l) { return l.trim(); }).filter(function (l) { return l !== ''; });
  if (!lines.length) return { ok: false, message: 'ไม่พบรายชื่อที่วางมา' };

  const rows = lines.map(function (line) {
    const parts = (line.indexOf('\t') !== -1 ? line.split('\t') : line.split(',')).map(function (p) { return String(p || '').trim(); });
    return { name: parts[0] || '', nick: parts[1] || '', code: parts[2] || '' };
  }).filter(function (r) { return r.name !== ''; });
  if (!rows.length) return { ok: false, message: 'ไม่พบชื่อ-นามสกุลในข้อความที่วางมา' };

  const sheet = getSheet_('ROSTER');
  const existing = getRoster(classroomId);
  const existingCodes = {};
  existing.forEach(function (s) { if (s.code) existingCodes[String(s.code).trim()] = true; });
  const existingNames = {};
  existing.forEach(function (s) { existingNames[String(s.name).trim()] = true; });

  let no = nextRosterNo_(sheet, classroomId);
  let added = 0, skipped = 0;
  const toAppend = [];
  rows.forEach(function (r) {
    const dupe = (r.code && existingCodes[r.code]) || (!r.code && existingNames[r.name]);
    if (dupe) { skipped++; return; }
    toAppend.push([classroomId, no, r.code, r.name, r.nick, '']);
    if (r.code) existingCodes[r.code] = true;
    existingNames[r.name] = true;
    no++;
    added++;
  });
  if (toAppend.length) {
    sheet.getRange(sheet.getLastRow() + 1, 1, toAppend.length, 6).setValues(toAppend);
  }
  return { ok: true, added: added, skipped: skipped, total: rows.length };
}

function assignByTitle_(rec, title, value) {
  const t = String(title || '');
  if (t.indexOf('ชื่อ-นามสกุล') !== -1 || t.indexOf('ชื่อ - นามสกุล') !== -1 || (t.indexOf('ชื่อ') !== -1 && t.indexOf('นามสกุล') !== -1)) {
    rec.name = value;
  } else if (t.indexOf('ชื่อเล่น') !== -1) {
    rec.nick = value;
  } else if (t.indexOf('รหัสนักศึกษา') !== -1 || t.indexOf('รหัสนักเรียน') !== -1 || t.indexOf('รหัส') !== -1) {
    rec.code = value;
  }
}

// สร้างชีตเปล่าไฟล์ใหม่ (แยกจากชีตข้อมูลหลักของระบบ) พร้อมหัวตารางสำเร็จรูป
// ให้ครูเปิดไปกรอกรายชื่อ (หรือส่งต่อให้คนอื่นช่วยกรอก) แล้วค่อยวางลิงก์กลับมานำเข้าที่หน้ารายชื่อนักเรียน
function createRosterTemplateSheet() {
  const name = 'แบบฟอร์มกรอกรายชื่อนักเรียน ' + Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Bangkok', 'yyyy-MM-dd HH:mm');
  const ss = SpreadsheetApp.create(name);
  const sheet = ss.getSheets()[0];
  sheet.setName('รายชื่อ');
  const headers = ['ชื่อ-นามสกุล', 'ชื่อเล่น', 'รหัสนักศึกษา'];
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold').setBackground('#efecfb');
  sheet.setFrozenRows(1);
  sheet.setColumnWidth(1, 220);
  sheet.setColumnWidth(2, 140);
  sheet.setColumnWidth(3, 160);
  return { ok: true, url: ss.getUrl() };
}

function extractDriveId_(input) {
  if (!input) return null;
  const s = String(input).trim();
  let m = s.match(/\/d\/([a-zA-Z0-9-_]{20,})/);
  if (m) return m[1];
  m = s.match(/^[a-zA-Z0-9-_]{20,}$/);
  if (m) return m[0];
  return null;
}

// ============================================================
// 6) ตารางเรียน (Schedule) + เช็คชื่อ (Attendance) — แยกตาม (ห้องเรียน, รายวิชา)
//    วิชาหนึ่งอาจเรียนมากกว่า 1 ครั้งต่อสัปดาห์ (เช่น สัปดาห์ละ 2 ครั้ง ครั้งละ 2 ชั่วโมงในวันเดียวกัน)
//    จึงเช็คชื่อเป็นราย "ครั้งที่เรียน" ภายในแต่ละสัปดาห์ และคิด % เข้าเรียนถ่วงน้ำหนักด้วยจำนวนชั่วโมง
// ============================================================
function getSchedule(classroomId, subjectId) {
  const rows = readSheetAsObjects_('SCHEDULE').filter(function (r) {
    return String(r['รหัสห้อง']) === String(classroomId) && String(r['รหัสวิชา']) === String(subjectId);
  });
  if (!rows.length) return { sessionsPerWeek: 1, hoursPerSession: 1 };
  const r = rows[0];
  return {
    sessionsPerWeek: Math.max(1, Math.round(Number(r['ครั้งต่อสัปดาห์']) || 1)),
    hoursPerSession: Math.max(1, Number(r['ชั่วโมงต่อครั้ง']) || 1)
  };
}

function saveSchedule(classroomId, subjectId, sessionsPerWeek, hoursPerSession) {
  const sheet = getSheet_('SCHEDULE');
  const sessions = Math.max(1, Math.round(Number(sessionsPerWeek) || 1));
  const hours = Math.max(1, Number(hoursPerSession) || 1);
  const lastRow = sheet.getLastRow();
  if (lastRow >= 2) {
    const values = sheet.getRange(2, 1, lastRow - 1, 2).getValues();
    for (let i = 0; i < values.length; i++) {
      if (String(values[i][0]) === String(classroomId) && String(values[i][1]) === String(subjectId)) {
        sheet.getRange(i + 2, 3, 1, 2).setValues([[sessions, hours]]);
        return { ok: true };
      }
    }
  }
  sheet.appendRow([classroomId, subjectId, sessions, hours]);
  return { ok: true };
}

// รายการ "ครั้งที่เรียน" ทั้งหมดของวิชานี้ในห้องนี้ตลอดเทอม (สัปดาห์ x จำนวนครั้งต่อสัปดาห์)
function getAttendanceSessions(classroomId, subjectId) {
  const weekInfo = getClassroomWeeks(classroomId);
  const schedule = getSchedule(classroomId, subjectId);
  const sessions = [];
  weekInfo.weeks.forEach(function (w) {
    for (let k = 1; k <= schedule.sessionsPerWeek; k++) {
      // ไม่ใส่วันที่ไว้ในป้ายกำกับ เพื่อไม่ให้ดูเหมือนบังคับว่าต้องตรงวันนั้น — ครูเลือก/พิมพ์วันที่จริงเองตอนเช็คชื่อ
      const label = schedule.sessionsPerWeek > 1
        ? ('สัปดาห์ที่ ' + w.week + ' ครั้งที่ ' + k)
        : ('สัปดาห์ที่ ' + w.week);
      sessions.push({ week: w.week, sessionInWeek: k, date: w.date, label: label });
    }
  });
  return { sessions: sessions, schedule: schedule, classroom: weekInfo.classroom };
}

function saveAttendance(classroomId, subjectId, week, sessionInWeek, dateStr, records) {
  const sheet = getSheet_('ATTEND');
  const session = Math.max(1, Math.round(Number(sessionInWeek) || 1));
  removeRowsWhere_(sheet, SHEETS.ATTEND.headers, function (obj) {
    const rowSession = Math.max(1, Math.round(Number(obj['ครั้งที่ในสัปดาห์']) || 1));
    return String(obj['รหัสห้อง']) === String(classroomId) && String(obj['รหัสวิชา']) === String(subjectId)
      && Number(obj['สัปดาห์ที่']) === Number(week) && rowSession === session;
  });
  const ts = nowStr_();
  const hours = getSchedule(classroomId, subjectId).hoursPerSession;
  const rows = records.map(function (r) {
    return [classroomId, subjectId, ts, week, dateStr, r.no, r.name, r.status, r.note || '', session, hours];
  });
  if (rows.length) {
    sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, SHEETS.ATTEND.headers.length).setValues(rows);
  }
  return { ok: true, saved: rows.length };
}

function getAttendanceForSession(classroomId, subjectId, week, sessionInWeek) {
  const session = Math.max(1, Math.round(Number(sessionInWeek) || 1));
  const rows = readSheetAsObjects_('ATTEND').filter(function (r) {
    const rowSession = Math.max(1, Math.round(Number(r['ครั้งที่ในสัปดาห์']) || 1));
    return String(r['รหัสห้อง']) === String(classroomId) && String(r['รหัสวิชา']) === String(subjectId)
      && Number(r['สัปดาห์ที่']) === Number(week) && rowSession === session;
  });
  const map = {};
  rows.forEach(function (r) { map[Number(r['เลขที่'])] = { status: r['สถานะ'], note: r['หมายเหตุ'], date: fmtDate_(r['วันที่']) }; });
  return map;
}

function getAttendanceSummary(classroomId, subjectId) {
  const roster = getRoster(classroomId);
  const sessionInfo = getAttendanceSessions(classroomId, subjectId);
  const sessions = sessionInfo.sessions;
  const defaultHours = sessionInfo.schedule.hoursPerSession;
  const all = readSheetAsObjects_('ATTEND').filter(function (r) {
    return String(r['รหัสห้อง']) === String(classroomId) && String(r['รหัสวิชา']) === String(subjectId);
  });

  const byStudentSession = {};
  all.forEach(function (r) {
    const no = Number(r['เลขที่']);
    const sess = Math.max(1, Math.round(Number(r['ครั้งที่ในสัปดาห์']) || 1));
    const key = Number(r['สัปดาห์ที่']) + '-' + sess;
    if (!byStudentSession[no]) byStudentSession[no] = {};
    byStudentSession[no][key] = { status: r['สถานะ'], hours: Number(r['ชั่วโมง']) || defaultHours };
  });

  const result = roster.map(function (s) {
    const sessionStatus = {};
    let present = 0, absent = 0, leave = 0, late = 0, checked = 0;
    let presentHours = 0, checkedHours = 0;
    sessions.forEach(function (sess) {
      const key = sess.week + '-' + sess.sessionInWeek;
      const rec = (byStudentSession[s.no] || {})[key];
      const st = rec ? rec.status : '';
      sessionStatus[key] = st;
      if (st) {
        checked++;
        const h = (rec && rec.hours) || defaultHours;
        checkedHours += h;
        if (st === 'มา') { present++; presentHours += h; }
        else if (st === 'ขาด') absent++;
        else if (st === 'ลา') leave++;
        else if (st === 'สาย') { late++; presentHours += h; }
      }
    });
    const percent = checkedHours > 0 ? Math.round((presentHours / checkedHours) * 1000) / 10 : null;
    let flag = '';
    if (percent !== null) {
      if (percent < CONFIG.ATTEND_RISK) flag = 'เสี่ยง';
      else if (percent < CONFIG.ATTEND_WATCH) flag = 'ต้องติดตาม';
      else flag = 'ปกติ';
    }
    return {
      no: s.no, name: s.name, nick: s.nick,
      sessionStatus: sessionStatus,
      present: present, absent: absent, leave: leave, late: late, checked: checked,
      presentHours: presentHours, checkedHours: checkedHours,
      percent: percent, flag: flag
    };
  });
  return { sessions: sessions, schedule: sessionInfo.schedule, students: result };
}

// ============================================================
// 7) บันทึกคะแนน (คะแนนเก็บ) — แยกตาม (ห้องเรียน, รายวิชา)
// ============================================================
function getScoreItems(classroomId, subjectId) {
  const rows = readSheetAsObjects_('SCORE').filter(function (r) {
    return String(r['รหัสห้อง']) === String(classroomId) && String(r['รหัสวิชา']) === String(subjectId);
  });
  const map = {};
  rows.forEach(function (r) { map[r['รายการ']] = Number(r['เต็ม']) || 0; });
  return Object.keys(map).map(function (name) { return { name: name, max: map[name] }; });
}

function saveScoreItem(classroomId, subjectId, itemName, maxScore, entries) {
  const sheet = getSheet_('SCORE');
  removeRowsWhere_(sheet, SHEETS.SCORE.headers, function (obj) {
    return String(obj['รหัสห้อง']) === String(classroomId) && String(obj['รหัสวิชา']) === String(subjectId) && obj['รายการ'] === itemName;
  });
  const ts = nowStr_();
  const rows = entries
    .filter(function (e) { return e.obtained !== '' && e.obtained !== null && typeof e.obtained !== 'undefined'; })
    .map(function (e) { return [classroomId, subjectId, ts, itemName, e.no, e.name, Number(e.obtained) || 0, Number(maxScore) || 0, e.note || '']; });
  if (rows.length) {
    sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, SHEETS.SCORE.headers.length).setValues(rows);
  }
  return { ok: true, saved: rows.length };
}

function deleteScoreItem(classroomId, subjectId, itemName) {
  const sheet = getSheet_('SCORE');
  const removed = removeRowsWhere_(sheet, SHEETS.SCORE.headers, function (obj) {
    return String(obj['รหัสห้อง']) === String(classroomId) && String(obj['รหัสวิชา']) === String(subjectId) && obj['รายการ'] === itemName;
  });
  return { ok: true, removed: removed };
}

function getScoreItemEntries(classroomId, subjectId, itemName) {
  const rows = readSheetAsObjects_('SCORE').filter(function (r) {
    return String(r['รหัสห้อง']) === String(classroomId) && String(r['รหัสวิชา']) === String(subjectId) && r['รายการ'] === itemName;
  });
  const map = {};
  rows.forEach(function (r) { map[Number(r['เลขที่'])] = Number(r['ได้']); });
  return map;
}

function getScoreSummary(classroomId, subjectId) {
  const roster = getRoster(classroomId);
  const rows = readSheetAsObjects_('SCORE').filter(function (r) {
    return String(r['รหัสห้อง']) === String(classroomId) && String(r['รหัสวิชา']) === String(subjectId);
  });
  const items = getScoreItems(classroomId, subjectId);

  const totals = {};
  roster.forEach(function (s) { totals[s.no] = { got: 0, max: 0 }; });
  rows.forEach(function (r) {
    const no = Number(r['เลขที่']);
    if (!totals[no]) totals[no] = { got: 0, max: 0 };
    totals[no].got += Number(r['ได้']) || 0;
    totals[no].max += Number(r['เต็ม']) || 0;
  });

  const students = roster.map(function (s) {
    const t = totals[s.no] || { got: 0, max: 0 };
    const percent = t.max > 0 ? Math.round((t.got / t.max) * 1000) / 10 : null;
    return { no: s.no, name: s.name, nick: s.nick, got: t.got, max: t.max, percent: percent };
  });
  return { items: items, students: students };
}

// ============================================================
// 8) จิตพิสัย (Affective) — แยกตาม (ห้องเรียน, รายวิชา)
// ============================================================
function addAffectiveEntries(classroomId, subjectId, label, entries) {
  const sheet = getSheet_('AFFECT');
  const ts = nowStr_();
  const rows = entries
    .filter(function (e) { return e.points !== '' && e.points !== null && typeof e.points !== 'undefined' && Number(e.points) !== 0; })
    .map(function (e) { return [classroomId, subjectId, ts, label, e.no, e.name, Number(e.points) || 0, e.note || '']; });
  if (rows.length) {
    sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, SHEETS.AFFECT.headers.length).setValues(rows);
  }
  return { ok: true, saved: rows.length };
}

function getAffectiveLog(classroomId, subjectId, limit) {
  const rows = readSheetAsObjects_('AFFECT').filter(function (r) {
    return String(r['รหัสห้อง']) === String(classroomId) && String(r['รหัสวิชา']) === String(subjectId);
  });
  rows.sort(function (a, b) { return String(b['บันทึกเมื่อ']).localeCompare(String(a['บันทึกเมื่อ'])); });
  return (limit ? rows.slice(0, limit) : rows).map(function (r) {
    return { when: r['บันทึกเมื่อ'], label: r['รายการ'], no: r['เลขที่'], name: r['ชื่อ-นามสกุล'], points: Number(r['คะแนน']), note: r['หมายเหตุ'], row: r._row };
  });
}

function deleteAffectiveRow(classroomId, subjectId, rowNum) {
  const sheet = getSheet_('AFFECT');
  const check = sheet.getRange(rowNum, 1, 1, 2).getValues()[0];
  if (!check || String(check[0]) !== String(classroomId) || String(check[1]) !== String(subjectId)) {
    return { ok: false, message: 'ไม่พบรายการนี้ในห้อง/วิชาที่เลือกอยู่' };
  }
  sheet.deleteRow(rowNum);
  return { ok: true };
}

function getAffectiveSummary(classroomId, subjectId) {
  const roster = getRoster(classroomId);
  const rows = readSheetAsObjects_('AFFECT').filter(function (r) {
    return String(r['รหัสห้อง']) === String(classroomId) && String(r['รหัสวิชา']) === String(subjectId);
  });
  const totals = {};
  roster.forEach(function (s) { totals[s.no] = 0; });
  rows.forEach(function (r) {
    const no = Number(r['เลขที่']);
    totals[no] = (totals[no] || 0) + (Number(r['คะแนน']) || 0);
  });
  return roster.map(function (s) {
    const raw = totals[s.no] || 0;
    const clamped = Math.max(0, Math.min(CONFIG.MAX_AFFECTIVE, raw));
    return { no: s.no, name: s.name, nick: s.nick, raw: raw, score: clamped };
  });
}

// ============================================================
// 9) คะแนนสอบกลางภาค/ปลายภาค — แยกตาม (ห้องเรียน, รายวิชา)
// ============================================================
function getExamScores(classroomId, subjectId) {
  const rows = readSheetAsObjects_('EXAM').filter(function (r) {
    return String(r['รหัสห้อง']) === String(classroomId) && String(r['รหัสวิชา']) === String(subjectId);
  });
  const map = {};
  rows.forEach(function (r) { map[Number(r['เลขที่'])] = { mid: Number(r['กลางภาค']) || 0, final: Number(r['ปลายภาค']) || 0 }; });
  return map;
}

function saveExamScores(classroomId, subjectId, entries) {
  const sheet = getSheet_('EXAM');
  const lastRow = sheet.getLastRow();
  const existing = lastRow >= 2 ? sheet.getRange(2, 1, lastRow - 1, 3).getValues() : [];
  const ts = nowStr_();
  const toAppend = [];
  entries.forEach(function (e) {
    const mid = Math.max(0, Math.min(CONFIG.MAX_MID, Number(e.mid) || 0));
    const fin = Math.max(0, Math.min(CONFIG.MAX_FINAL, Number(e.final) || 0));
    let idx = -1;
    for (let i = 0; i < existing.length; i++) {
      if (String(existing[i][0]) === String(classroomId) && String(existing[i][1]) === String(subjectId) && Number(existing[i][2]) === Number(e.no)) { idx = i; break; }
    }
    if (idx !== -1) {
      sheet.getRange(idx + 2, 1, 1, 7).setValues([[classroomId, subjectId, e.no, e.name, mid, fin, ts]]);
    } else {
      toAppend.push([classroomId, subjectId, e.no, e.name, mid, fin, ts]);
    }
  });
  if (toAppend.length) {
    sheet.getRange(sheet.getLastRow() + 1, 1, toAppend.length, 7).setValues(toAppend);
  }
  return { ok: true };
}

// ============================================================
// 10) สรุปรวม (Grand summary) — แยกตาม (ห้องเรียน, รายวิชา)
// ============================================================
function getGrandSummary(classroomId, subjectId) {
  const roster = getRoster(classroomId);
  const attend = getAttendanceSummary(classroomId, subjectId);
  const scoreSum = getScoreSummary(classroomId, subjectId);
  const affect = getAffectiveSummary(classroomId, subjectId);
  const exam = getExamScores(classroomId, subjectId);

  const attendByNo = {};
  attend.students.forEach(function (s) { attendByNo[s.no] = s; });
  const scoreByNo = {};
  scoreSum.students.forEach(function (s) { scoreByNo[s.no] = s; });
  const affectByNo = {};
  affect.forEach(function (s) { affectByNo[s.no] = s; });

  const students = roster.map(function (s) {
    const a = attendByNo[s.no] || { percent: null, present: 0, absent: 0, leave: 0, late: 0, checked: 0, flag: '' };
    const sc = scoreByNo[s.no] || { got: 0, max: 0, percent: null };
    const af = affectByNo[s.no] || { score: 0 };
    const ex = exam[s.no] || { mid: 0, final: 0 };

    const keepScore = sc.max > 0 ? Math.round((sc.got / sc.max) * CONFIG.MAX_KEEP * 100) / 100 : 0;
    const mid = Math.max(0, Math.min(CONFIG.MAX_MID, Number(ex.mid) || 0));
    const fin = Math.max(0, Math.min(CONFIG.MAX_FINAL, Number(ex.final) || 0));
    const affectScore = af.score || 0;
    const total = Math.round((keepScore + mid + fin + affectScore) * 100) / 100;

    return {
      no: s.no, code: s.code, name: s.name, nick: s.nick,
      attendPercent: a.percent, attendFlag: a.flag,
      present: a.present, absent: a.absent, leave: a.leave, late: a.late,
      keepRaw: sc.got, keepRawMax: sc.max, keepScore: keepScore,
      affectScore: affectScore,
      mid: mid, final: fin,
      total: total
    };
  });

  return {
    students: students,
    maxBreakdown: { keep: CONFIG.MAX_KEEP, mid: CONFIG.MAX_MID, final: CONFIG.MAX_FINAL, affect: CONFIG.MAX_AFFECTIVE, total: 100 }
  };
}

// ============================================================
// 11) มุมมองนักเรียน (StudentView) — นักเรียนกรอกรหัส/เลขที่ของตัวเองดูสรุปผลทุกวิชาที่ห้องตนเรียน
//     ไม่ใช่ระบบล็อกอินจริง เป็นเพียงการค้นหาด้วยรหัสที่ตัวเองรู้ เหมาะกับการใช้งานภายในห้องเรียนเท่านั้น
// ============================================================

// วิชาที่ห้องเรียนหนึ่งเคยมีข้อมูล (เช็คชื่อ/คะแนน/จิตพิสัย/คะแนนสอบ/สื่อการสอน) อย่างน้อย 1 รายการ
function getSubjectsUsedByClassroom(classroomId) {
  const ids = {};
  ['ATTEND', 'SCORE', 'AFFECT', 'EXAM', 'MATERIAL'].forEach(function (key) {
    readSheetAsObjects_(key).forEach(function (r) {
      if (String(r['รหัสห้อง']) === String(classroomId)) ids[String(r['รหัสวิชา'])] = true;
    });
  });
  return listSubjects().filter(function (s) { return ids[s.id]; });
}

// สรุปผลของนักเรียนคนเดียว ทุกวิชาที่ห้องเรียนนั้นมีข้อมูล ค้นด้วยรหัสนักศึกษา หรือเลขที่ (ถ้ารหัสไม่ตรงและกรอกเป็นตัวเลขล้วน)
function getStudentReport(classroomId, codeOrNo) {
  const roster = getRoster(classroomId);
  const query = String(codeOrNo || '').trim();
  if (!query) return { ok: false, message: 'กรุณากรอกรหัสนักศึกษาหรือเลขที่ของตนเอง' };

  let student = roster.find(function (s) { return String(s.code).trim() !== '' && String(s.code).trim() === query; });
  if (!student && /^\d+$/.test(query)) {
    student = roster.find(function (s) { return Number(s.no) === Number(query); });
  }
  if (!student) return { ok: false, message: 'ไม่พบนักเรียนที่มีรหัส/เลขที่นี้ในห้องที่เลือก ตรวจสอบห้องเรียนและรหัสอีกครั้ง' };

  const subjects = getSubjectsUsedByClassroom(classroomId);
  const subjectReports = subjects.map(function (subj) {
    const attendRow = getAttendanceSummary(classroomId, subj.id).students.find(function (s) { return s.no === student.no; });
    const scoreSum = getScoreSummary(classroomId, subj.id);
    const scoreRow = scoreSum.students.find(function (s) { return s.no === student.no; });
    const items = readSheetAsObjects_('SCORE').filter(function (r) {
      return String(r['รหัสห้อง']) === String(classroomId) && String(r['รหัสวิชา']) === String(subj.id) && Number(r['เลขที่']) === Number(student.no);
    }).map(function (r) { return { name: String(r['รายการ']), got: Number(r['ได้']) || 0, max: Number(r['เต็ม']) || 0 }; });
    const affectRow = getAffectiveSummary(classroomId, subj.id).find(function (s) { return s.no === student.no; });
    const exam = getExamScores(classroomId, subj.id)[student.no] || { mid: 0, final: 0 };
    const materials = getMaterials(classroomId, subj.id).map(function (m) { return { id: m.id, chapter: m.chapter, title: m.title, type: m.type, value: m.value }; });

    const keepScore = scoreRow && scoreRow.max > 0 ? Math.round((scoreRow.got / scoreRow.max) * CONFIG.MAX_KEEP * 100) / 100 : 0;
    const mid = Math.max(0, Math.min(CONFIG.MAX_MID, Number(exam.mid) || 0));
    const fin = Math.max(0, Math.min(CONFIG.MAX_FINAL, Number(exam.final) || 0));
    const affectScore = affectRow ? affectRow.score : 0;
    const total = Math.round((keepScore + mid + fin + affectScore) * 100) / 100;

    return {
      subjectId: subj.id, subjectName: subj.name,
      attendPercent: attendRow ? attendRow.percent : null, attendFlag: attendRow ? attendRow.flag : '',
      present: attendRow ? attendRow.present : 0, absent: attendRow ? attendRow.absent : 0,
      leave: attendRow ? attendRow.leave : 0, late: attendRow ? attendRow.late : 0, checked: attendRow ? attendRow.checked : 0,
      items: items,
      keepScore: keepScore, affectScore: affectScore, mid: mid, final: fin, total: total,
      materials: materials
    };
  });

  return {
    ok: true,
    student: { no: student.no, name: student.name, nick: student.nick, code: student.code },
    maxBreakdown: { keep: CONFIG.MAX_KEEP, mid: CONFIG.MAX_MID, final: CONFIG.MAX_FINAL, affect: CONFIG.MAX_AFFECTIVE, total: 100 },
    subjects: subjectReports
  };
}

// ============================================================
// 12) สื่อการสอนประจำวิชา (Materials) — แยกตาม (ห้องเรียน, รายวิชา)
//     คะแนนเกมเป็นเพียงคะแนนกระตุ้นการเรียน ไม่นับรวมเข้าคะแนน 100 เต็มข้างต้น
// ============================================================
function getMaterials(classroomId, subjectId) {
  ensureGameMaterialSeeded_(classroomId, subjectId);
  const rows = readSheetAsObjects_('MATERIAL').filter(function (r) {
    return String(r['รหัสห้อง']) === String(classroomId) && String(r['รหัสวิชา']) === String(subjectId);
  });
  return rows.map(function (r) {
    return {
      id: String(r['รหัสสื่อ']),
      chapter: Number(r['บทที่']) || 0,
      title: String(r['ชื่อสื่อการสอน'] || ''),
      type: String(r['ประเภท'] || 'link'),
      value: String(r['ค่าลิงก์หรือหน้า'] || '')
    };
  }).sort(function (a, b) { return a.chapter - b.chapter || Number(a.id) - Number(b.id); });
}

// เพิ่มสื่อ "เกม" ของบทที่ 2 ให้อัตโนมัติครั้งแรกที่เปิดดู ถ้าชื่อวิชาตรงกับเกมที่มีอยู่ในระบบ และยังไม่เคยเพิ่มมาก่อน
function ensureGameMaterialSeeded_(classroomId, subjectId) {
  const subjectName = getSubjectName_(subjectId);
  const game = CONFIG.GAME_BY_SUBJECT[subjectName];
  if (!game) return;
  const sheet = getSheet_('MATERIAL');
  const already = readSheetAsObjects_('MATERIAL').some(function (r) {
    return String(r['รหัสห้อง']) === String(classroomId) && String(r['รหัสวิชา']) === String(subjectId) && r['ประเภท'] === 'game' && r['ค่าลิงก์หรือหน้า'] === game.page;
  });
  if (already) return;
  const id = nextId_(sheet, 3);
  sheet.appendRow([classroomId, subjectId, id, 2, game.title, 'game', game.page, nowStr_()]);
}

function saveMaterial(classroomId, subjectId, material) {
  const title = String(material.title || '').trim();
  const url = String(material.url || '').trim();
  const chapter = Number(material.chapter) || 1;
  if (!title) return { ok: false, message: 'กรุณาตั้งชื่อสื่อการสอน' };
  if (!url) return { ok: false, message: 'กรุณาใส่ลิงก์สื่อการสอน' };
  const sheet = getSheet_('MATERIAL');
  const id = nextId_(sheet, 3);
  sheet.appendRow([classroomId, subjectId, id, chapter, title, 'link', url, nowStr_()]);
  return { ok: true, id: id };
}

function deleteMaterial(classroomId, subjectId, materialId) {
  const sheet = getSheet_('MATERIAL');
  const removed = removeRowsWhere_(sheet, SHEETS.MATERIAL.headers, function (obj) {
    return String(obj['รหัสห้อง']) === String(classroomId) && String(obj['รหัสวิชา']) === String(subjectId) && String(obj['รหัสสื่อ']) === String(materialId);
  });
  return { ok: removed > 0 };
}

// ============================================================
// 13) คะแนนเกม (ไม่นับรวมเข้าคะแนน 100 เต็ม — ใช้กระตุ้นการเรียนเท่านั้น)
// ============================================================
function recordGameScore(classroomId, subjectId, materialId, playerName, score, timeMs, correctCount) {
  const sheet = getSheet_('GAME');
  const name = String(playerName || '').trim() || 'ผู้เล่นไม่ระบุชื่อ';
  sheet.appendRow([classroomId, subjectId, materialId, nowStr_(), name, Number(score) || 0, Number(timeMs) || 0, Number(correctCount) || 0]);
  return { ok: true };
}

function getGameLeaderboard(classroomId, subjectId, materialId) {
  const rows = readSheetAsObjects_('GAME').filter(function (r) {
    return String(r['รหัสห้อง']) === String(classroomId) && String(r['รหัสวิชา']) === String(subjectId) && String(r['รหัสสื่อ']) === String(materialId);
  });
  rows.sort(function (a, b) { return (Number(b['คะแนน']) || 0) - (Number(a['คะแนน']) || 0); });
  return rows.slice(0, 100).map(function (r) {
    return {
      name: String(r['ชื่อผู้เล่น'] || ''),
      score: Number(r['คะแนน']) || 0,
      timeMs: Number(r['เวลา(ms)']) || 0,
      correctCount: Number(r['ตอบถูก']) || 0,
      when: r['บันทึกเมื่อ']
    };
  });
}
