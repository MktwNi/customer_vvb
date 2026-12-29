/**
 * Picking who looks after a job (components/OwnerPick.tsx): one popover for its ผู้ดูแลหลัก and its ผู้ดูแลรอง. Rendered with
 * react-dom/server (no DOM here); what a pick does is read from the box's own elements.
 */
import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { CoList, OwnerBox, OwnerNames, type OwnerBoxProps } from './OwnerPick';
import { SelList, type SelOpt } from './Select';
import type { People } from '../lib/owners';

type El<P = any> = ReactElement<P>;
/** The first element of this type in a tree (its own parts are not opened). */
function find(node: ReactNode, type: unknown): El | undefined {
  if (Array.isArray(node)) return node.map((x) => find(x, type)).find(Boolean);
  if (!isValidElement(node)) return undefined;
  const el = node as El;
  return el.type === type ? el : find(el.props.children, type);
}
const words = (h: string) => h.replace(/<!-- -->/g, '').replace(/<span class="th-w">([^<]*)<\/span>/g, '$1').replace(/<wbr\/>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const NAMES = ['สมชาย', 'มาลี', 'วิชัย'];

function box(p: Partial<OwnerBoxProps> = {}) {
  const onPick = vi.fn(), onTab = vi.fn(), onClose = vi.fn();
  const el = OwnerBox({ id: 'x', value: { resp: 'สมชาย', co: ['มาลี'] }, names: NAMES, tab: 'main', none: 'ไม่ระบุ', onPick, onTab, onClose, ...p });
  return { el, h: renderToStaticMarkup(el), onPick, onTab, onClose };
}
const pressed = (h: string) => /<button type="button" aria-pressed="true">(.*?)<\/button>/.exec(h)?.[1].replace(/<[^>]+>/g, ' ');

describe('ผู้ดูแลหลัก', () => {
  const opts = (p?: Partial<OwnerBoxProps>) => find(box(p).el, SelList)!.props as { value: string; options: SelOpt[]; onPick: (v: string) => void };
  it('one list, the one now ticked, the others said to be ผู้ดูแลรอง', () => {
    const l = opts();
    expect(l.value).toBe('สมชาย');
    expect(l.options.map((o) => [o.v, o.label, o.n])).toEqual([['สมชาย', 'สมชาย', undefined], ['มาลี', 'มาลี', 'ผู้ดูแลรอง'], ['วิชัย', 'วิชัย', undefined], ['', 'ไม่ระบุ', undefined]]);
    expect(pressed(box().h)).toBe('ผู้ดูแลหลัก');
  });
  it('one click picks and asks for the list to be closed: someone new takes the place of the old one', () => {
    const b = box();
    find(b.el, SelList)!.props.onPick('วิชัย');
    expect(b.onPick).toHaveBeenCalledWith({ resp: 'วิชัย', co: ['มาลี'] });
    expect(b.onClose).toHaveBeenCalledTimes(1);
  });
  it('one of the others changes places with the old one', () => {
    const b = box();
    find(b.el, SelList)!.props.onPick('มาลี');
    expect(b.onPick).toHaveBeenCalledWith({ resp: 'มาลี', co: ['สมชาย'] });
  });
  it('the one already picked: nothing is saved, the list is asked to close', () => {
    const b = box();
    find(b.el, SelList)!.props.onPick('สมชาย');
    expect(b.onPick).not.toHaveBeenCalled();
    expect(b.onClose).toHaveBeenCalledTimes(1);
  });
  it('nobody can be picked only when there is no ผู้ดูแลรอง: the job would have others and no main one', () => {
    expect(opts().options.at(-1)).toMatchObject({ v: '', disabled: true, sub: 'มีผู้ดูแลรองอยู่ เอาออกก่อน' });
    const one = opts({ value: { resp: 'สมชาย' } }).options.at(-1)!;
    expect([one.disabled, one.sub]).toEqual([false, undefined]);
  });
  it('a name that is on the job but not in the list is offered too, and one written another way is the same person', () => {
    expect(opts({ value: { resp: 'สุดา', co: ['ก้อง'] } }).options.map((o) => o.v)).toEqual(['สมชาย', 'มาลี', 'วิชัย', 'ก้อง', 'สุดา', '']);
    const l = opts({ value: { resp: 'malee' }, names: ['Malee', 'สมชาย'] });
    expect(l.value).toBe('Malee');
    expect(l.options.map((o) => o.v)).toEqual(['Malee', 'สมชาย', '']);
  });
});

describe('ผู้ดูแลรอง', () => {
  it('a tick for everyone but the main one, who is in the list and said to be it', () => {
    const { h } = box({ tab: 'co' });
    const rows = h.split('<label').slice(1).map((r) => [words('<label' + r), /<input[^>]*\bchecked/.test(r), /<input[^>]*\bdisabled/.test(r)]);
    expect(rows).toEqual([['ส สมชาย ผู้ดูแลหลัก', false, true], ['ม มาลี', true, false], ['ว วิชัย', false, false]]);
    expect(words(pressed(h)!)).toBe('ผู้ดูแลรอง 1');
  });
  it('a tick adds one or takes one off, and does not ask for the list to be closed', () => {
    const b = box({ tab: 'co' }), l = find(b.el, CoList)!.props;
    l.onToggle('วิชัย');
    expect(b.onPick).toHaveBeenLastCalledWith({ resp: 'สมชาย', co: ['มาลี', 'วิชัย'] });
    l.onToggle('มาลี');
    expect(b.onPick).toHaveBeenLastCalledWith({ resp: 'สมชาย', co: [] });
    expect(b.onClose).not.toHaveBeenCalled();
  });
  it('without a main one, says to pick that one first', () => {
    const b = box({ tab: 'co', value: { resp: '' } });
    expect(find(b.el, CoList)).toBeUndefined();
    expect(words(b.h)).toContain('เลือกผู้ดูแลหลักก่อน');
  });
  it('a letter typed on the closed button: the first focus is the first name of it that can be ticked', () => {
    const at = (seed: string, names = ['สมชาย', 'Arisa Somsri', 'มาลี', 'สุดา', 'สมหญิง'], value: People = { resp: 'สมชาย' }) => {
      const { h } = box({ tab: 'co', onTab: undefined, value, names, seed });
      return h.split('<label').slice(1).filter((r) => /<input[^>]*\bdata-autofocus/.test(r)).map((r) => words('<label' + r));
    };
    expect(at('ส')).toEqual(['ส สุดา']); // (สมชาย is the main one: no tick of his to land on)
    expect(at('s')).toEqual(['A Arisa Somsri']); // (as the list of the main one does: any word of the name, capital or not)
    expect(at('ก')).toEqual([]);
    expect(at('')).toEqual([]);
    const ten = Array.from({ length: 10 }, (_, i) => `คนที่${i}`);
    expect(at('ส', ['สมชาย', 'สุดา'], { resp: 'สมชาย', co: ten })).toEqual([]); // (full: สุดา cannot be ticked)
  });
  it('someone whose account is off, taken off while the list is open, can be ticked again: the names are those of its opening', () => {
    const b = box({ tab: 'co', value: { resp: 'สมชาย' }, names: [...NAMES, 'ก้อง'], why: (x) => (x === 'ก้อง' ? 'off' : '') });
    const row = b.h.split('<label').find((r) => r.includes('ก้อง'))!;
    expect(words('<label' + row)).toBe('ก ก้อง ปิดบัญชีแล้ว');
    expect(row).not.toMatch(/<input[^>]*\b(checked|disabled)/);
    find(b.el, CoList)!.props.onToggle('ก้อง');
    expect(b.onPick).toHaveBeenCalledWith({ resp: 'สมชาย', co: ['ก้อง'] });
  });
  it('ten are the most: the rest cannot be ticked, and it says so', () => {
    const co = Array.from({ length: 10 }, (_, i) => `คนที่${i}`), { h } = box({ tab: 'co', value: { resp: 'สมชาย', co } });
    const row = (name: string) => h.split('<label').find((r) => r.includes(`>${name}<`))!;
    expect(row('มาลี')).toMatch(/<input[^>]*\bdisabled/);
    expect(row('คนที่3')).not.toMatch(/<input[^>]*\bdisabled/);
    expect(words(h)).toContain('เลือกได้ไม่เกิน 10 คน');
    expect(words(box({ tab: 'co' }).h)).not.toContain('เลือกได้ไม่เกิน');
  });
  it('that limit is tied to the ticks, in a part of the page that is there before it (a screen reader says it when it comes)', () => {
    const co = Array.from({ length: 10 }, (_, i) => `คนที่${i}`), full = box({ tab: 'co', value: { resp: 'สมชาย', co } }).h, some = box({ tab: 'co' }).h;
    const id = /role="group" aria-label="ผู้ดูแลรอง" aria-describedby="([^"]+)"/.exec(full)?.[1];
    expect(id).toBeTruthy();
    expect(full).toContain(`<div role="status"><p id="${id}" class="own-note">`);
    expect(some).toContain('<div role="status"></div>');
    expect(some).not.toContain('aria-describedby');
  });
  it('its two notes are written in whole Thai words', () => {
    const co = Array.from({ length: 10 }, (_, i) => `คนที่${i}`);
    const note = (value: People) => /<p[^>]*class="own-note">([\s\S]*?)<\/p>/.exec(box({ tab: 'co', value }).h)![1];
    for (const x of [note({ resp: '' }), note({ resp: 'สมชาย', co })]) expect(x).toContain('<span class="th-w">เลือก</span>');
  });
  it('alone (the job panel): the ticks without the two tabs', () => {
    const { h } = box({ tab: 'co', onTab: undefined });
    expect(h).not.toContain('aria-pressed');
    expect(h).toContain('type="checkbox"');
  });
});

describe('a name with its surname', () => {
  const full = 'สมหญิง พัฒนาการณ์กุลชัย', parts = '<span class="own-p">สมหญิง</span> <span class="own-p">พัฒนาการณ์กุลชัย</span>';
  it.each(['main', 'co'] as const)('stands whole in the list, on two lines where one is too short: it breaks between the two (%s)', (tab) => {
    expect(box({ tab, value: { resp: 'สมชาย', co: [full] } }).h).toContain(parts);
    expect(box({ tab, value: { resp: full, co: ['มาลี'] } }).h).toContain(parts);
  });
  it('… and is still one name for the letters typed in the list', () => {
    const l = find(box({ value: { resp: full } }).el, SelList)!.props.options as SelOpt[];
    expect(l.map((o) => o.label)).toEqual([...NAMES, full, 'ไม่ระบุ']);
  });
});

describe('someone without an account', () => {
  const why = (x: string) => (x === 'กานดา' ? 'none' : x === 'ก้อง' ? 'off' : '');
  const value = { resp: 'กานดา', co: ['ก้อง'] };
  it('is said so under the name in both lists, and stays as the job has them until taken off', () => {
    const l = find(box({ value, why }).el, SelList)!.props.options as SelOpt[];
    expect(l.map((o) => [o.v, o.sub, o.n])).toEqual([
      ['สมชาย', undefined, undefined], ['มาลี', undefined, undefined], ['วิชัย', undefined, undefined],
      ['ก้อง', 'ปิดบัญชีแล้ว', 'ผู้ดูแลรอง'], ['กานดา', 'ยังไม่มีบัญชี', undefined], ['', 'มีผู้ดูแลรองอยู่ เอาออกก่อน', undefined],
    ]);
    const rows = box({ value, why, tab: 'co' }).h.split('<label').slice(1).map((r) => words('<label' + r));
    expect(rows).toEqual(['ส สมชาย', 'ม มาลี', 'ว วิชัย', 'ก ก้อง ปิดบัญชีแล้ว', 'ก กานดา ยังไม่มีบัญชี ผู้ดูแลหลัก']);
  });
  it('a line under either list says whom it offers; not where nobody is told of', () => {
    for (const tab of ['main', 'co'] as const) expect(words(box({ tab, foot: <p>เลือกได้เฉพาะคนที่มีบัญชี</p> }).h)).toMatch(/เลือกได้เฉพาะคนที่มีบัญชี$/);
  });
});

describe('the names in a narrow cell', () => {
  const cell = (d: { resp: string; co?: string[] }) => words(renderToStaticMarkup(<OwnerNames d={d} none="มอบหมาย" />));
  it('one person alone is the name and nothing around it: the cell looks as it did before ผู้ดูแลรอง', () => {
    expect(renderToStaticMarkup(<OwnerNames d={{ resp: 'สมชาย' }} none="มอบหมาย" />)).toBe('สมชาย');
    expect(renderToStaticMarkup(<OwnerNames d={{ resp: '' }} none="มอบหมาย" />)).toBe('มอบหมาย');
  });
  it('the main one, and under it who else: one name, and how many more', () => {
    expect(cell({ resp: 'สมชาย' })).toBe('สมชาย');
    expect(cell({ resp: 'สมชาย', co: ['มาลี'] })).toBe('สมชาย มาลี');
    expect(cell({ resp: 'สมชาย', co: ['มาลี', 'วิชัย', 'สุดา'] })).toBe('สมชาย มาลี +2');
    expect(cell({ resp: '' })).toBe('มอบหมาย');
  });
});
