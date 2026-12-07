import { useMemo } from 'react';
import mark from '../assets/gcc-mark.png';
import { QR_GREEN, QrBody, markQr } from '../components/QrCode';
import { CLOSE_AT, OPEN_AT } from '../lib/evCheckin';
import { isoTh } from '../lib/format';

/**
 * The check-in poster at the door (owner, Dec 2569: "ป้ายที่พิมพ์ … สวยงามมากกว่านี้ เช่นทำให้ QR Code เป็นรูปต้นไม้"): one
 * A4 page, the same on the screen at the door and on paper. GCC's name, the run and its day, the day's QR in GCC green
 * with the GCC mark as the crown of a tree in GCC's colours, the three steps an attendee takes, and when the QR works.
 * Every size is a share of the page's width (event.css --u), so the screen shows the very page that prints.
 */
export function DoorPoster({ name, venue, day, date, link, twoParts }: { name: string; venue: string; day: number; date: string; link: string; twoParts: boolean }) {
  return (
    <div className="evp">
      <div className="evp-page">
        <header className="evp-top">
          <img src={mark} alt="" className="evp-mark" />
          <b className="brand-word">Global Carbon Corporation</b>
          <span className="evp-pill">คอร์สอบรม</span>
        </header>
        <span className="evp-k">เช็กอินเข้าอบรม · วันที่ {day}</span>
        <h2 className="evp-h">{name}</h2>
        <p className="evp-d">{isoTh(date)} · {venue}</p>
        <TreeQr link={link} label={`QR เช็กอิน ${name} วันที่ ${day}`} />
        <b className="evp-scan">สแกนเพื่อเช็กอิน</b>
        <ol className="evp-steps">
          <li><i className="g">1</i><b>สแกน QR</b><span>ด้วยกล้องมือถือ ไม่ต้องลงแอป</span></li>
          <li><i className="b">2</i><b>กรอกเบอร์หรืออีเมล</b><span>ที่ใช้ตอนสมัคร</span></li>
          <li><i className="y">3</i><b>รับเอกสาร</b><span>ประกอบการบรรยายบนมือถือได้ทันที</span></li>
        </ol>
        <footer className="evp-foot">
          <span>QR นี้ใช้ได้เฉพาะ {isoTh(date)} เวลา {OPEN_AT}–{CLOSE_AT} น.{twoParts ? ' รอบบ่ายสแกนอีกครั้งหลังพักเที่ยง' : ''}</span>
          <span>ติดปัญหา แจ้งเจ้าหน้าที่หน้าห้องได้เลย</span>
        </footer>
      </div>
    </div>
  );
}

// the crown: soft greens, darker low down; GCC's green, blue and yellow as a few leaves (centre 300, 292 of a 600 × 660 box)
const CROWN: [string, number, number, number][] = [
  ['#A9D89B', -110, 170, 92], ['#A9D89B', 110, 165, 94], ['#B9E0AC', -178, 70, 98], ['#B9E0AC', 180, 60, 98],
  ['#C4E6B8', -150, -60, 112], ['#C4E6B8', 150, -70, 108], ['#CDEBC2', -95, -175, 94], ['#CDEBC2', 95, -180, 97],
  ['#D6EFCC', 0, -205, 92], ['#D9F0D0', 0, 0, 226],
];
const LEAVES: [string, number, number, number][] = [
  ['#F7B52C', -228, -10, 16], ['#1BB7E6', 232, -40, 14], ['#3DAE49', -60, -262, 15], ['#F7B52C', 170, -205, 12],
  ['#1BB7E6', -190, 175, 13], ['#3DAE49', 205, 150, 16], ['#F7B52C', 40, 266, 11], ['#1BB7E6', -150, -210, 11],
];
// the white card the QR sits on, and the QR inside it (its own quiet zone inside the card's margin)
const CARD = { x: 104, y: 96, s: 392, pad: 12 };

/** The day's QR as the crown of a tree: one SVG, so it scales and prints as one piece. */
export function TreeQr({ link, label }: { link: string; label: string }) {
  const a = useMemo(() => markQr(link), [link]);
  const q = CARD.s - 2 * CARD.pad;
  return (
    <svg className="evp-art" viewBox="0 0 600 660" role="img" aria-label={label}>
      <defs>
        <filter id="evp-sh" x="-20%" y="-20%" width="140%" height="140%">
          <feDropShadow dx="0" dy="8" stdDeviation="12" floodColor="#14281E" floodOpacity="0.16" />
        </filter>
      </defs>
      <ellipse cx="300" cy="640" rx="250" ry="18" fill="#E6F3E1" />
      <path d="M272 470 C274 540 268 600 238 636 L362 636 C332 600 326 540 328 470 Z" fill="#8A6447" />
      <path d="M300 560 C280 585 255 600 228 610 M300 560 C322 585 346 600 372 610" stroke="#8A6447" strokeWidth="10" fill="none" strokeLinecap="round" />
      {CROWN.map(([c, x, y, r], i) => <circle key={i} cx={300 + x} cy={292 + y} r={r} fill={c} />)}
      {LEAVES.map(([c, x, y, r], i) => <ellipse key={i} cx={300 + x} cy={292 + y} rx={r} ry={r * 0.62} transform={`rotate(-35 ${300 + x} ${292 + y})`} fill={c} opacity="0.9" />)}
      <rect x={CARD.x} y={CARD.y} width={CARD.s} height={CARD.s} rx="26" fill="#fff" filter="url(#evp-sh)" />
      <g transform={`translate(${CARD.x + CARD.pad} ${CARD.y + CARD.pad}) scale(${q / a.n})`}>
        <QrBody a={a} fill={QR_GREEN} />
      </g>
    </svg>
  );
}
