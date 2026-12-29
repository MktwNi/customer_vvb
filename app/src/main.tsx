import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { AppProvider } from './state';
import { GccEngine } from './lib/engine';
import './index.css';
// the filter row, popovers and dropdowns (components/Pop, Select, FilterBar, DateFilter)
import './filters.css';
// money by year: the Cashflow tab, the table's lens, the money tables of สรุปผู้บริหาร
import './cashflow.css';
// the quotation card, its versions and the revision dialog (components/QtCard, DocAttach)
import './quotes.css';
// per-customer colours on แผนติดต่อ (lib/custColor.ts)
import './custcolor.css';
// ติดตาม: บริษัทที่ติดตาม on top (tabs/TrackFollow), the registry's lists below in quiet cards
import './track.css';
// configurable roles and permission requests: the Users page's sections, the request dialog, สิทธิ์ของฉัน
import './roles.css';
// notifications and the quotation check: the bell, the check sheet, การแจ้งเตือนของฉัน and the admin section
import './notify.css';
// joint quotations: the table's band and member rows, the panel, the dialogs, the phone card (components/JointQt)
import './joint.css';
// the five steps: a step's contacts inside it (the panel, the table's rows, the phone card)
import './steps.css';
// an opened job of the Sales Tracker: its steps on one line (tabs/SalesOpen.tsx)
import './openrow.css';
// the customers' statuses: the boxes over the table, the word in a row and its picker (tabs/SalesStatus, components/StatusPick)
import './status.css';
import './waiting.css';
// units, % contribution and commission: the commission's tables on สรุปผู้บริหาร, the deal panel's
// สัดส่วนรายได้, the units dialog (lib/contrib.ts)
import './units.css';
// the month check for accounting: the month card and year table under the Cashflow chart, the deal panel's chip
import './paycheck.css';
// the cards at the top of Cashflow (components/CashCards)
import './cash-cards.css';
// who still owes, under the Cashflow cards (components/OwedPanel)
import './owed.css';
// job expenses where a job is worked on: the deal panel's ค่าใช้จ่ายของงาน, its dialog, the phone card's row
import './expense.css';
// job expenses in the money views: Cashflow's money out, the out side of the month check, สรุปผู้บริหาร's row
import './expense-money.css';
// the lines of Cashflow's month check in cards, one a group (components/CashGroups)
import './cash-groups.css';
// many search results at once: the boxes, เลือกทั้งหมด and the bar over the list (components/BulkBar)
import './bulk.css';
// นำเข้างานจากไฟล์ (components/ImportJobs.tsx)
import './importjobs.css';
import './recontact.css';
// หน้าแรก (tabs/Home) and the UAT copy's badge
import './home.css';
import './consult.css';
// the page of one consulting project (components/ProjTop, ProjPlan)
import './proj.css';
// คอร์สอบรม & Event (tabs/Event.tsx)
import './event.css';
import './systems.css';
// ภาพรวม of การเงินรวม (tabs/Money): its cards, the kinds by quarter, what to chase
import './money.css';
// the greeting after signing in and the profile picture that moves (components/Welcome, PocketAva, PhotoDialog)
import './welcome.css';
import { SYSTEMS_ON, UAT } from './lib/uat';
import { UatBadge } from './components/UatBadge';
import { parsePass, remoteDesk } from './lib/evCheckin';
import { CONFIG } from './lib/constants';
import { fetchTransport } from './lib/teamSync';
import { SelfCheckIn } from './tabs/EvSelfCheckIn';
import { certDesk, parseCertPass } from './lib/evCertGive';
import { SelfCert } from './tabs/EvSelfCert';

// the UAT copy of the site says so in the browser tab too
if (UAT) document.title = 'UAT | ' + document.title;

// a training day's QR, scanned at the door with an attendee's own phone (lib/evCheckin.ts): the check-in page alone,
// no sign-in and no app around it. Wherever คอร์สอบรม is (lib/uat.ts SYSTEMS_ON). A stored run's QR is answered
// by this site's team script (its embedded address: the attendee's phone has no settings); a sample run's here.
const pass = SYSTEMS_ON ? parsePass(window.location.hash) : null;
// a run's certificates, from the link the team sends after it (lib/evCertGive.ts): the attendee's page alone, as above
const certPass = SYSTEMS_ON && !pass ? parseCertPass(window.location.hash) : null;
if (certPass) {
  document.documentElement.dataset.sys = 'event';
  document.title = 'ใบประกาศนียบัตร | GCC';
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <SelfCert desk={certDesk(certPass, CONFIG.teamUrl, fetchTransport)} />
    </StrictMode>,
  );
} else if (pass) {
  document.documentElement.dataset.sys = 'event';
  document.title = 'เช็กอินเข้าอบรม | GCC';
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <SelfCheckIn pass={pass} desk={pass.real ? remoteDesk(pass, CONFIG.teamUrl, fetchTransport) : undefined} />
    </StrictMode>,
  );
} else {
  const engine = new GccEngine();
  // started before the first render: a sign-in gate (or the home team's check) is there from the first
  // frame, with no app shell behind it
  engine.load();

  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <AppProvider engine={engine}>
        <App />
        {UAT && <UatBadge />}
      </AppProvider>
    </StrictMode>,
  );
}
