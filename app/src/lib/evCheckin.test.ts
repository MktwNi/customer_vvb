/**
 * Self check-in (owner, Dec 2569: "Gen แต่ละงานนั้น ๆ ... ให้ลูกค้าแสกนเช็คอิน ... ไม่งั้นต้องมีการซื้อเครื่องแสกน qr
 * code"): a QR per run per day that attendees scan with their own phones; they are found by the phone or e-mail they
 * registered with.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { sampleOrders, sampleRuns } from './event';
import {
  addCheck, clearChecks, findByContact, inFor, inToday, loadChecks, normContact, parsePass, partAt, passHash, passKey, passLink, passState, phoneTh,
  runDays, runPeople, twoParts,
} from './evCheckin';

const TODAY = '2026-12-05';
const runs = sampleRuns(TODAY);
const r5 = runs.find((r) => r.id === 'r5')!; // two days, 40 days ahead
const ppl = runPeople(sampleOrders(), 'r5');

function memStorage() {
  const kept: Record<string, string> = {};
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => kept[k] ?? null,
    setItem: (k: string, v: string) => void (kept[k] = v),
    removeItem: (k: string) => void delete kept[k],
  };
}
afterEach(() => void delete (globalThis as { localStorage?: unknown }).localStorage);

describe('a QR per run per day', () => {
  it('a link to this site\'s check-in page, read back the same', () => {
    const link = passLink('https://example.org/uat/#go=notify', r5, 2);
    expect(link).toMatch(/^https:\/\/example\.org\/uat\/#checkin=r5\.2\.[a-z0-9]{7}$/);
    expect(parsePass(passHash(r5, 2))).toEqual({ run: 'r5', day: 2, key: passKey('r5', runDays(r5)[1]) });
    expect(parsePass('#go=notify')).toBeNull();
    expect(parsePass('#checkin=r5.1')).toBeNull();
  });
  it('another QR each day, so yesterday\'s photo does nothing', () => {
    const [d1, d2] = runDays(r5);
    expect(passKey('r5', d1)).not.toBe(passKey('r5', d2));
    const day1 = parsePass(passHash(r5, 1))!;
    expect(passState(r5, day1, d1, '08:20')).toBe('ok');
    expect(passState(r5, { ...day1, day: 2 }, d2, '08:20')).toBe('bad'); // day 1's key on day 2
    expect(passState(r5, { ...day1, key: 'aaaaaaa' }, d1, '08:20')).toBe('bad');
    expect(passState(undefined, day1, d1, '08:20')).toBe('bad');
  });
  it('good on its day, 07:00 to 17:30', () => {
    const [d1] = runDays(r5);
    const p = parsePass(passHash(r5, 1))!;
    expect(passState(r5, p, TODAY, '09:00')).toBe('early');
    expect(passState(r5, p, d1, '06:45')).toBe('early');
    expect(passState(r5, p, d1, '17:31')).toBe('over');
    expect(passState(r5, p, runDays(r5)[1], '09:00')).toBe('over');
  });
  it('a morning scan counts the morning, after the lunch break the afternoon; a half-day run has one session', () => {
    expect([partAt('08:40'), partAt('11:59'), partAt('12:00'), partAt('13:05')]).toEqual([0, 0, 1, 1]);
    expect(twoParts(r5)).toBe(true);
    expect(twoParts(runs.find((r) => r.id === 'x1')!)).toBe(false);
  });
});

describe('found by the phone or e-mail they registered with', () => {
  it('a number as typed, with dashes, spaces or +66; an e-mail in any case', () => {
    const first = ppl[0];
    expect(first.phone).toBe('0800000001');
    for (const typed of ['0800000001', '080-000-0001', '080 000 0001', '+66 80 000 0001'])
      expect(findByContact(ppl, typed)?.name, typed).toBe(first.name);
    expect(findByContact(ppl, ' Sample.One@Example.com ')?.name).toBe(first.name);
    expect(normContact('+66800000001')).toBe('0800000001');
  });
  it('nobody for a short number, someone else\'s or an unknown e-mail', () => {
    expect(findByContact(ppl, '0001')).toBeNull();
    expect(findByContact(ppl, '0899999999')).toBeNull();
    expect(findByContact(ppl, 'no.one@example.com')).toBeNull();
    expect(findByContact(ppl, '')).toBeNull();
  });
  it('only people who will be there: not an order waiting to be confirmed', () => {
    expect(ppl.some((p) => p.o.pay === 'wait')).toBe(false);
    expect(ppl.length).toBeGreaterThan(10);
  });
  it('shows a number the way forms do', () => {
    expect(phoneTh('0800000001')).toBe('080-000-0001');
  });
});

describe('the check-ins of a day', () => {
  it('kept newest first, once per person per session; the team\'s page counts them', () => {
    memStorage();
    expect(loadChecks('r5', 1)).toEqual([]);
    addCheck('r5', 1, { name: 'ก', at: '08:31', part: 0, by: 'self' });
    addCheck('r5', 1, { name: 'ข', at: '08:40', part: 0, by: 'staff' });
    addCheck('r5', 1, { name: 'ก', at: '08:45', part: 0, by: 'self' }); // a second scan in the morning: not counted again
    const recs = addCheck('r5', 1, { name: 'ก', at: '13:02', part: 1, by: 'self' });
    expect(recs.map((x) => `${x.name}${x.part}`)).toEqual(['ก1', 'ข0', 'ก0']);
    expect(inToday(recs).size).toBe(2);
    expect(inFor(recs, 1).size).toBe(1);
    expect(loadChecks('r5', 2)).toEqual([]); // another day: its own list
    clearChecks('r5', 1);
    expect(loadChecks('r5', 1)).toEqual([]);
  });
  it('no storage (private mode, tests): nothing kept, nothing thrown', () => {
    expect(loadChecks('r5', 1)).toEqual([]);
    expect(addCheck('r5', 1, { name: 'ก', at: '08:31', part: 0, by: 'self' })).toHaveLength(1);
  });
});
