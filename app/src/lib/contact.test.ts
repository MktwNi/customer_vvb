/**
 * A company's contacts as text (lib/contact.ts): the numbers and addresses in it, what an edit put in and took out, and that
 * edit done on another person's version of the text. Every number and address here is made up.
 */
import { describe, expect, it } from 'vitest';
import { contactKeys, editText, editedField, emailKey, lineHref, phoneKey, phoneText, socialHref, takenOut, textEdit, type ContactValues } from './contact';

describe('phone numbers', () => {
  it('reads one number however it is written: country code, brackets, a range or an extension after it', () => {
    for (const s of ['02-000-1234', '0-2000-1234', '+66 2000 1234', '+66 (0) 2000 1234', '+66(0)2-000-1234', '(02) 000 1234', '0-2000-1234-9', '0-2000-1234-55', '02 000 1234 ต่อ 55', '66)2000-1234']) expect(phoneKey(s), s).toBe('020001234');
    for (const s of ['081-000-1234', '0810001234', '+66 81 000 1234', '08-1000-1234']) expect(phoneKey(s), s).toBe('0810001234');
    for (const s of ['038-000-123', '+66 38 000 123', '038000123']) expect(phoneKey(s), s).toBe('038000123');
  });
  it('takes nothing that is not a whole Thai number', () => {
    for (const s of ['', '1234', '02-000-12', 'ไม่มี', '+1 202 555 0100', '00000000000']) expect(phoneKey(s), s).toBe('');
  });
  it('does not make a number of one with a digit too many', () => {
    for (const s of ['0200012345', '02-0001-2345', '08100012345', '+66 2000 12345', '038-000-1234']) expect(phoneKey(s), s).toBe('');
  });
  it('writes them one way', () => {
    expect(phoneText('020001234')).toBe('02-000-1234');
    expect(phoneText('038000123')).toBe('038-000-123');
    expect(phoneText('0810001234')).toBe('081-000-1234');
  });
  it('finds every number a company already has, whatever separates them', () => {
    expect(contactKeys.phone('0-2000-1234, 0-2000-1235 | 081-0001234')).toEqual(['020001234', '020001235', '0810001234']);
    expect(contactKeys.phone('02-000-1234 081-000-1234')).toEqual(['020001234', '0810001234']);
    expect(contactKeys.phone('0-2000-1234-9 / 0-2000-1300')).toEqual(['020001234', '020001300']);
    expect(contactKeys.phone('')).toEqual([]);
  });
});

describe('e-mail addresses', () => {
  it('are compared without their case, and only a whole address is one', () => {
    expect(emailKey(' Sales@Example.com ')).toBe('sales@example.com');
    expect(emailKey('sales@example')).toBe('');
    expect(emailKey('a@example.com b@example.com')).toBe('');
  });
  it('are found in a text whatever separates them', () => {
    expect(contactKeys.email('a@example.com, B@example.com | c@example.com/d@example.com e@example.com')).toEqual(['a@example.com', 'b@example.com', 'c@example.com', 'd@example.com', 'e@example.com']);
  });
});

describe('what a person takes out of a company\'s contacts', () => {
  const v = (o: Partial<ContactValues>) => ({ phone: '', email: '', web: '', line: '', fb: '', ...o });
  it('is each number and address that is no longer there, and each field left empty', () => {
    const from = v({ phone: '02-000-1234 | 038-000-123', email: 'a@example.com, b@example.com', web: 'https://www.example.com', line: '@example', fb: 'x' });
    expect(takenOut(from, v({ phone: '0-2000-1234', email: 'B@example.com', web: 'www.example.com', fb: 'x' }))).toEqual(['038000123', 'a@example.com', 'line']);
  });
  it('is nothing when the same values are written another way, or added to', () => {
    expect(takenOut(v({ phone: '0-2000-1234' }), v({ phone: '+66 2 000 1234 | 081-000-1234', email: 'a@example.com' }))).toEqual([]);
  });
});

describe('an edit of a contact text, done on another version of it', () => {
  const A = '02-000-1111', B = '02-000-2222', C = '02-000-3333', D = '081-000-4444';
  /** What `from` → `to` did, done on `on`. */
  const redo = (from: string, to: string, on: string, f: 'phone' | 'email' = 'phone') => editText(on, textEdit(from, to), f);
  it('keeps the number somebody else added', () => {
    expect(redo(A, `${A} | ${C}`, `${A} | ${B}`)).toBe(`${A} | ${B} | ${C}`);
    expect(redo('', C, B)).toBe(`${B} | ${C}`);
    expect(redo('a@example.com', 'a@example.com, c@example.com', 'a@example.com | b@example.com', 'email')).toBe('a@example.com | b@example.com | c@example.com');
  });
  it('takes out the number this person took out, and only that', () => {
    expect(redo(`${A} | ${B}`, A, `${A} | ${B} | ${C}`)).toBe(`${A} | ${C}`);
    expect(redo(`${A}, ${B}`, B, `${A}, ${B}, ${C}`)).toBe(`${B}, ${C}`);
    expect(redo(A, '', `${A} | ${B}`)).toBe(B);
    expect(redo(A, '', A)).toBe('');
  });
  it('does not bring back a number somebody else took out', () => {
    expect(redo(`${A} | ${B}`, `${A} | ${B} | ${C}`, A)).toBe(`${A} | ${C}`);
  });
  it('puts a corrected number in the place of the old one', () => {
    expect(redo(A, D, `${A} | ${B}`)).toBe(`${D} | ${B}`);
    expect(redo(A, `${D} | ${C}`, `${A} | ${B}`)).toBe(`${D} | ${B} | ${C}`);
  });
  it('keeps words added to a number, however the other version writes it', () => {
    expect(redo(A, `${A} ต่อ 55 (ฝ่ายบัญชี)`, `0-2000-1111 | ${B}`)).toBe(`${A} ต่อ 55 (ฝ่ายบัญชี) | ${B}`);
  });
  it('adds nothing twice', () => {
    expect(redo(A, `${A} | ${C}`, `${A} | 0-2000-3333`)).toBe(`${A} | 0-2000-3333`);
    const e = textEdit(`${A} | ${B}`, `${A} ต่อ 5 | ${C}`);
    const once = editText(`${A} | ${B}`, e, 'phone');
    expect(once).toBe(`${A} ต่อ 5 | ${C}`);
    expect(editText(once, e, 'phone')).toBe(once);
  });
  it('keeps the words typed beside a number that somebody else added alone', () => {
    expect(redo('', `${C} ต่อ 5`, C)).toBe(`${C} | ${C} ต่อ 5`);
  });
  it('leaves the rest of the text as it is written', () => {
    expect(redo(A, `${A} | ${C}`, 'โทรผ่านเลขา, 1234')).toBe(`โทรผ่านเลขา, 1234 | ${C}`);
  });
});

describe('a queued edit of a contact field, on the record as a teammate has it', () => {
  const A = '02-000-1111', B = '02-000-2222', C = '02-000-3333';
  const file = (x: string) => ({ add: [x], rm: [], fill: [x] });
  it('is this browser\'s own text, as it was typed, when it comes to the same numbers', () => {
    expect(editedField({ phone: `${A} | ${B}` }, 'phone', textEdit(`${A} | ${B}`, `${C}, ${A}, ${B}`), `${C}, ${A}, ${B}`)).toBe(`${C}, ${A}, ${B}`);
    expect(editedField({ phone: A }, 'phone', textEdit(A, `${C}, ${A}`), `${C}, ${A}`)).toBe(`${C}, ${A}`);
    expect(editedField({ phone: `${A} | ${B}` }, 'phone', textEdit(A, `${C}, ${A}`), `${C}, ${A}`)).toBe(`${A} | ${B} | ${C}`);
  });
  it('does not put in what a file found and the teammate took out; what a person typed goes in', () => {
    const theirs = { phone: A, gone: ['020002222'] };
    expect(editedField(theirs, 'phone', file(B), `${A} | ${B}`)).toBe(A);
    expect(editedField(theirs, 'phone', { add: [B], rm: [] }, `${A} | ${B}`)).toBe(`${A} | ${B}`);
  });
  it('fills a web site, LINE or Facebook only where the teammate has none and took none out', () => {
    expect(editedField({}, 'line', file('@example'), '@example')).toBe('@example');
    expect(editedField({ line: '@team' }, 'line', file('@example'), '@example')).toBe('@team');
    expect(editedField({ gone: ['line'] }, 'line', file('@example'), '@example')).toBe('');
  });
});

describe('links to open', () => {
  it('a LINE id opens its page, a link opens as it is, and anything else opens nothing', () => {
    expect(lineHref('@example')).toBe('https://line.me/R/ti/p/%40example');
    expect(lineHref('https://lin.ee/AbCd12')).toBe('https://lin.ee/AbCd12');
    for (const s of ['', 'javascript:alert(1)', 'https://evil.example/@x', 'example']) expect(lineHref(s), s).toBe('');
  });
  it('a Facebook or Instagram page opens as a secure link, typed with or without https', () => {
    expect(socialHref('https://www.facebook.com/example')).toBe('https://www.facebook.com/example');
    expect(socialHref('facebook.com/example')).toBe('https://facebook.com/example');
    expect(socialHref('http://instagram.com/example')).toBe('https://instagram.com/example');
    for (const s of ['', 'javascript:alert(1)//facebook.com/', 'https://facebook.com.evil.example/x', 'เพจตัวอย่าง']) expect(socialHref(s), s).toBe('');
  });
});
