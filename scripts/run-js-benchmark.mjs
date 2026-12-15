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
const SEARCH_QUERY = 'arabika gayo';
const TYPE_DELAY_MS = 80;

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
  { name: 'Baseline', slug: 'baseline', path: '/baseline/' },
  { name: 'Lazy Rendering', slug: 'lazy-rendering', path: '/lazy-rendering/' },
  { name: 'Full Optimasi', slug: 'full-optimasi', path: '/full-optimasi/' },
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

async function verifyLiveUrls() {
  if (/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])/i.test(BASE_URL)) {
    throw new Error(`URL harus GitHub Pages live, bukan localhost: ${BASE_URL}`);
  }
  console.log(`\n[Pre-flight] Memverifikasi live URL GitHub Pages di: ${BASE_URL}`);
  const dataUrl = `${BASE_URL}/data/products.json`;
  const dataRes = await fetch(`${dataUrl}?t=${Date.now()}`, { cache: 'no-store' });
  if (!dataRes.ok) {
    throw new Error(`Dataset tidak aktif (${dataRes.status}): ${dataUrl}`);
  }
  const products = await dataRes.json();
  console.log(`  OK (${dataRes.status}) ${dataUrl} (${products.length} produk)`);

  for (const v of VERSIONS) {
    const url = `${BASE_URL}${v.path}`;
    const res = await fetch(`${url}?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) {
      throw new Error(`URL tidak aktif (${res.status}): ${url}`);
    }
    const html = await res.text();
    if (!html.includes('search-input')) {
      throw new Error(`Konten halaman tidak sesuai pada ${url}`);
    }
    console.log(`  OK (${res.status}) ${url}`);
  }
}

async function runTypingSimulation(url, profile, chromePath) {
  const tmpProfileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'sinta4-js-sim-'));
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

    await page.goto(url, { waitUntil: 'networkidle0', timeout: 60000 });
    await page.waitForFunction(() => window.__JS_BENCH__ && window.__JS_BENCH__.ready === true, {
      timeout: 30000,
    });
    await sleep(300);

    const initialMetrics = await page.evaluate(() => ({
      domNodesInitial: document.getElementsByTagName('*').length,
      initialRenderMs: window.__JS_BENCH__.initialRenderMs,
      initialCards: window.__JS_BENCH__.renderedCount,
    }));

    // Simulate typing 'arabika gayo' with 80ms delay between keystrokes
    const searchSelector = '#search-input';
    await page.focus(searchSelector);
    await page.type(searchSelector, SEARCH_QUERY, { delay: TYPE_DELAY_MS });

    // Wait longer than 300ms debounce so full-optimasi finishes its trailing search execution
    await sleep(600);

    const afterMetrics = await page.evaluate(() => ({
      searchCalls: window.__JS_BENCH__.searchCalls,
      searchExecMs: window.__JS_BENCH__.searchExecMs,
      matchedCount: window.__JS_BENCH__.matchedCount,
      renderedAfterSearch: window.__JS_BENCH__.renderedCount,
      domNodesAfterSearch: document.getElementsByTagName('*').length,
    }));

    await context.close();
    return {
      domNodesInitial: initialMetrics.domNodesInitial,
      initialRenderMs: round(initialMetrics.initialRenderMs, 2),
      initialCards: initialMetrics.initialCards,
      searchCalls: afterMetrics.searchCalls,
      searchExecMs: round(afterMetrics.searchExecMs, 2),
      matchedCount: afterMetrics.matchedCount,
      renderedAfterSearch: afterMetrics.renderedAfterSearch,
      domNodesAfterSearch: afterMetrics.domNodesAfterSearch,
    };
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

    const domNodesLh =
      lhr.audits['dom-size']?.numericValue ??
      lhr.audits['dom-size-insight']?.numericValue ??
      null;

    const fcpSec = round((lhr.audits['first-contentful-paint']?.numericValue ?? 0) / 1000, 2);
    const lcpSec = round((lhr.audits['largest-contentful-paint']?.numericValue ?? 0) / 1000, 2);
    const cls = round(lhr.audits['cumulative-layout-shift']?.numericValue ?? 0, 4);
    const tbtMs = round(lhr.audits['total-blocking-time']?.numericValue ?? 0, 1);
    const siSec = round((lhr.audits['speed-index']?.numericValue ?? 0) / 1000, 2);
    const score = Math.round((lhr.categories.performance?.score ?? 0) * 100);

    return {
      domNodesLh: domNodesLh !== null ? Math.round(domNodesLh) : null,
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

  const rawDir = path.join(ROOT_DIR, 'raw_results', 'js');
  fs.mkdirSync(rawDir, { recursive: true });

  const allRows = [];
  const totalTests = VERSIONS.length * PROFILES.length * RUNS_PER_PROFILE;
  let completed = 0;

  console.log(
    `\n[JS Benchmark] Memulai ${totalTests} pengujian (3 versi x 2 profil x ${RUNS_PER_PROFILE} run, fresh profile + cache disabled)...`
  );

  for (const version of VERSIONS) {
    const url = `${BASE_URL}${version.path}`;
    for (const profile of PROFILES) {
      for (let run = 1; run <= RUNS_PER_PROFILE; run++) {
        completed++;
        console.log(
          `\n[${completed}/${totalTests}] ${version.name} | ${profile.name} | Uji ke-${run} -> ${url}`
        );

        const sim = await runTypingSimulation(url, profile, chromePath);
        const rawPath = path.join(rawDir, `${version.slug}-${profile.slug}-run${run}.json`);
        const lh = await runLighthouseOnce(url, profile, chromePath, rawPath);

        const domNodes = lh.domNodesLh !== null ? lh.domNodesLh : sim.domNodesInitial;

        const row = {
          Versi: version.name,
          Profil_Perangkat: profile.name,
          Uji_Ke: run,
          URL: url,
          DOM_Nodes: domNodes,
          DOM_Nodes_Puppeteer_Awal: sim.domNodesInitial,
          Kartu_Awal: sim.initialCards,
          Initial_Render_ms: sim.initialRenderMs,
          FCP_Detik: lh.fcpSec,
          LCP_Detik: lh.lcpSec,
          CLS: lh.cls,
          TBT_ms: lh.tbtMs,
          Speed_Index_Detik: lh.siSec,
          Skor_Lighthouse: lh.score,
          Search_Calls: sim.searchCalls,
          Search_Exec_ms: sim.searchExecMs,
          Matched_Products: sim.matchedCount,
          Rendered_After_Search: sim.renderedAfterSearch,
          Timestamp_ISO: lh.fetchTime,
          Lighthouse_Version: lh.lighthouseVersion,
        };

        allRows.push(row);
        console.log(
          `  DOM: ${row.DOM_Nodes} (cards ${row.Kartu_Awal}) | FCP: ${row.FCP_Detik}s | LCP: ${row.LCP_Detik}s | CLS: ${row.CLS} | TBT: ${row.TBT_ms}ms | SI: ${row.Speed_Index_Detik}s | Score: ${row.Skor_Lighthouse} | Search: ${row.Search_Calls}x (${row.Search_Exec_ms}ms)`
        );

        await sleep(1000);
      }
    }
  }

  // 1. Write hasil_uji_js_lengkap.csv
  const detailedCols = Object.keys(allRows[0]);
  const detailedLines = [
    detailedCols.join(','),
    ...allRows.map((r) => detailedCols.map((c) => csvEscape(r[c])).join(',')),
  ];
  const detailedPath = path.join(ROOT_DIR, 'hasil_uji_js_lengkap.csv');
  fs.writeFileSync(detailedPath, detailedLines.join('\r\n') + '\r\n', 'utf8');

  // 2. Write ringkasan_statistik_js_sinta4.csv (Mean, SD, Delta % vs Baseline)
  const metricKeys = [
    'DOM_Nodes',
    'Kartu_Awal',
    'Initial_Render_ms',
    'FCP_Detik',
    'LCP_Detik',
    'CLS',
    'TBT_ms',
    'Speed_Index_Detik',
    'Skor_Lighthouse',
    'Search_Calls',
    'Search_Exec_ms',
  ];

  const grouped = new Map();
  for (const r of allRows) {
    const key = `${r.Profil_Perangkat}::${r.Versi}`;
    if (!grouped.has(key)) grouped.set(key, []);
    grouped.get(key).push(r);
  }

  const summaryRows = [];
  for (const profile of PROFILES) {
    const baseGroup = grouped.get(`${profile.name}::Baseline`);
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
        sRow[`${k}_Delta_vs_Baseline_Persen`] = d === null ? 'N/A' : d;
      }
      summaryRows.push(sRow);
    }
  }

  const summaryCols = Object.keys(summaryRows[0]);
  const summaryLines = [
    summaryCols.join(','),
    ...summaryRows.map((r) => summaryCols.map((c) => csvEscape(r[c])).join(',')),
  ];
  const summaryPath = path.join(ROOT_DIR, 'ringkasan_statistik_js_sinta4.csv');
  fs.writeFileSync(summaryPath, summaryLines.join('\r\n') + '\r\n', 'utf8');

  fs.writeFileSync(
    path.join(rawDir, 'summary.json'),
    JSON.stringify({ baseUrl: BASE_URL, runsPerProfile: RUNS_PER_PROFILE, allRows, summaryRows }, null, 2),
    'utf8'
  );

  console.log('\n[SELESAI] Semua pengujian JS selesai!');
  console.log(`  - ${detailedPath}`);
  console.log(`  - ${summaryPath}`);
}

main().catch((err) => {
  console.error('\n[ERROR]', err.message || err);
  process.exit(1);
});
