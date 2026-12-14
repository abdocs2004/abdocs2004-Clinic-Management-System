import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { ApiError } from '../utils/apiError.js';

const FONT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../assets/fonts');

let fontCss = null;
function getFontCss() {
  if (fontCss) return fontCss;
  const load = (file) => fs.readFileSync(path.join(FONT_DIR, file)).toString('base64');
  fontCss = `
@font-face { font-family: 'CairoPdf'; font-weight: 200 1000; font-style: normal;
  src: url(data:font/woff2;base64,${load('cairo-arabic-wght-normal.woff2')}) format('woff2');
  unicode-range: U+0600-06FF, U+0750-077F, U+08A0-08FF, U+FB50-FDFF, U+FE70-FEFF, U+200C-200F, U+2010-2011, U+204F, U+2E41, U+FE80-FEFC; }
@font-face { font-family: 'CairoPdf'; font-weight: 200 1000; font-style: normal;
  src: url(data:font/woff2;base64,${load('cairo-latin-wght-normal.woff2')}) format('woff2');
  unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215; }`;
  return fontCss;
}

let browserPromise = null;

async function getBrowser() {
  if (!browserPromise) {
    const executablePath = process.env.CHROME_PATH || undefined;
    browserPromise = chromium
      .launch({ executablePath, args: ['--no-sandbox', '--disable-dev-shm-usage'] })
      .then((browser) => {
        browser.on('disconnected', () => { browserPromise = null; });
        return browser;
      })
      .catch((err) => {
        browserPromise = null;
        throw err;
      });
  }
  return browserPromise;
}

export async function closePdfBrowser() {
  if (!browserPromise) return;
  try { (await browserPromise).close(); } catch { /* ignore */ }
  browserPromise = null;
}

// مقاسات الورق لكل نوع مستند: الفاتورة إيصال كاشير 80مم بطول تلقائي،
// الروشتة A5، والتقارير والنتائج A4.
export const PAPER = {
  RECEIPT: { width: '80mm', marginMm: 3, autoHeight: true },
  A5: { format: 'A5', marginMm: 8 },
  A4: { format: 'A4', marginMm: 12 },
};
const MM_PX = 96 / 25.4;

// يحوّل HTML عربي (RTL) إلى PDF بمتصفح Chromium مع خط Cairo مضمّن في الملف.
export async function htmlToPdf(bodyHtml, { paper = 'A4' } = {}) {
  const cfg = PAPER[paper] || PAPER.A4;
  const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><style>${getFontCss()}</style></head><body>${bodyHtml}</body></html>`;
  const margin = `${cfg.marginMm}mm`;
  let page;
  try {
    const browser = await getBrowser();
    page = await browser.newPage();
    if (cfg.autoHeight) {
      const innerPx = Math.floor((80 - cfg.marginMm * 2) * MM_PX);
      await page.setViewportSize({ width: innerPx, height: 800 });
    }
    await page.setContent(html, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    const opts = { printBackground: true, margin: { top: margin, bottom: margin, left: margin, right: margin } };
    if (cfg.autoHeight) {
      const contentPx = await page.evaluate(() => Math.ceil(document.body.getBoundingClientRect().height));
      const totalPx = contentPx + Math.ceil(cfg.marginMm * 2 * MM_PX) + 6;
      Object.assign(opts, { width: cfg.width, height: `${Math.max(totalPx, Math.ceil(90 * MM_PX))}px`, pageRanges: '1' });
    } else {
      opts.format = cfg.format;
    }
    const pdf = await page.pdf(opts);
    return Buffer.from(pdf);
  } catch (err) {
    console.error('PDF generation failed:', err.message);
    throw new ApiError(503, 'تعذر توليد ملف PDF. تأكد من تثبيت متصفح Chromium على الخادم (npx playwright install chromium)');
  } finally {
    if (page) await page.close().catch(() => {});
  }
}
