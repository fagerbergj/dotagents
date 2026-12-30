#!/usr/bin/env node
// Capture a headless Chromium PNG screenshot via a remote Crawl4AI (>=0.9.7) service.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import process from 'node:process';

const VIEWPORTS = {
  desktop: { width: 1280, height: 900 },
  mobile: { width: 390, height: 844 },
};
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function usage() {
  return [
    'Usage: screenshot.mjs (--url <http(s)://...> | --html <file|->) [options]',
    '',
    'Options:',
    '  --url <url>          URL reachable from the crawl4ai container',
    '  --html <path|->      Local HTML file (or - for stdin), rendered via raw: HTML',
    '  --out <path>         Output PNG path (default: /tmp/crawl4ai-screenshot-<ts>.png)',
    '  --viewport <spec>    desktop (1280x900), mobile (390x844), or WxH (default: desktop)',
    '  --wait <seconds>     Delay before capture (default: 0.5 for --url, 0.1 for --html)',
    '  --wait-for <css>     CSS selector to wait for before capture',
    '  --js <code|@file>    JS snippet (or @path) to run before capture',
    '  --header <K: V>      Extra request header (repeatable)',
    '  --timeout <seconds>  HTTP request timeout (default: 45)',
    '  --help               Show this help',
    '',
    'Config: CRAWL4AI_URL and CRAWL4AI_API_TOKEN from env or ~/.config/crawl4ai/env',
  ].join('\n');
}

function parseArgs(argv) {
  const opts = { headers: {}, viewport: 'desktop', timeout: 45 };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') return { help: true };
    const next = () => {
      if (i + 1 >= argv.length) throw new Error(`Missing value for ${arg}`);
      return argv[++i];
    };
    if (arg === '--url') opts.url = next();
    else if (arg === '--html') opts.html = next();
    else if (arg === '--out') opts.out = next();
    else if (arg === '--viewport') opts.viewport = next();
    else if (arg === '--wait') opts.wait = Number(next());
    else if (arg === '--wait-for') opts.waitFor = next();
    else if (arg === '--js') opts.js = next();
    else if (arg === '--timeout') opts.timeout = Number(next());
    else if (arg === '--header') {
      const raw = next();
      const idx = raw.indexOf(':');
      if (idx <= 0) throw new Error(`Invalid --header (expected "Name: Value"): ${raw}`);
      opts.headers[raw.slice(0, idx).trim()] = raw.slice(idx + 1).trim();
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return opts;
}

function parseViewport(spec) {
  if (spec in VIEWPORTS) return VIEWPORTS[spec];
  const m = /^(\d+)x(\d+)$/i.exec(spec);
  if (!m) throw new Error(`Invalid --viewport "${spec}" (use desktop, mobile, or WxH)`);
  const width = Number(m[1]);
  const height = Number(m[2]);
  if (width < 100 || height < 100 || width > 4096 || height > 4096) {
    throw new Error(`Viewport out of range (100..4096): ${spec}`);
  }
  return { width, height };
}

async function loadConfig() {
  const fileEnv = {};
  const envPath = process.env.CRAWL4AI_ENV_FILE || join(homedir(), '.config', 'crawl4ai', 'env');
  try {
    const text = await readFile(envPath, 'utf8');
    for (const line of text.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq <= 0) continue;
      const key = trimmed.slice(0, eq).trim();
      const val = trimmed.slice(eq + 1).trim().replace(/^['"]|['"]$/g, '');
      fileEnv[key] = val;
    }
  } catch (err) {
    if (err?.code !== 'ENOENT') throw err;
  }
  const url = (process.env.CRAWL4AI_URL || fileEnv.CRAWL4AI_URL || '').replace(/\/+$/, '');
  const token = process.env.CRAWL4AI_API_TOKEN || fileEnv.CRAWL4AI_API_TOKEN || '';
  if (!url) throw new Error(`CRAWL4AI_URL is not set (checked env and ${envPath})`);
  if (!token) throw new Error(`CRAWL4AI_API_TOKEN is not set (checked env and ${envPath})`);
  return { url, token };
}

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.help) {
    console.log(usage());
    return;
  }
  if ((opts.url && opts.html) || (!opts.url && !opts.html)) {
    throw new Error('Provide exactly one of --url or --html.\n\n' + usage());
  }
  const { width, height } = parseViewport(opts.viewport);
  const { url: baseUrl, token } = await loadConfig();

  let target;
  if (opts.html) {
    const html = opts.html === '-' ? await readStdin() : await readFile(opts.html, 'utf8');
    target = `raw:${html}`;
  } else {
    target = opts.url;
  }

  let jsCode;
  if (opts.js) {
    jsCode = opts.js.startsWith('@') ? await readFile(opts.js.slice(1), 'utf8') : opts.js;
  }

  const waitSeconds = Number.isFinite(opts.wait) ? opts.wait : (opts.html ? 0.1 : 0.5);
  const browserParams = {
    headless: true,
    text_mode: false,
    viewport_width: width,
    viewport_height: height,
    ...(Object.keys(opts.headers).length > 0 ? { headers: opts.headers } : {}),
  };
  const crawlerParams = {
    screenshot: true,
    screenshot_wait_for: waitSeconds,
    cache_mode: 'bypass',
    ...(opts.waitFor ? { wait_for: `css:${opts.waitFor}` } : {}),
    ...(jsCode ? { js_code: jsCode } : {}),
  };

  const res = await fetch(`${baseUrl}/crawl`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      urls: [target],
      browser_config: { type: 'BrowserConfig', params: browserParams },
      crawler_config: { type: 'CrawlerRunConfig', params: crawlerParams },
    }),
    signal: AbortSignal.timeout(Math.max(5, opts.timeout) * 1000),
  });

  if (!res.ok) {
    const body = (await res.text()).slice(0, 400);
    throw new Error(`Crawl4AI HTTP ${res.status}: ${body}`);
  }
  const data = await res.json();
  const first = data?.results?.[0];
  if (!first?.success || typeof first.screenshot !== 'string' || !first.screenshot) {
    throw new Error(`Crawl4AI screenshot failed: ${first?.error_message || JSON.stringify(data).slice(0, 300)}`);
  }

  const png = Buffer.from(first.screenshot, 'base64');
  if (png.length < 24 || !png.subarray(0, 8).equals(PNG_MAGIC)) {
    throw new Error('Crawl4AI response did not decode to a valid PNG');
  }
  const pngW = png.readUInt32BE(16);
  const pngH = png.readUInt32BE(20);

  const outPath = resolve(opts.out || `/tmp/crawl4ai-screenshot-${Date.now()}.png`);
  await mkdir(dirname(outPath), { recursive: true });
  await writeFile(outPath, png);
  console.log(JSON.stringify({ path: outPath, bytes: png.length, width: pngW, height: pngH }));
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
