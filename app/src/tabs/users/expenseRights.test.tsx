/**
 * Job expenses on the screens of ผู้ใช้และสิทธิ์, as markup. They come with ตรวจ/อนุมัติใบเสนอราคา (owner, 28 Dec 2569:
 * only the admins and whoever approves quotations see them), so no screen offers the two capabilities by themselves:
 * a role's boxes follow the check and say so, one person's extras and requests are for the check, a request for them
 * alone sent before this rule can only be refused, and an extra given then (it does nothing) is not listed.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { ReactNode } from 'react';
import { AppProvider } from '../../state';
import { GccEngine, type TeamDir, type TeamUser } from '../../lib/engine';
import { memoryStore } from '../../lib/storage';
import { ALL_CAPS, BUILTIN, CAP, parseRoles, settleCaps, toggleCap, type CapId, type CapSet, type RoleDef } from '../../lib/caps';
import type { Session } from '../../lib/teamSync';
import { RequestDialog } from '../../components/RequestDialog';
import { MyPerms } from '../../components/MyPerms';
import { AccountDialog } from './AccountDialog';
import { Requests } from './Requests';
import { Editor, editStep } from './Roles';

const URL = 'https://script.google.com/macros/s/x/exec';
const VIEW = CAP['view.exp'].label, EDIT = CAP['edit.exp'].label, CHECK = CAP['qt.check'].label;
const ROLES = parseRoles({ admin: { c: Object.fromEntries(Object.keys(ALL_CAPS).map((k) => [k, 1])) }, lead: { n: 'หัวหน้าทีมขาย', c: { 'view.sales': 1, 'view.money': 1, 'qt.check': 1, 'edit.exp': 'own' } } });
const role = (id: string) => ROLES.find((r) => r.id === id) as RoleDef;
const none = () => {};

function page(node: ReactNode, s: Partial<Session> = {}) {
  const e = new GccEngine();
  e.store = memoryStore();
  e.loading = false;
  e.teamCfg = { url: URL, key: '', seq: 0, mode: 'accounts', u: 'mew' };
  e.session = { url: URL, u: 'mew', name: 'หมิว', role: 'admin', tok: 't', exp: Date.now() + 3600e3, rm: false, rid: 'admin', caps: ALL_CAPS, ...s } as Session;
  e.knownRoles = ROLES;
  return renderToStaticMarkup(<AppProvider engine={e}>{node}</AppProvider>);
}
const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
/** One capability's row of the role editor: its box, its line, its scope buttons. */
function row(html: string, label: string) {
  const h = html.split(/(?=<div class="rl-cap[ "])/).find((x) => x.startsWith('<div class="rl-cap') && x.includes(`>${label}</b>`)) || '';
  return { cls: (h.match(/^<div class="([^"]+)"/) || [])[1], on: / checked=""/.test(h), off: /<input[^>]* disabled=""/.test(h), text: text(h), scopes: [...h.matchAll(/<button[^>]*aria-pressed="(\w+)"([^>]*)>([^<]*)/g)].map((m) => [m[3], m[1], !m[2].includes('disabled')]) };
}
const editor = (c: CapSet, r = role('sales'), locked = false) => page(<Editor r={r} cur={c} locked={locked} onChange={none} />);

describe('a role\'s boxes', () => {
  it('พนักงานขาย: neither is ticked nor can be, each says what must be on; ตรวจ/อนุมัติใบเสนอราคา can, and says it brings them', () => {
    const h = editor(BUILTIN.sales.c);
    for (const k of [VIEW, EDIT]) {
      const x = row(h, k);
      expect([x.on, x.off]).toEqual([false, true]);
      expect(x.text).toContain(`ต้องเปิด “${CHECK}” ก่อน`);
    }
    const c = row(h, CHECK);
    expect([c.on, c.off]).toEqual([false, false]);
    expect(c.text).toContain('เห็นและบันทึกค่าใช้จ่ายของงานได้ด้วย');
  });
  it('with the check on: both ticked, not to be unticked by themselves, and why; recording can still be kept to one\'s own jobs', () => {
    const h = editor(settleCaps({ ...BUILTIN.sales.c, 'qt.check': 'all' }));
    for (const k of [VIEW, EDIT]) {
      const x = row(h, k);
      expect([x.on, x.off]).toEqual([true, true]);
      expect(x.text).toContain(`มาพร้อมสิทธิ์ “${CHECK}”`);
    }
    expect(row(h, EDIT).scopes).toEqual([['ทั้งหมด', 'true', true], ['เฉพาะงานของตัวเอง', 'false', true]]);
    // a slip on the check in the middle of an edit does not widen recording: Roles hands Editor what each had (was)
    let ed: { c: CapSet; was: CapSet } = { c: { ...settleCaps({ ...BUILTIN.sales.c, 'qt.check': 'all' }), 'edit.exp': 'own' }, was: {} };
    for (let i = 0; i < 2; i++) ed = editStep(ed, toggleCap(ed.c, 'qt.check', ed.was));
    expect(row(editor(ed.c), EDIT).scopes).toEqual([['ทั้งหมด', 'false', true], ['เฉพาะงานของตัวเอง', 'true', true]]);
    // chosen in this same edit, and a role that had none before: as chosen last
    ed = { c: BUILTIN.sales.c, was: {} };
    ed = editStep(ed, toggleCap(ed.c, 'qt.check', ed.was));
    ed = editStep(ed, { ...ed.c, 'edit.exp': 'own' });
    for (let i = 0; i < 2; i++) ed = editStep(ed, toggleCap(ed.c, 'qt.check', ed.was));
    expect(ed.c['edit.exp']).toBe('own');
    // the rows read as on, not greyed as ones that can't be had
    expect([VIEW, EDIT].map((k) => row(h, k).cls)).toEqual(['rl-cap on chg', 'rl-cap on chg']);
  });
  it('the admin\'s role is locked as before; the other boxes are as before', () => {
    const a = editor(ALL_CAPS, role('admin'), true);
    expect(row(a, EDIT)).toMatchObject({ on: true, off: true, scopes: [['ทั้งหมด', 'true', false], ['เฉพาะงานของตัวเอง', 'false', false]] });
    const h = editor(BUILTIN.sales.c);
    expect(row(h, CAP['view.comm'].label)).toMatchObject({ on: false, off: false });
    expect(row(h, CAP['pay.check'].label)).toMatchObject({ on: false, off: false });
    expect(row(editor({}), CAP['pay.check'].label).text).toContain('ต้องเปิด “ดู Cashflow” ก่อน');
  });
});

const USER = (u: string, name: string, r = 'sales'): TeamUser => ({ u, name, role: r, on: 1, mc: false, ll: '2026-12-01T03:00:00Z', c: '' });
const DIR = (o: Partial<TeamDir>): TeamDir => ({ users: [USER('mew', 'หมิว', 'admin'), USER('ek', 'เอก')], roles: ROLES, grants: {}, reqs: {}, audit: [], v4: true, ...o });

describe('one person\'s extras', () => {
  const dlg = (dir: TeamDir) => text(page(<AccountDialog u={dir.users[1]} dir={dir} self={false} guard="" onClose={none} onSaved={none} onRoles={none} lost={none} />));
  it('an extra for job expenses alone, given before this rule, does nothing and is not listed; one for the check is', () => {
    const t = dlg(DIR({ grants: { ek: { c: [{ k: 'view.exp', s: 'all' }, { k: 'edit.exp', s: 'all' }] } } }));
    expect(t).not.toContain(VIEW);
    expect(t).not.toContain(EDIT);
    expect(t).toContain('ยังไม่มี');
    expect(dlg(DIR({ grants: { ek: { c: [{ k: 'qt.check', s: 'all', until: '2099-12-31' }] } } }))).toContain(`${CHECK} · ถึง 31 ธ.ค. 2642`);
  });
});

describe('a request on the admin\'s page', () => {
  const card = (caps: { k: CapId; s: 'all' | 'own' }[]) => page(<Requests dir={DIR({ reqs: { ek: { id: 'q1', k: 'caps', caps, note: 'ดูแลใบเสนอราคาแทนช่วงลา', at: '2026-12-28T03:00:00Z' } } })} reload={none} lost={none} />);
  const button = (h: string, label: string) => /disabled/.test((h.match(new RegExp(`<button([^>]*)>${label}</button>`)) || [])[1] || 'no button disabled');
  it('for ตรวจ/อนุมัติใบเสนอราคา: what comes with it is named', () => {
    const h = card([{ k: 'qt.check', s: 'all' }]);
    expect(text(h)).toContain(`${CHECK} เห็นและบันทึกค่าใช้จ่ายของงานได้ด้วย`);
    expect([button(h, 'อนุมัติ'), button(h, 'ไม่อนุมัติ')]).toEqual([false, false]);
  });
  it('for job expenses alone (sent before this rule): it can only be refused, and why', () => {
    for (const caps of [[{ k: 'edit.exp' as const, s: 'own' as const }], [{ k: 'view.comm' as const, s: 'all' as const }, { k: 'view.exp' as const, s: 'all' as const }]]) {
      const h = card(caps);
      expect(text(h)).toContain(`สิทธิ์เรื่องค่าใช้จ่ายของงานให้แยกเป็นรายคนไม่ได้แล้ว จะได้พร้อมสิทธิ์ “${CHECK}” เท่านั้น กด ไม่อนุมัติ แล้วให้ เอก ส่งคำขอใหม่`);
      expect([button(h, 'อนุมัติ'), button(h, 'ไม่อนุมัติ')]).toEqual([true, false]);
    }
  });
  it('another request is as before', () => {
    const h = card([{ k: 'view.comm', s: 'all' }]);
    expect(text(h)).not.toContain('ค่าใช้จ่าย');
    expect([button(h, 'อนุมัติ'), button(h, 'ไม่อนุมัติ')]).toEqual([false, false]);
  });
});

describe('asking, and one\'s own rights', () => {
  const SALES: Partial<Session> = { u: 'ek', name: 'เอก', role: 'sales', rid: 'sales', caps: BUILTIN.sales.c, g: {} };
  it('the request dialog offers the check (and says what comes with it), never the two by themselves; one asked before is not counted', () => {
    const h = page(<RequestDialog onClose={none} />, { ...SALES, req: { st: 'p', id: 'q1', k: 'caps', caps: [{ k: 'edit.exp', s: 'own' }, { k: 'view.comm', s: 'all' }], note: 'x', at: '' } });
    const offered = [...h.matchAll(/<b>([^<]+)<\/b>/g)].map((m) => m[1]);
    expect(offered).toContain(CHECK);
    expect(offered).toContain(CAP['pay.check'].label);
    for (const k of [VIEW, EDIT]) expect(offered).not.toContain(k);
    expect(text(h)).toContain(`${CHECK} กด อนุมัติ ว่าข้อมูลถูกต้อง หรือ ส่งกลับแก้ไข · เห็นและบันทึกค่าใช้จ่ายของงานได้ด้วย`);
    expect(text(h)).toContain('เลือกแล้ว 1 รายการ');
  });
  it('สิทธิ์ของฉัน: a salesperson cannot; given the check until a date, the two run out the same day; an older extra for them alone is not listed', () => {
    const can = (h: string) => text(h.slice(h.indexOf('สิ่งที่คุณทำได้'), h.indexOf('ทำไม่ได้')));
    expect(can(page(<MyPerms onClose={none} />, SALES))).not.toContain('ค่าใช้จ่าย');
    const g = { c: [{ k: 'qt.check' as const, s: 'all' as const, until: '2099-12-31' }] };
    const h = page(<MyPerms onClose={none} />, { ...SALES, caps: settleCaps({ ...BUILTIN.sales.c, 'qt.check': 'all' }), g });
    for (const k of [CHECK, VIEW, EDIT]) expect(can(h)).toContain(`${k} สิทธิ์เพิ่ม ถึง 31 ธ.ค. 2642`);
    const old = page(<MyPerms onClose={none} />, { ...SALES, g: { c: [{ k: 'view.exp' }] } });
    expect(text(old.slice(0, old.indexOf('ทำไม่ได้')))).not.toContain('ค่าใช้จ่าย');
  });
});
