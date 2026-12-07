import { useMemo, useState } from 'react';
import { useApp } from '../state';
import { Status } from '../components/ui';
import { Icon } from '../components/icons';
import { downloadBlob, fmtN } from '../lib/format';
import type { Order } from '../lib/event';
import {
  IMP_FIELDS, IMP_MAX, IMP_TEMPLATE_HEAD, IMP_TEMPLATE_HELP, checkRows, emailOf, guessMap, headerRow, mapMiss, phoneOf, planOrders, readRows, rowCounts,
  type ImpField, type ImpMap, type ImpRow,
} from '../lib/evImport';
import { sheetGrid, sheetNames } from '../lib/registryXlsx';
import { csvGrid, decodeTrackerText } from '../lib/sales';
import { colName, xlsxBlob } from '../lib/xlsx';
import { Missing, Sec, usePanel } from './EventEdit';

/**
 * นำเข้าผู้สมัครจาก Excel, in a panel beside the run's registrations (lib/evImport.ts does the reading and judging):
 * 1 the file, 2 which column is which, 3 every row and what becomes of it, then one button that adds the ready ones.
 */

type Grid = { rowNo: number; cells: string[] }[];
interface Loaded { file: string; sheets: string[]; sheet: string; grid: Grid }

/** A sheet's rows, or why the file cannot be read. */
async function gridOf(f: File, sheet?: string): Promise<{ sheets: string[]; sheet: string; grid: Grid }> {
  const low = f.name.toLowerCase();
  if (low.endsWith('.xls')) throw new Error('ไฟล์ .xls รุ่นเก่า: เปิดใน Excel แล้วบันทึกเป็น .xlsx ก่อน');
  if (low.endsWith('.csv')) {
    const { text } = decodeTrackerText(await f.arrayBuffer());
    return { sheets: [], sheet: '', grid: csvGrid(text).map((cells, i) => ({ rowNo: i + 1, cells })).filter((r) => r.cells.some((x) => x.trim())) };
  }
  if (!low.endsWith('.xlsx')) throw new Error('ใช้ไฟล์ Excel (.xlsx) หรือ CSV');
  const sheets = await sheetNames(f);
  if (!sheets.length) throw new Error('ไม่พบชีตในไฟล์นี้');
  if (sheet) return { sheets, sheet, grid: await sheetGrid(f, sheet) };
  // the first sheet whose header names at least two of the columns, else the first sheet
  for (const s of sheets) {
    const grid = await sheetGrid(f, s);
    const h = headerRow(grid.map((r) => r.cells));
    if (Object.keys(guessMap(grid[h]?.cells || [])).length >= 2) return { sheets, sheet: s, grid };
  }
  return { sheets, sheet: sheets[0], grid: await sheetGrid(f, sheets[0]) };
}

/** The template: the columns to fill in on the first sheet, what each means on the second. */
async function template() {
  const blob = await xlsxBlob([
    { name: 'รายชื่อผู้สมัคร', head: IMP_TEMPLATE_HEAD, rows: [], widths: [12, 28, 16, 28, 36, 20, 28] },
    { name: 'คำอธิบาย', head: ['คอลัมน์', 'ใส่อะไร', 'จำเป็นไหม'], rows: IMP_TEMPLATE_HELP, widths: [28, 60, 20] },
  ]);
  downloadBlob(blob, 'แบบฟอร์มรายชื่อผู้สมัคร.xlsx');
}

const ST: Record<ImpRow['st'], ['ok' | 'wait' | 'bad', string]> = { ok: ['ok', 'นำเข้า'], dup: ['wait', 'ข้าม'], twice: ['wait', 'ข้าม'], bad: ['bad', 'ไม่นำเข้า'] };
const ORDER: Record<ImpRow['st'], number> = { bad: 0, twice: 1, dup: 2, ok: 3 };
const SHOW = 100;

export function ImportPanel({ run, price, others, onClose, onDone }: {
  run: string; price: number; others: Order[]; onClose: () => void; onDone: (made: { people: number; orders: number }) => void;
}) {
  const { engine: e } = useApp();
  const ref = usePanel(onClose);
  const [file, setFile] = useState<File | null>(null);
  const [got, setGot] = useState<Loaded | null>(null);
  const [map, setMap] = useState<ImpMap>({});
  const [head, setHead] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const load = async (f: File, sheet?: string) => {
    setBusy(true);
    setErr('');
    try {
      const g = await gridOf(f, sheet);
      const h = headerRow(g.grid.map((r) => r.cells));
      const n = g.grid.length - h - 1;
      if (n > IMP_MAX) throw new Error(`ไฟล์นี้มี ${fmtN(n)} แถว นำเข้าได้ครั้งละไม่เกิน ${fmtN(IMP_MAX)} คน แบ่งไฟล์แล้วนำเข้าทีละส่วน`);
      setFile(f);
      setGot({ file: f.name, ...g });
      setHead(h);
      setMap(guessMap(g.grid[h]?.cells || []));
    } catch (x) {
      setErr(x instanceof Error && x.message ? x.message : 'อ่านไฟล์นี้ไม่ได้ ลองบันทึกเป็น .xlsx ใหม่');
    } finally {
      setBusy(false);
    }
  };

  const heads = got?.grid[head]?.cells || [];
  const first = got?.grid[head + 1]?.cells || [];
  const miss = got ? mapMiss(map) : [];
  const rows = useMemo(() => (got && !mapMiss(map).length ? checkRows(readRows(got.grid, head, map), others) : []), [got, head, map, others]);
  const plan = useMemo(() => planOrders(rows, price), [rows, price]);
  const c = rowCounts(rows);
  const cos = plan.filter((o) => o.juristic).length, alone = plan.length - cos;
  const shown = [...rows].sort((a, b) => ORDER[a.st] - ORDER[b.st] || a.line - b.line);
  // ชื่อ and นามสกุล apart only for a file without a whole-name column
  const fields = IMP_FIELDS.filter((f) => (map.name !== undefined ? f.k !== 'first' && f.k !== 'last' : true));
  const setCol = (k: ImpField, v: string) =>
    setMap((m) => {
      const next = { ...m };
      if (v === '') delete next[k];
      else next[k] = +v;
      if (k === 'name' && v !== '') {
        delete next.first;
        delete next.last;
      }
      return next;
    });

  const save = () => {
    if (!plan.length || busy) return;
    const made = e.saveOrders(run, plan.map((o) => ({
      payer: o.payer, juristic: o.juristic, gcc: '', amount: o.amount, doc: '', pay: 'reg', wht: o.juristic ? 'later' : 'none', src: '',
      people: o.people, consent: { course: true, news: false, sales: false },
    })));
    if (!made.length) {
      setErr('นำเข้าไม่ได้ บัญชีนี้อาจไม่มีสิทธิ์ แก้ไขคอร์สอบรม');
      return;
    }
    onDone({ people: made.reduce((n, o) => n + o.people.length, 0), orders: made.length });
  };

  return (
    <>
      <div className="dlg-back" onClick={onClose} />
      <aside ref={ref} className="cn-panel ev-pn" role="dialog" aria-modal="true" aria-labelledby="evi-t" tabIndex={-1}>
        <div className="cn-ph">
          <h2 id="evi-t">นำเข้าผู้สมัครจาก Excel</h2>
          <button type="button" className="quiet" onClick={onClose}>ปิด</button>
        </div>
        <Sec n={1} id="evi-f" title="เลือกไฟล์" hint="ไฟล์ Excel (.xlsx) หรือ CSV หนึ่งแถวคือผู้เรียนหนึ่งคน มีหัวคอลัมน์อยู่แถวบน ใช้ไฟล์คำตอบจาก Google Form ได้เลย">
          <div className="ev-imp-f">
            <label className={'btn' + (got ? '' : ' pri')}>
              <Icon name="upload" size={18} />{got ? 'เปลี่ยนไฟล์' : 'เลือกไฟล์'}
              <input
                type="file"
                className="sr-only"
                accept=".xlsx,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
                onChange={(ev) => {
                  const f = ev.target.files?.[0];
                  ev.target.value = '';
                  if (f) void load(f);
                }}
              />
            </label>
            <button type="button" className="lnk" onClick={() => void template()}>ดาวน์โหลดแบบฟอร์ม Excel</button>
          </div>
          {busy && <p className="ev-sf-hint" role="status">กำลังอ่านไฟล์…</p>}
          {got && !busy && (
            <p className="ev-sf-hint" role="status">
              <b className="ev-nm">{got.file}</b> · {fmtN(Math.max(0, got.grid.length - head - 1))} แถว{heads.length ? ` · หัวคอลัมน์อยู่แถว ${got.grid[head].rowNo}` : ''}
            </p>
          )}
          {got && got.sheets.length > 1 && (
            <label className="cn-f">
              <span className="cn-l">ชีต</span>
              <select className="fld" value={got.sheet} onChange={(ev) => file && void load(file, ev.target.value)}>
                {got.sheets.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </label>
          )}
          {err && <p className="ev-need" role="alert">{err}</p>}
        </Sec>
        {got && heads.length > 0 && (
          <Sec n={2} id="evi-m" title="จับคู่คอลัมน์" hint="ระบบเลือกจากหัวคอลัมน์ให้แล้ว ตรวจว่าถูกต้อง เปลี่ยนได้ถ้าไม่ตรง">
            <div className="ev-map">
              {fields.map((f) => {
                const i = map[f.k];
                const raw = i === undefined ? '' : (first[i] || '').trim();
                const ex = f.k === 'phone' ? phoneOf(raw) || raw : f.k === 'email' ? emailOf(raw) : raw;
                return (
                  <div className="ev-map-r" key={f.k}>
                    <label className="cn-l" htmlFor={'evi-c-' + f.k}>{f.label}</label>
                    <div className="ev-map-v">
                      <select id={'evi-c-' + f.k} className="fld" value={i === undefined ? '' : String(i)} onChange={(ev) => setCol(f.k, ev.target.value)}>
                        <option value="">ไม่ใช้</option>
                        {heads.map((h, j) => (h.trim() ? <option key={j} value={j}>{colName(j)} · {h.trim().slice(0, 60)}</option> : null))}
                      </select>
                      {ex && <small className="ev-t2">เช่น {ex.slice(0, 60)}</small>}
                    </div>
                  </div>
                );
              })}
            </div>
            <Missing list={miss} />
          </Sec>
        )}
        {got && heads.length > 0 && !miss.length && (
          <Sec n={3} id="evi-c" title="ตรวจรายชื่อ" hint={rows.length ? undefined : 'ไม่พบรายชื่อใต้หัวคอลัมน์'}>
            {rows.length > 0 && (
              <>
                <div className="ev-imp-sum">
                  <span><b className="ev-imp-n">{fmtN(c.ok)}</b> คน พร้อมนำเข้า</span>
                  {c.dup > 0 && <span>มีในรุ่นแล้ว {fmtN(c.dup)}</span>}
                  {c.twice > 0 && <span>ซ้ำในไฟล์ {fmtN(c.twice)}</span>}
                  {c.bad > 0 && <span className="ev-warn">ข้อมูลไม่พอ {fmtN(c.bad)}</span>}
                </div>
                {plan.length > 0 && (
                  <p className="ev-sf-hint">
                    จะเพิ่มเป็น {fmtN(plan.length)} รายการผู้จ่ายเงิน
                    {cos > 0 && ` · บริษัท ${fmtN(cos)} รายการ`}
                    {alone > 0 && ` · จ่ายเอง ${fmtN(alone)} คน`}
                    {' '}สถานะ สมัครแล้ว ยอดตามราคาปกติ {fmtN(price)} บาทต่อคน แก้การชำระเงินทีละรายการได้ภายหลัง
                  </p>
                )}
                {!plan.length && <p className="ev-sf-hint">ไม่มีรายชื่อใหม่ให้นำเข้าจากไฟล์นี้</p>}
                {c.bad > 0 && <p className="ev-sf-hint">แถวที่ข้อมูลไม่พอจะไม่ถูกนำเข้า แก้ในไฟล์แล้วนำเข้าอีกครั้งได้ คนที่นำเข้าแล้วจะถูกข้ามให้เอง</p>}
                <ul className="ev-imp-list">
                  {shown.slice(0, SHOW).map((r) => {
                    const contact = [r.phone, r.email].filter(Boolean).join(' · ');
                    return (
                      <li key={r.line} className={'ev-imp-r ' + r.st}>
                        <span className="ev-grow">
                          <span className="ev-nm">
                            <small className="ev-imp-line">แถว {r.line}</small>
                            {r.name ? (r.pre ? `${r.pre} ${r.name}` : r.name) : 'ไม่มีชื่อ'}
                          </span>
                          <small className="ev-t2">{[contact, r.company || 'จ่ายเอง'].filter(Boolean).join(' · ')}</small>
                          {r.why && <small className={'ev-t2' + (r.st === 'bad' ? ' ev-need' : '')}>{r.why}</small>}
                        </span>
                        <Status kind={ST[r.st][0]}>{ST[r.st][1]}</Status>
                      </li>
                    );
                  })}
                </ul>
                {shown.length > SHOW && <p className="ev-sf-hint">และอีก {fmtN(shown.length - SHOW)} แถว</p>}
              </>
            )}
          </Sec>
        )}
        <div className="cn-foot">
          <span className="ev-grow" />
          <button type="button" className="quiet" onClick={onClose}>ยกเลิก</button>
          <button type="button" className="btn pri" disabled={!plan.length || busy} onClick={save}>
            {plan.length ? `นำเข้า ${fmtN(c.ok)} คน` : 'นำเข้า'}
          </button>
        </div>
      </aside>
    </>
  );
}
