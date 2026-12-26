/**
 * The daily TGO file into a site's team data, from a terminal; the scheduled task runs it once a day:
 *
 *   npm run -s tgo-daily -- --site uat --file "2. องค์กรที่ได้รับการรับรอง CFO (ดึง 25-12-2569).xlsx" [--dry]
 *
 * --site: uat or live. --dry: say what the file would bring, and save nothing. It signs in to the site's team as tgo-file
 * (DAILY_USER), whose password is in GCC_TGO_PASS. Prints what was done as JSON, with names and counts only, and exits with 1
 * when a person has something to do. What it does and where it stops: src/lib/tgoDaily.ts.
 */
import { readFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import type { DailyResult } from '../src/lib/tgoDaily';

// the engine keeps its session and settings in the browser's storage: here, for this run only
const ls = new Map<string, string>();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: (k: string) => ls.get(k) ?? null, setItem: (k: string, v: string) => void ls.set(k, String(v)), removeItem: (k: string) => void ls.delete(k) },
});
const [{ DAILY_USER, HOME_TEAM_URL, UAT_TEAM_URL }, { dailyRun }, { readTgoFile }] = await Promise.all([
  import('../src/lib/constants'), import('../src/lib/tgoDaily'), import('../src/lib/tgoFile'),
]);

const WEB = 'https://mktwni.github.io/customer_vvb/';
const SITES: Record<string, { data: string; url: string }> = {
  uat: { data: WEB + 'uat/data/', url: UAT_TEAM_URL },
  live: { data: WEB + 'data/', url: HOME_TEAM_URL },
};

async function main(): Promise<Pick<DailyResult, 'ok' | 'msg'>> {
  const no = (msg: string) => ({ ok: false, msg });
  const { values: a } = parseArgs({ options: { site: { type: 'string' }, file: { type: 'string' }, dry: { type: 'boolean' } } });
  const site = SITES[a.site || ''];
  if (!site) return no('ระบุเว็บด้วย --site uat หรือ --site live');
  if (!a.file) return no('ระบุไฟล์ด้วย --file');
  const pass = process.env.GCC_TGO_PASS;
  if (!pass) return no(`ยังไม่มีรหัสผ่านของบัญชี ${DAILY_USER} ให้ใส่ค่า GCC_TGO_PASS ในการตั้งค่า environment`);
  const get = async (f: string) => {
    const r = await fetch(site.data + f);
    if (!r.ok) throw new Error(`${f} ${r.status}`);
    return r.json();
  };
  const file = await readTgoFile(new Uint8Array(await readFile(a.file)));
  const [g, c] = await Promise.all([get('gcc.json'), get('gcc-certs.json')]);
  return dailyRun({ base: { asOf: g.asOf, dicts: g.dicts, rows: g.rows, cdicts: c.dicts, certs: c.rows, source: 'file' }, url: site.url, user: DAILY_USER, pass, file, dry: a.dry });
}

const r = await main().catch((e: unknown) => ({ ok: false, msg: 'ทำไม่สำเร็จ: ' + ((e as Error)?.message || e) }));
console.log(JSON.stringify(r, null, 2));
process.exitCode = r.ok ? 0 : 1;
