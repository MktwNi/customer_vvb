/**
 * The attached certificates' PDF in the browser (tabs/EvCertFile.tsx): its pages, the words of each (to find whose it
 * is, lib/evCertFile.ts), a picture of a page, and one page as a PDF of its own (to send or print one person's).
 * pdf.js and pdf-lib load only when a file is opened (dynamic import), as the attached documents' reader does
 * (lib/docText.ts).
 */
import pdfWorkerUrl from 'pdfjs-dist/legacy/build/pdf.worker.min.mjs?url';
import { assetBase, layoutLines } from './docText';

const LOAD_FAILED = 'โหลดตัวอ่าน PDF ไม่สำเร็จ ตรวจอินเทอร์เน็ตแล้วลองใหม่ (หรือรีเฟรชหน้านี้)';

interface PdfPage {
  getViewport(o: { scale: number }): { width: number; height: number };
  render(o: { canvas: HTMLCanvasElement; viewport: never }): { promise: Promise<unknown>; cancel(): void };
  getTextContent(): Promise<{ items: unknown[] }>;
  cleanup(): unknown;
}
export interface CertPdf {
  pages: number;
  /** the words of page n (from 1), line by line */
  text(n: number): Promise<string>;
  /** page n as a PNG data URL, `width` pixels wide */
  picture(n: number, width: number): Promise<string>;
  close(): void;
}

/** Opens a PDF; rejects with a Thai message when it can't be read. */
export async function openCertPdf(blob: Blob): Promise<CertPdf> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs').catch((e) => {
    throw new Error(LOAD_FAILED, { cause: e });
  });
  pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
  // never compile code from a PDF (as lib/docText.ts)
  const params = { data: new Uint8Array(await blob.arrayBuffer()), wasmUrl: assetBase() + 'pdfjs/', isEvalSupported: false };
  const task = pdfjs.getDocument(params);
  let doc;
  try {
    doc = await task.promise;
  } catch (e) {
    void task.destroy().catch(() => {});
    if ((e as Error)?.name === 'PasswordException') throw new Error('PDF นี้ตั้งรหัสผ่านไว้ บันทึกเป็น PDF ใหม่แบบไม่มีรหัสก่อนแนบ', { cause: e });
    if (/fake worker|dynamically imported|importScripts|failed to fetch|networkerror/i.test(String((e as Error)?.message ?? e))) throw new Error(LOAD_FAILED, { cause: e });
    throw new Error('เปิดไฟล์นี้ไม่ได้ ไฟล์อาจเสียหรือไม่ใช่ PDF', { cause: e });
  }
  const page = (n: number) => doc.getPage(n) as unknown as Promise<PdfPage>;
  return {
    pages: doc.numPages,
    async text(n) {
      const pg = await page(n);
      const t = layoutLines((await pg.getTextContent()).items);
      pg.cleanup();
      return t;
    },
    async picture(n, width) {
      const pg = await page(n);
      const base = pg.getViewport({ scale: 1 });
      const viewport = pg.getViewport({ scale: width / base.width });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      await pg.render({ canvas, viewport: viewport as never }).promise;
      pg.cleanup();
      return canvas.toDataURL('image/png');
    },
    close: () => void task.destroy().catch(() => {}),
  };
}

/** Page n (from 1) of a PDF as a PDF of its own. */
export async function onePagePdf(blob: Blob, n: number): Promise<Blob> {
  const { PDFDocument } = await import('pdf-lib').catch((e) => {
    throw new Error(LOAD_FAILED, { cause: e });
  });
  const src = await PDFDocument.load(await blob.arrayBuffer(), { ignoreEncryption: true });
  const out = await PDFDocument.create();
  const [pg] = await out.copyPages(src, [n - 1]);
  out.addPage(pg);
  return new Blob([(await out.save()) as Uint8Array<ArrayBuffer>], { type: 'application/pdf' });
}
