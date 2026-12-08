/**
 * The UAT copy of the site: the same code built with VITE_UAT=1 and served at …/uat/ next to the real
 * site, so the team tries what is new on the real web before it ships (.github/workflows/deploy-pages.yml).
 *
 * It shares the origin (mktwni.github.io) with the real site, so everything this browser keeps for it —
 * localStorage keys, the IndexedDB database, Web Lock names, the one-tab sessionStorage link — gets a name
 * of its own: testing never reads, overwrites or syncs what the real site keeps. Its team is its own too
 * (VITE_TEAM_URL at build: a UAT team script, or none: this browser only). On the real site nothing changes.
 */
export const UAT = String(import.meta.env?.VITE_UAT ?? '') === '1';

/**
 * The company's systems beside the Sales Tracker (lib/systems.ts: หน้าแรก and the ระบบงาน grid, งานที่ปรึกษา,
 * Master Plan, การเงินรวม with Cashflow, คอร์สอบรม & Event) on this copy of the site. They came to UAT first and stayed
 * there ("เก็บที่ UAT", owner Dec 6 2569); the owner then asked for the real site to be like UAT ("อยากให้เวปจริงเหมือน
 * UAT", Dec 8 2569), so they are on both. LIVE_SYSTEMS = false takes them off the real site again (UAT keeps them).
 * Each still opens only for the accounts given its capability, and the team script must know it (Systems.tsx).
 */
const LIVE_SYSTEMS: boolean = true;
export const SYSTEMS_ON: boolean = UAT || LIVE_SYSTEMS;

/** A storage or lock name for one copy of the site: unchanged on the real site, prefixed on UAT. */
export const nsWith = (uat: boolean, name: string) => (uat ? 'uat:' + name : name);

/** A storage or lock name for this copy of the site. */
export const ns = (name: string) => nsWith(UAT, name);

/**
 * The version this copy was built from (VITE_BUILD = the commit, set by the deploy): the UAT badge shows its
 * first 7 characters, the version the owner names when moving what was checked to the real site
 * (.github/workflows/promote-live.yml). '' outside the deploy.
 */
export const BUILD = String(import.meta.env?.VITE_BUILD ?? '').trim().slice(0, 7);
