import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import { useApp, useEngineVersion } from '../state';
import { ZOOM, bodyBox, cropOf, frameOf, laid, moved, seeThrough, start, zoomed, type Box, type Fit } from '../lib/photo';
import { DialogActions, Modal } from './Dialog';
import { PocketAva } from './PocketAva';

/** The longest side a picture is worked on at, the size of the copy looked through for a cut-out, and the side of what is kept. */
const WORK = 1200, LOOK = 240, SIDE = 320;

/** A picture just chosen: itself (upright, not larger than needed), its address for the screen, and the person in it. */
interface Pic { c: HTMLCanvasElement; url: string; body: Box; cut: boolean }

const canvas = (w: number, h: number) => Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(w)), height: Math.max(1, Math.round(h)) });
const inkOf = (c: HTMLCanvasElement, read?: boolean) => c.getContext('2d', { willReadFrequently: !!read })!;

/** Opens the file (rejects for one the browser cannot show). */
async function readPic(f: File): Promise<Pic> {
  const url = URL.createObjectURL(f);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const w = img.naturalWidth, h = img.naturalHeight, k = Math.min(1, WORK / Math.max(w, h));
    const c = canvas(w * k, h * k);
    inkOf(c).drawImage(img, 0, 0, c.width, c.height);
    const q = Math.min(1, LOOK / Math.max(c.width, c.height)), s = canvas(c.width * q, c.height * q), x = inkOf(s, true);
    x.drawImage(c, 0, 0, s.width, s.height);
    const px = x.getImageData(0, 0, s.width, s.height).data, cut = seeThrough(px, s.width, s.height);
    const b = cut ? bodyBox(px, s.width, s.height) : { x: 0, y: 0, w: s.width, h: s.height };
    const kx = c.width / s.width, ky = c.height / s.height;
    return { c, url, cut, body: { x: b.x * kx, y: b.y * ky, w: b.w * kx, h: b.h * ky } };
  } catch (err) {
    URL.revokeObjectURL(url);
    throw err;
  }
}
/** The part that shows, as the small square picture that is kept. */
function small(p: Pic, crop: Box) {
  const c = canvas(SIDE, SIDE), x = inkOf(c), k = SIDE / crop.w;
  if (!p.cut) (x.fillStyle = '#fff'), x.fillRect(0, 0, SIDE, SIDE);
  x.imageSmoothingQuality = 'high';
  x.drawImage(p.c, -crop.x * k, -crop.y * k, p.c.width * k, p.c.height * k);
  const d = c.toDataURL('image/webp', 0.86);
  // a browser that writes no WebP gives a PNG instead: right for a cut-out, needlessly large for a photo
  return d.startsWith('data:image/webp') || p.cut ? d : c.toDataURL('image/jpeg', 0.86);
}

/**
 * รูปโปรไฟล์: the picture of the account, chosen from this computer and set in its pocket by hand (dragged, made larger),
 * shown all along as it will be. Kept in this browser only (engine.ts setPhoto). Nothing changes before บันทึก.
 */
export function PhotoDialog({ onClose }: { onClose: () => void }) {
  const { engine: e } = useApp();
  useEngineVersion();
  const [pic, setPic] = useState<Pic | null>(null);
  const [fit, setFit] = useState<Fit>({ z: 1, x: 0, y: 0 });
  const [none, setNone] = useState(false); // ลบรูป was pressed
  const [err, setErr] = useState('');
  const file = useRef<HTMLInputElement>(null);
  // each choice, ลบรูป and closing are a new turn: a large file that opens only after that no longer counts
  const turn = useRef(0);
  useEffect(() => () => void turn.current++, []);
  useEffect(() => () => void (pic && URL.revokeObjectURL(pic.url)), [pic]);
  // the finger on the picture: where it was last, and whether it has moved (a click that moved nothing pokes it)
  const drag = useRef<{ x: number; y: number; far: number } | null>(null);
  const pulled = useRef(false);
  const s = e.session;
  if (!s) return null;

  const frame = frameOf(!!pic?.cut);
  const crop = pic && cropOf(pic.body, frame, fit);
  const saved = none ? null : e.photo;
  const shown = pic ? { d: pic.url, cut: pic.cut } : saved;
  const changed = !!pic || (none && !!e.photo);

  const choose = async (f: File | undefined) => {
    if (!f) return;
    const mine = ++turn.current;
    setErr('');
    try {
      const p = await readPic(f);
      if (mine !== turn.current) return URL.revokeObjectURL(p.url);
      setPic(p);
      setFit(start(frameOf(p.cut)));
      setNone(false);
    } catch {
      if (mine === turn.current) setErr('เปิดไฟล์นี้ไม่ได้ ลองใช้ไฟล์ JPG, PNG หรือ WebP');
    }
  };
  const save = async () => {
    try {
      await e.setPhoto(pic && crop ? { d: small(pic, crop), cut: pic.cut } : null);
      onClose();
    } catch {
      setErr('บันทึกรูปไม่ได้ พื้นที่เก็บข้อมูลของเบราว์เซอร์อาจเต็ม');
    }
  };
  /** The width of the frame on the screen: the card for a cut-out person, the print in it for a photo. */
  const wide = (el: HTMLElement) => (el.querySelector('.pk-pic') || el.querySelector('.pk'))!.getBoundingClientRect().width;
  const by = (el: HTMLElement, dx: number, dy: number) => pic && setFit((f) => moved(pic.body, frame, f, dx, dy, wide(el)));
  const down = (ev: PointerEvent) => {
    pulled.current = false;
    drag.current = pic && ev.button === 0 ? { x: ev.clientX, y: ev.clientY, far: 0 } : null;
  };
  const move = (ev: PointerEvent<HTMLElement>) => {
    const d = drag.current;
    if (!d) return;
    const dx = ev.clientX - d.x, dy = ev.clientY - d.y;
    d.far += Math.abs(dx) + Math.abs(dy);
    d.x = ev.clientX;
    d.y = ev.clientY;
    if (d.far > 4 && !pulled.current) {
      pulled.current = true;
      ev.currentTarget.setPointerCapture(ev.pointerId); // only now: a plain click must stay the card's own
    }
    by(ev.currentTarget, dx, dy);
  };
  const up = () => void (drag.current = null);
  const keys = (ev: KeyboardEvent<HTMLElement>) => {
    const k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[ev.key];
    if (!pic || !k) return;
    ev.preventDefault();
    const w = wide(ev.currentTarget) * 0.04;
    by(ev.currentTarget, k[0] * w, k[1] * w);
  };

  return (
    <Modal title="รูปโปรไฟล์" onClose={onClose} width={420}>
      <div className="mypic">
        <div
          className={'mypic-card' + (pic ? ' move' : '')}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          onKeyDown={keys}
          onClickCapture={(ev: MouseEvent) => pulled.current && ev.stopPropagation()}
        >
          <PocketAva photo={shown} name={s.name} label={pic ? 'รูปที่เลือก ใช้ปุ่มลูกศรจัดตำแหน่ง' : 'รูปโปรไฟล์ของคุณ กดแล้วขยับได้'} at={pic && crop ? laid({ x: 0, y: 0, w: pic.c.width, h: pic.c.height }, crop) : undefined} />
        </div>
        {pic && (
          <div className="mypic-fit">
            <span>ลากรูปเพื่อจัดตำแหน่ง</span>
            <label>
              ขนาด
              <input type="range" min={ZOOM.min} max={ZOOM.max} step={0.02} value={fit.z} onChange={(ev) => { const z = +ev.target.value; setFit((f) => zoomed(pic.body, frame, f, z)); }} />
            </label>
          </div>
        )}
        <div className="mypic-acts">
          <button type="button" className={'btn' + (shown ? '' : ' pri')} onClick={() => file.current?.click()}>{shown ? 'เลือกรูปอื่น' : 'เลือกรูป'}</button>
          {shown && <button type="button" className="quiet" onClick={() => (turn.current++, setPic(null), setNone(true), setErr(''))}>ลบรูป</button>}
          <input type="file" ref={file} accept="image/png,image/jpeg,image/webp" hidden onChange={(ev) => (choose(ev.target.files?.[0]), (ev.target.value = ''))} />
        </div>
        {err && <p className="mypic-err" role="alert">{err}</p>}
        <p className="mypic-note">ถ้าใช้รูป PNG ที่ลบพื้นหลังแล้ว ตัวคนจะยืนอยู่ในกระเป๋า<br />รูปเก็บไว้ในเครื่องนี้เท่านั้น เครื่องอื่นและคนอื่นในทีมยังไม่เห็น</p>
      </div>
      <DialogActions>
        <button type="button" className="quiet" onClick={onClose}>ยกเลิก</button>
        <button type="button" className="btn pri" disabled={!changed} onClick={save}>บันทึก</button>
      </DialogActions>
    </Modal>
  );
}
