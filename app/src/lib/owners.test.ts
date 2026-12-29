import { describe, expect, it } from 'vitest';
import { CO_MAX, isOwner, noAcctItems, ownersFrom, ownersLine, ownersOf, ownersShort, ownersText, peopleNames, splitNames, swapWords, withCo, withMain } from './owners';

describe('splitNames: the people of a text with several names', () => {
  it('reads each name of a list, in its order', () => {
    expect(splitNames('สมชาย, มาลี')).toEqual(['สมชาย', 'มาลี']);
    expect(splitNames('สมชาย,มาลี; วิชัย\nสุดา')).toEqual(['สมชาย', 'มาลี', 'วิชัย', 'สุดา']);
  });
  it('reads a dot typed for a comma, but only in a text that is a list already', () => {
    expect(splitNames('สมชาย.มาลี,วิชัย')).toEqual(['สมชาย', 'มาลี', 'วิชัย']);
    expect(splitNames('สมชาย.มาลี')).toEqual(['สมชาย.มาลี']);
  });
  it('keeps titles, departments and other signs as the one name they are', () => {
    for (const one of ['ดร. สมชาย', 'ดร.สมชาย', 'น.ส.มาลี', 'ฝ่ายขาย/การตลาด', 'somchai.j', 'สมชาย & มาลี', 'สมชาย+มาลี']) expect(splitNames(one)).toEqual([one]);
    expect(splitNames('ดร.สมชาย, น.ส.มาลี')).toEqual(['ดร.สมชาย', 'น.ส.มาลี']);
  });
  it('names a person once, whatever the spacing and case', () => {
    expect(splitNames('Somchai, somchai ,มาลี,  มาลี')).toEqual(['Somchai', 'มาลี']);
  });
  it('is empty for a text with no name in it', () => {
    expect(splitNames('')).toEqual([]);
    expect(splitNames(' , ;')).toEqual([]);
  });
});

describe('ownersFrom: one ผู้ดูแลหลัก, the others ผู้ดูแลรอง', () => {
  it('makes the first name the main one', () => {
    expect(ownersFrom('สมชาย, มาลี, วิชัย')).toEqual({ resp: 'สมชาย', co: ['มาลี', 'วิชัย'] });
    expect(ownersFrom('สมชาย')).toEqual({ resp: 'สมชาย', co: [] });
    expect(ownersFrom('')).toEqual({ resp: '', co: [] });
  });
  it('never names the main one among the others too', () => {
    expect(ownersFrom('Somchai', ['มาลี', ' somchai', 'มาลี'])).toEqual({ resp: 'Somchai', co: ['มาลี'] });
  });
  it('always has a main one while anyone is there', () => {
    expect(ownersFrom('', ['มาลี', 'วิชัย'])).toEqual({ resp: 'มาลี', co: ['วิชัย'] });
  });
  it('keeps at most CO_MAX others', () => {
    expect(ownersFrom('หัวหน้า', Array.from({ length: CO_MAX + 5 }, (_, i) => 'คน ' + i)).co).toHaveLength(CO_MAX);
  });
});

describe('who looks after a job', () => {
  it('is the main one, then the others', () => {
    expect(ownersOf({ resp: 'สมชาย', co: ['มาลี'] })).toEqual(['สมชาย', 'มาลี']);
    expect(ownersOf({ resp: 'สมชาย' })).toEqual(['สมชาย']);
    expect(ownersOf({ resp: '' })).toEqual([]);
  });
  it('is asked by name as accounts carry it', () => {
    const d = { resp: 'Somchai J', co: ['มาลี'] };
    expect(isOwner(d, 'somchai  j')).toBe(true);
    expect(isOwner(d, 'มาลี')).toBe(true);
    expect(isOwner(d, 'วิชัย')).toBe(false);
    expect(isOwner({ resp: '' }, '')).toBe(false);
    expect(isOwner(undefined, 'มาลี')).toBe(false);
  });
});

describe('withMain: another ผู้ดูแลหลัก', () => {
  it('from outside takes the place of the old one', () => {
    expect(withMain({ resp: 'สมชาย', co: ['มาลี'] }, 'วิชัย')).toEqual({ resp: 'วิชัย', co: ['มาลี'] });
  });
  it('from the others changes places with the old one', () => {
    expect(withMain({ resp: 'สมชาย', co: ['มาลี', 'วิชัย'] }, 'วิชัย')).toEqual({ resp: 'วิชัย', co: ['มาลี', 'สมชาย'] });
    expect(withMain({ resp: 'สมชาย', co: ['Mali'] }, ' mali ')).toEqual({ resp: 'Mali', co: ['สมชาย'] });
  });
  it('none: the first of the others steps up', () => {
    expect(withMain({ resp: 'สมชาย', co: ['มาลี', 'วิชัย'] }, '')).toEqual({ resp: 'มาลี', co: ['วิชัย'] });
    expect(withMain({ resp: 'สมชาย' }, '')).toEqual({ resp: '', co: [] });
  });
  it('several names typed: the first is the main one, the rest join the others', () => {
    expect(withMain({ resp: 'สมชาย', co: ['สุดา'] }, 'มาลี, วิชัย')).toEqual({ resp: 'มาลี', co: ['วิชัย', 'สุดา'] });
  });
});

describe('withCo: a ผู้ดูแลรอง ticked or unticked', () => {
  it('adds one at the end and takes one off', () => {
    expect(withCo({ resp: 'สมชาย' }, 'มาลี')).toEqual({ resp: 'สมชาย', co: ['มาลี'] });
    expect(withCo({ resp: 'สมชาย', co: ['มาลี', 'วิชัย'] }, 'มาลี')).toEqual({ resp: 'สมชาย', co: ['วิชัย'] });
  });
  it('leaves the main one as it is', () => {
    expect(withCo({ resp: 'สมชาย', co: ['มาลี'] }, 'สมชาย')).toEqual({ resp: 'สมชาย', co: ['มาลี'] });
  });
});

describe('the words for them', () => {
  const two = { resp: 'สมชาย', co: ['มาลี'] }, three = { resp: 'สมชาย', co: ['มาลี', 'วิชัย'] };
  it('every name', () => {
    expect(ownersText(three)).toBe('สมชาย, มาลี, วิชัย');
    expect(ownersText({ resp: '' })).toBe('');
  });
  it('the main one and how many more', () => {
    expect(ownersShort(three)).toBe('สมชาย\u00a0+2'); // (never parted at a line's end)
    expect(ownersShort({ resp: 'สมชาย' })).toBe('สมชาย');
  });
  it('who is which, once there is more than one', () => {
    expect(ownersLine(two)).toBe('ผู้ดูแลหลัก สมชาย | ผู้ดูแลรอง มาลี');
    expect(ownersLine(three)).toBe('ผู้ดูแลหลัก สมชาย | ผู้ดูแลรอง มาลี, วิชัย');
    expect(ownersLine({ resp: 'สมชาย' })).toBe('ผู้รับผิดชอบ สมชาย');
    expect(ownersLine({ resp: '' })).toBe('');
  });
});

describe('who of them has no account', () => {
  const why = (x: string) => (x === 'กานดา' || x === 'อารี' ? 'none' : x === 'ก้อง' ? 'off' : '');
  it('one alone, all of them, or which of them; nothing when everyone has one', () => {
    expect(noAcctItems({ resp: 'กานดา' }, why)).toEqual(['ยังไม่มีบัญชี']);
    expect(noAcctItems({ resp: 'กานดา', co: ['อารี'] }, why)).toEqual(['ยังไม่มีบัญชีทั้ง 2 คน']);
    expect(noAcctItems({ resp: 'มาลี', co: ['อารี', 'กานดา'] }, why)).toEqual(['อารี, กานดา ยังไม่มีบัญชี']);
    expect(noAcctItems({ resp: 'ก้อง', co: ['กานดา'] }, why)).toEqual(['กานดา ยังไม่มีบัญชี', 'ก้อง ปิดบัญชีแล้ว']);
    expect(noAcctItems({ resp: 'ก้อง' }, why)).toEqual(['ปิดบัญชีแล้ว']);
    expect(noAcctItems({ resp: 'มาลี', co: ['สมชาย'] }, why)).toEqual([]);
    expect(noAcctItems({ resp: '' }, why)).toEqual([]);
  });
});

describe('who can be picked', () => {
  const jobs = [{ resp: 'วิชัย', co: ['มาลี'] }, { resp: 'สุดา' }, { resp: '' }, { resp: 'malee', co: ['ก้อง'] }];
  it('the team in its order, then whoever else a job names, by name, each person once', () => {
    expect(peopleNames(['สมชาย', 'มาลี'], jobs)).toEqual(['สมชาย', 'มาลี', 'ก้อง', 'วิชัย', 'สุดา', 'malee']);
    expect(peopleNames(['Malee', '', ' สมชาย '], jobs)).toEqual(['Malee', 'สมชาย', 'ก้อง', 'มาลี', 'วิชัย', 'สุดา']);
  });
});

describe('two people who change places', () => {
  const d = { resp: 'สมชาย', co: ['มาลี'] };
  it('is said, for one click did two things', () => {
    expect(swapWords(d, withMain(d, 'มาลี'))).toBe('มาลี เป็นผู้ดูแลหลัก | สมชาย เป็นผู้ดูแลรองแทน');
  });
  it('and so is the one who steps up when the main one is taken off', () => {
    expect(swapWords(d, withMain(d, ''))).toBe('มาลี เป็นผู้ดูแลหลักแทน สมชาย');
  });
  it('and nothing else is', () => {
    expect(swapWords(d, withMain(d, 'วิชัย'))).toBe('');
    expect(swapWords(d, withCo(d, 'วิชัย'))).toBe('');
    expect(swapWords(d, withMain(d, 'สมชาย'))).toBe('');
    expect(swapWords({ resp: '' }, withMain({ resp: '' }, 'มาลี'))).toBe('');
  });
});
