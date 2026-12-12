import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import lighthouse from 'lighthouse';
import desktopConfig from 'lighthouse/core/config/desktop-config.js';
import * as chromeLauncher from 'chrome-launcher';
import puppeteer from 'puppeteer-core';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

const DEFAULT_BASE_URL = 'https://tubagusmuhamadihsanfebrian.github.io/Pengujian-Jurnal-BP2';
const BASE_URL = (process.argv[2] || DEFAULT_BASE_URL).replace(/\/+$/, '');
const RUNS_PER_PROFILE = Number(process.argv[3] || 5);

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
  path.join(process.env.LOCALAPPDATA || '', 'Google\\Chrome\\Application\\chrome.exe'),
].filter(Boolean);

function findChromePath() {
  for (const candidate of CHROME_CANDIDATES) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error('Google Chrome executable tidak ditemukan. Set env CHROME_PATH.');
}

const VERSIONS = [
  { name: 'Pure CSS', slug: 'pure-css', path: '/pure-css/' },
  { name: 'Bootstrap 5', slug: 'bootstrap', path: '/bootstrap/' },
  { name: 'Tailwind CSS (Build)', slug: 'tailwind', path: '/tailwind/' },
];

const PROFILES = [
  {
    name: 'Mobile',
    slug: 'mobile',
    viewport: { width: 412, height: 823, deviceScaleFactor: 1.75, isMobile: true, hasTouch: true },
    userAgent:
      'Mozilla/5.0 (Linux; Android 11; moto g power (2022)) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Mobile Safari/537.36',
  },
  {
    name: 'Desktop',
    slug: 'desktop',
    viewport: { width: 1350, height: 940, deviceScaleFactor: 1, isMobile: false, hasTouch: false },
    userAgent:
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36',
  },
];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function round(val, digits = 2) {
  if (!Number.isFinite(val)) return 0;
  const factor = 10 ** digits;
  return Math.round(val * factor) / factor;
}

function mergeRanges(ranges) {
  if (!ranges || ranges.length === 0) return [];
  const sorted = [...ranges].sort((a, b) => a.start - b.start || a.end - b.end);
  const merged = [{ start: sorted[0].start, end: sorted[0].end }];
  for (let i = 1; i < sorted.length; i++) {
    const prev = merged[merged.length - 1];
    const curr = sorted[i];
    if (curr.start <= prev.end) {
      prev.end = Math.max(prev.end, curr.end);
    } else {
      merged.push({ start: curr.start, end: curr.end });
    }
  }
  return merged;
}

async function verifyLiveUrls() {
  if (/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])/i.test(BASE_URL)) {
    throw new Error(`URL harus GitHub Pages live, bukan localhost: ${BASE_URL}`);
  }
  console.log(`\n[Pre-flight] Memverifikasi live URL GitHub Pages di: ${BASE_URL}`);
  for (const v of VERSIONS) {
    const url = `${BASE_URL}${v.path}`;
    const res = await fetch(url, { method: 'GET', cache: 'no-store' });
    if (!res.ok) {
      throw new Error(`URL tidak aktif (${res.status}): ${url}`);
    }
    const html = await res.text();
    if (!html.includes('Kopi Nusantara')) {
      throw new Error(`Konten halaman tidak sesuai pada ${url}`);
    }
    console.log(`  OK (${res.status}) ${url}`);
  }
}

async function measureCssCoverage(url, profile, chromePath) {
  const tmpProfileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sinta4-cov-'));
  let browser;
  try {
    browser = await puppeteer.launch({
      executablePath: chromePath,
      headless: 'new',
      userDataDir: tmpProfileDir,
      args: [
        '--no-first-run',
        '--no-default-browser-check',
        '--disable-extensions',
        '--disable-background-networking',
        '--disk-cache-size=0',
        '--media-cache-size=0',
      ],
    });

    const context = await browser.createBrowserContext();
    const page = await context.newPage();
    await page.setViewport(profile.viewport);
    await page.setUserAgent(profile.userAgent);
    await page.setCacheEnabled(false);

    const client = await page.createCDPSession();
    await client.send('Network.enable');
    await client.send('Network.setCacheDisabled', { cacheDisabled: true });

    await page.coverage.startCSSCoverage();
    await page.goto(url, { waitUntil: 'networkidle0', timeout: 45000 });
    await sleep(300);
    const entries = await page.coverage.stopCSSCoverage();

    let totalBytes = 0;
    let usedBytes = 0;
    const perFile = [];

    for (const entry of entries) {
      // Only include external stylesheet .css files (or all stylesheets returned by CSS coverage)
      const text = entry.text || '';
      const entryTotal = Buffer.byteLength(text, 'utf8');
      const merged = mergeRanges(entry.ranges || []);
      let entryUsed = 0;
      for (const r of merged) {
        entryUsed += Buffer.byteLength(text.slice(r.start, r.end), 'utf8');
      }
      const entryUnused = Math.max(0, entryTotal - entryUsed);
      totalBytes += entryTotal;
      usedBytes += entryUsed;
      perFile.push({
        url: entry.url,
        totalBytes: entryTotal,
        usedBytes: entryUsed,
        unusedBytes: entryUnused,
        unusedPct: entryTotal > 0 ? round((entryUnused / entryTotal) * 100, 2) : 0,
      });
    }

    const unusedBytes = Math.max(0, totalBytes - usedBytes);
    const unusedPct = totalBytes > 0 ? round((unusedBytes / totalBytes) * 100, 2) : 0;

    await context.close();
    return { totalBytes, usedBytes, unusedBytes, unusedPct, perFile };
  } finally {
    if (browser) {
      await browser.close().catch(() => {});
    }
    fs.rmSync(tmpProfileDir, { recursive: true, force: true });
  }
}

async function runLighthouseOnce(url, profile, chromePath, rawOutputPath) {
  const chrome = await chromeLauncher.launch({
    chromePath,
    chromeFlags: [
      '--headless=new',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--disable-gpu',
      '--disk-cache-size=0',
      '--media-cache-size=0',
    ],
  });

  try {
    const options = {
      port: chrome.port,
      logLevel: 'error',
      output: 'json',
      onlyCategories: ['performance'],
      disableStorageReset: false,
    };

    const config =
      profile.slug === 'desktop'
        ? {
            ...desktopConfig,
            settings: {
              ...desktopConfig.settings,
              onlyCategories: ['performance'],
              disableStorageReset: false,
            },
          }
        : {
            extends: 'lighthouse:default',
            settings: {
              onlyCategories: ['performance'],
              disableStorageReset: false,
            },
          };

    const runnerResult = await lighthouse(url, options, config);
    if (!runnerResult || !runnerResult.lhr) {
      throw new Error(`Lighthouse gagal menghasilkan LHR untuk ${url} (${profile.name})`);
    }

    const lhr = runnerResult.lhr;
    fs.mkdirSync(path.dirname(rawOutputPath), { recursive: true });
    fs.writeFileSync(rawOutputPath, runnerResult.report, 'utf8');

    const networkItems = (lhr.audits['network-requests']?.details?.items || []).filter(
      (item) => item.statusCode > 0 && /^https?:\/\//i.test(item.url || '')
    );

    const cssItems = networkItems.filter(
      (item) => item.resourceType === 'Stylesheet' || /\.css(\?|$)/i.test(item.url || '')
    );

    const cssTransferBytes = cssItems.reduce((acc, i) => acc + (i.transferSize || 0), 0);
    const cssResourceBytes = cssItems.reduce((acc, i) => acc + (i.resourceSize || 0), 0);

    const totalTransferBytes = networkItems.reduce((acc, i) => acc + (i.transferSize || 0), 0);
    const totalResourceBytes = networkItems.reduce((acc, i) => acc + (i.resourceSize || 0), 0);
    const httpRequests = networkItems.length;

    const fcpSec = round((lhr.audits['first-contentful-paint']?.numericValue ?? 0) / 1000, 2);
    const lcpSec = round((lhr.audits['largest-contentful-paint']?.numericValue ?? 0) / 1000, 2);
    const cls = round(lhr.audits['cumulative-layout-shift']?.numericValue ?? 0, 4);
    const tbtMs = round(lhr.audits['total-blocking-time']?.numericValue ?? 0, 1);
    const siSec = round((lhr.audits['speed-index']?.numericValue ?? 0) / 1000, 2);
    const score = Math.round((lhr.categories.performance?.score ?? 0) * 100);

    return {
      cssTransferKB: round(cssTransferBytes / 1024, 2),
      cssResourceKB: round(cssResourceBytes / 1024, 2),
      totalTransferKB: round(totalTransferBytes / 1024, 2),
      totalResourceKB: round(totalResourceBytes / 1024, 2),
      httpRequests,
      fcpSec,
      lcpSec,
      cls,
      tbtMs,
      siSec,
      score,
      fetchTime: lhr.fetchTime,
      lighthouseVersion: lhr.lighthouseVersion,
    };
  } finally {
    await chrome.kill();
  }
}

function csvEscape(value) {
  const s = String(value ?? '');
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function mean(arr) {
  return arr.reduce((a, b) => a + b, 0) / arr.length;
}

function stddev(arr) {
  if (arr.length <= 1) return 0;
  const m = mean(arr);
  const variance = arr.reduce((acc, v) => acc + (v - m) ** 2, 0) / (arr.length - 1);
  return Math.sqrt(variance);
}

function deltaPct(val, baseline) {
  if (baseline === 0) return val === 0 ? 0 : null;
  return round(((val - baseline) / baseline) * 100, 2);
}

async function main() {
  const chromePath = findChromePath();
  console.log(`Chrome executable: ${chromePath}`);
  await verifyLiveUrls();

  const rawDir = path.join(ROOT_DIR, 'raw_results');
  fs.mkdirSync(rawDir, { recursive: true });

  const allRows = [];
  const totalTests = VERSIONS.length * PROFILES.length * RUNS_PER_PROFILE;
  let completed = 0;

  console.log(
    `\n[Benchmark] Memulai ${totalTests} pengujian (3 versi x 2 profil x ${RUNS_PER_PROFILE} run, fresh profile + cache disabled)...`
  );

  for (const version of VERSIONS) {
    const url = `${BASE_URL}${version.path}`;
    for (const profile of PROFILES) {
      for (let run = 1; run <= RUNS_PER_PROFILE; run++) {
        completed++;
        console.log(
          `\n[${completed}/${totalTests}] ${version.name} | ${profile.name} | Uji ke-${run} -> ${url}`
        );

        const cov = await measureCssCoverage(url, profile, chromePath);
        const rawPath = path.join(rawDir, `${version.slug}-${profile.slug}-run${run}.json`);
        const lh = await runLighthouseOnce(url, profile, chromePath, rawPath);

        const row = {
          Versi: version.name,
          Profil_Perangkat: profile.name,
          Uji_Ke: run,
          URL: url,
          Ukuran_CSS_KB: lh.cssTransferKB,
          Ukuran_CSS_Resource_KB: lh.cssResourceKB,
          Unused_CSS_Persen: cov.unusedPct,
          CSS_Total_Bytes: cov.totalBytes,
          CSS_Used_Bytes: cov.usedBytes,
          CSS_Unused_Bytes: cov.unusedBytes,
          Total_Page_Size_KB: lh.totalTransferKB,
          Total_Page_Resource_KB: lh.totalResourceKB,
          HTTP_Requests: lh.httpRequests,
          FCP_Detik: lh.fcpSec,
          LCP_Detik: lh.lcpSec,
          CLS: lh.cls,
          TBT_ms: lh.tbtMs,
          Speed_Index_Detik: lh.siSec,
          Skor_Lighthouse: lh.score,
          Timestamp_ISO: lh.fetchTime,
          Lighthouse_Version: lh.lighthouseVersion,
        };

        allRows.push(row);
        console.log(
          `  CSS: ${row.Ukuran_CSS_KB} KB (res ${row.Ukuran_CSS_Resource_KB} KB) | Unused: ${row.Unused_CSS_Persen}% | Page: ${row.Total_Page_Size_KB} KB (${row.HTTP_Requests} req) | FCP: ${row.FCP_Detik}s | LCP: ${row.LCP_Detik}s | CLS: ${row.CLS} | TBT: ${row.TBT_ms}ms | SI: ${row.Speed_Index_Detik}s | Score: ${row.Skor_Lighthouse}`
        );

        await sleep(1000);
      }
    }
  }

  // 1. Write hasil_uji_template.csv (exact template columns)
  const templateCols = [
    'Versi',
    'Profil_Perangkat',
    'Uji_Ke',
    'Ukuran_CSS_KB',
    'Unused_CSS_Persen',
    'Total_Page_Size_KB',
    'HTTP_Requests',
    'FCP_Detik',
    'LCP_Detik',
    'CLS',
    'TBT_ms',
    'Speed_Index_Detik',
    'Skor_Lighthouse',
  ];
  const templateLines = [
    templateCols.join(','),
    ...allRows.map((r) => templateCols.map((c) => csvEscape(r[c])).join(',')),
  ];
  const templatePath = path.join(ROOT_DIR, 'hasil_uji_template.csv');
  fs.writeFileSync(templatePath, templateLines.join('\r\n') + '\r\n', 'utf8');

  // 2. Write hasil_uji_lengkap.csv (includes Transferred + Resource sizes & byte-level coverage)
  const detailedCols = Object.keys(allRows[0]);
  const detailedLines = [
    detailedCols.join(','),
    ...allRows.map((r) => detailedCols.map((c) => csvEscape(r[c])).join(',')),
  ];
  const detailedPath = path.join(ROOT_DIR, 'hasil_uji_lengkap.csv');
  fs.writeFileSync(detailedPath, detailedLines.join('\r\n') + '\r\n', 'utf8');

  // 3. Write ringkasan_statistik_sinta4.csv (Mean, SD, Delta % vs Pure CSS)
  const metricKeys = [
    'Ukuran_CSS_KB',
    'Ukuran_CSS_Resource_KB',
    'Unused_CSS_Persen',
    'Total_Page_Size_KB',
    'HTTP_Requests',
    'FCP_Detik',
    'LCP_Detik',
    'CLS',
    'TBT_ms',
    'Speed_Index_Detik',
    'Skor_Lighthouse',
  ];

  const grouped = new Map();
  for (const r of allRows) {
    const key = `${r.Profil_Perangkat}::${r.Versi}`;
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(r);
  }

  const summaryRows = [];
  for (const profile of PROFILES) {
    const baseGroup = grouped.get(`${profile.name}::Pure CSS`);
    const baseMeans = {};
    for (const k of metricKeys) {
      baseMeans[k] = mean(baseGroup.map((r) => r[k]));
    }

    for (const version of VERSIONS) {
      const grp = grouped.get(`${profile.name}::${version.name}`);
      const sRow = {
        Profil_Perangkat: profile.name,
        Versi: version.name,
        Jumlah_Uji: grp.length,
      };
      for (const k of metricKeys) {
        const vals = grp.map((r) => r[k]);
        const m = mean(vals);
        const sd = stddev(vals);
        sRow[`${k}_Mean`] = round(m, k === 'CLS' ? 4 : 2);
        sRow[`${k}_SD`] = round(sd, k === 'CLS' ? 4 : 2);
        const d = deltaPct(m, baseMeans[k]);
        sRow[`${k}_Delta_vs_PureCSS_Persen`] = d === null ? 'N/A' : d;
      }
      summaryRows.push(sRow);
    }
  }

  const summaryCols = Object.keys(summaryRows[0]);
  const summaryLines = [
    summaryCols.join(','),
    ...summaryRows.map((r) => summaryCols.map((c) => csvEscape(r[c])).join(',')),
  ];
  const summaryPath = path.join(ROOT_DIR, 'ringkasan_statistik_sinta4.csv');
  fs.writeFileSync(summaryPath, summaryLines.join('\r\n') + '\r\n', 'utf8');

  // 4. Write raw metadata JSON
  fs.writeFileSync(
    path.join(rawDir, 'summary.json'),
    JSON.stringify({ baseUrl: BASE_URL, runsPerProfile: RUNS_PER_PROFILE, allRows, summaryRows }, null, 2),
    'utf8'
  );

  console.log('\n[SELESAI] Semua pengujian selesai!');
  console.log(`  - ${templatePath}`);
  console.log(`  - ${detailedPath}`);
  console.log(`  - ${summaryPath}`);
}

main().catch((err) => {
  console.error('\n[ERROR]', err.message || err);
  process.exit(1);
});
