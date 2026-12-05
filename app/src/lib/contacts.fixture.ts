/**
 * Made-up phone numbers and email addresses for the tests that read the real registry files (privateData.test.ts,
 * sales.test.ts). The public files have none since they moved into the team's records (lib/privateData.ts, option ก),
 * so these tests lay a fixed, invented set on a copy of them: about one company in 25, one certificate in 14 and one
 * factory row in 40. Test data only (imported by tests, never by the app).
 */
import { CE_CERT, CE_EMAIL, CE_PHONE, CO_EMAIL, CO_PHONE, FA_PHONE, FA_X6 } from './privateData';

const pad = (n: number) => String(n).padStart(4, '0').slice(-4);

/** Registry rows (gcc.json) with invented contacts: a copy, the files' own rows are left as they are. */
export function withFakeRows(rows: unknown[][]): unknown[][] {
  return rows.map((r) => {
    const id = r[0] as number;
    if (id % 25) return r;
    const x = r.slice();
    x[CO_PHONE] = `0-2000-${pad(id)}`;
    if (id % 400 === 0) x[CO_EMAIL] = `info${id}@example.co.th`;
    return x;
  });
}

/** Certificate rows (gcc-certs.json) with invented contacts, by their place in the file; only those with a number (the team keeps a certificate's by it). */
export function withFakeCerts(certs: unknown[][]): unknown[][] {
  return certs.map((r, i) => {
    if (i % 14 || !r[CE_CERT]) return r;
    const x = r.slice();
    x[CE_PHONE] = `0-3000-${pad(i)}`;
    if (i % 140 === 0) x[CE_EMAIL] = `cert${i}@example.co.th`;
    return x;
  });
}

/** Detail blocks (gcc-detail/, by raw id) whose factory rows have invented phone numbers. */
export function withFakeFactories(details: Record<string, Record<string, unknown[][]>>): Record<string, Record<string, unknown[][]>> {
  const out: Record<string, Record<string, unknown[][]>> = {};
  for (const [id, d] of Object.entries(details)) {
    if (!d.f) { out[id] = d; continue; }
    out[id] = {
      ...d,
      f: d.f.map((x, i) => {
        if ((+id + i) % 40) return x;
        const y = x.slice();
        y[FA_PHONE] = `08-4000-${pad(+id + i)}`;
        if ((+id + i) % 400 === 0) y[FA_X6] = `0-4000-${pad(i)}`;
        return y;
      }),
    };
  }
  return out;
}
