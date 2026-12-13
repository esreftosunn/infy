// Excel (.xlsx) ve CSV dışa aktarma: bağımlılıksız, yalnızca gerekli OOXML parçaları.
// CSV Türkçe Excel'in beklediği gibi noktalı virgül ayraçlı ve UTF-8 BOM'lu yazılır (Türkçe karakterler bozulmaz).
import { writeZip } from './zip.js';

const xmlEsc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
// Formül enjeksiyonu: =, +, -, @ ile başlayan metin hücreleri Excel'de formül sayılmasın
const safeText = (v) => { const s = String(v); return /^[=+\-@\t\r]/.test(s) && !/^-?\d+([.,]\d+)?$/.test(s) ? "'" + s : s; };

export function toCsv(header, rows) {
  const cell = (v) => { if (v == null) return ''; const s = typeof v === 'number' ? String(v).replace('.', ',') : safeText(v); return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  return Buffer.from('﻿' + [header, ...rows].map((r) => r.map(cell).join(';')).join('\r\n') + '\r\n', 'utf8');
}

const colName = (i) => { let s = ''; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
function sheetXml(header, rows) {
  const all = [header, ...rows];
  const widths = header.map((_, c) => Math.min(60, Math.max(8, ...all.slice(0, 300).map((r) => String(r[c] ?? '').length + 2))));
  const cols = `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>`;
  const rowsXml = all.map((r, ri) => `<row r="${ri + 1}">${r.map((v, ci) => {
    const ref = colName(ci) + (ri + 1); const st = ri === 0 ? ' s="1"' : '';
    if (v == null || v === '') return ri === 0 ? `<c r="${ref}"${st}/>` : '';
    if (typeof v === 'number' && Number.isFinite(v)) return `<c r="${ref}"${st}><v>${v}</v></c>`;
    return `<c r="${ref}" t="inlineStr"${st}><is><t xml:space="preserve">${xmlEsc(v)}</t></is></c>`;
  }).join('')}</row>`).join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>${cols}<sheetData>${rowsXml}</sheetData>${all.length > 1 ? `<autoFilter ref="A1:${colName(header.length - 1)}${all.length}"/>` : ''}</worksheet>`;
}

// sheets: [{ name, header: [...], rows: [[...]] }]
export function toXlsx(sheets) {
  const names = sheets.map((s, i) => String(s.name || `Sayfa${i + 1}`).replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || `Sayfa${i + 1}`);
  const files = [
    { name: '[Content_Types].xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>` },
    { name: '_rels/.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>` },
    { name: 'xl/workbook.xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names.map((n, i) => `<sheet name="${xmlEsc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>` },
    { name: 'xl/_rels/workbook.xml.rels', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>` },
    { name: 'xl/styles.xml', data: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFDE8F3"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="2"><xf/><xf fontId="1" fillId="2" applyFont="1" applyFill="1"/></cellXfs></styleSheet>` },
    ...sheets.map((s, i) => ({ name: `xl/worksheets/sheet${i + 1}.xml`, data: sheetXml(s.header, s.rows) })),
  ];
  return writeZip(files);
}

export const XLSX_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
export const CSV_TYPE = 'text/csv; charset=utf-8';
// Tek sayfa ya da çok sayfa: CSV'de yalnızca ilk sayfa (ya da birleştirilmiş görünüm) yazılır
export function tableFile(format, baseName, sheets) {
  const safe = String(baseName).replace(/[^a-zA-Z0-9ğüşıöçĞÜŞİÖÇ._-]+/g, '_').slice(0, 80) || 'infy';
  if (format === 'csv') return { __file: toCsv(sheets[0].header, sheets[0].rows), filename: safe + '.csv', type: CSV_TYPE };
  return { __file: toXlsx(sheets), filename: safe + '.xlsx', type: XLSX_TYPE };
}

// Başlık eşleştirme yardımcısı: Türkçe karakter ve büyük/küçük harf duyarsız
export const hNorm = (s) => String(s ?? '').replace(/İ/g, 'i').replace(/I/g, 'ı').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/ı/g, 'i').replace(/[^a-z0-9@]+/g, ' ').trim();
// rows[0] başlık; alias: { alan: ['başlık', 'eş anlamlı', ...] } → [{alan: değer}]
export function mapTable(rows, alias) {
  if (!rows?.length) return { items: [], missing: Object.keys(alias) };
  const head = rows[0].map(hNorm); const idx = {};
  for (const [k, names] of Object.entries(alias)) { const ns = names.map(hNorm); const i = head.findIndex((h) => ns.includes(h)); const j = i >= 0 ? i : head.findIndex((h) => ns.some((n) => n.length >= 4 && h.startsWith(n))); if (j >= 0) idx[k] = j; }
  const items = rows.slice(1).map((r, n) => ({ _row: n + 2, ...Object.fromEntries(Object.entries(idx).map(([k, i]) => [k, typeof r[i] === 'string' ? r[i].trim().replace(/^'(?=[=+\-@])/, '') : r[i]])) }))
    .filter((x) => Object.keys(x).some((k) => k !== '_row' && x[k] !== '' && x[k] != null));
  return { items, found: Object.keys(idx), missing: Object.keys(alias).filter((k) => !(k in idx)) };
}
