// Launch the real portable wrapper. No Electron loader hooks and no personal profile.
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { mkdir, readFile, writeFile, access } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID } from 'node:crypto';
import { chromium, expect } from '@playwright/test';
import { PDFDocument, StandardFonts } from 'pdf-lib';
import { createCanvas } from '@napi-rs/canvas';

const root = path.resolve(import.meta.dirname, '..');
const { version } = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
const executable = path.join(root, 'release', `Note2Quiz-${version}-x64-portable.exe`);
const profile = path.join(root, 'work', 'portable-' + randomUUID());
await mkdir(profile, { recursive: true });
await access(executable);
const env = { ...process.env, NOTE2QUIZ_DATA_DIR: profile };
delete env.ELECTRON_RUN_AS_NODE;
const launchers = [];
let browser, page;
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function launch(args = []) {
  const process = spawn(executable, args, { env, stdio: 'ignore', windowsHide: false });
  const exit = new Promise((resolve) => {
    process.once('exit', (code, signal) => resolve({ code, signal }));
    process.once('error', (error) => resolve({ error: error.message }));
  });
  const entry = { process, exit };
  launchers.push(entry);
  return entry;
}
async function waitExit(entry, timeout = 60000) {
  let timer;
  const result = await Promise.race([
    entry.exit,
    new Promise((resolve) => {
      timer = setTimeout(() => resolve(null), timeout);
    }),
  ]).finally(() => clearTimeout(timer));
  if (!result) throw new Error('Portable wrapper did not finish in time');
  if (result.error || result.code !== 0)
    throw new Error('Portable wrapper failed: ' + JSON.stringify(result));
  return result;
}
async function importFile(file) {
  await page.evaluate(() => {
    const old = document.getElementById('test-native-file');
    old?.remove();
    const input = document.createElement('input');
    input.type = 'file';
    input.id = 'test-native-file';
    document.body.append(input);
  });
  // CDP connects are considered remote by Playwright; setInputFiles can create a Blob
  // without an Electron native path. Use DOM.setFileInputFiles on this same host.
  const session = await page.context().newCDPSession(page);
  try {
    const document = await session.send('DOM.getDocument');
    const input = await session.send('DOM.querySelector', {
      nodeId: document.root.nodeId,
      selector: '#test-native-file',
    });
    await session.send('DOM.setFileInputFiles', { nodeId: input.nodeId, files: [file] });
  } finally {
    await session.detach();
  }
  return page.evaluate(() =>
    window.note2quiz.importDropped(document.getElementById('test-native-file').files[0]),
  );
}
const server = createServer();
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
await new Promise((resolve) => server.close(resolve));
const endpoint = `http://127.0.0.1:${port}`;
const started = Date.now();
const first = launch([`--remote-debugging-port=${port}`, '--remote-debugging-address=127.0.0.1']);
try {
  let ready = false;
  for (let i = 0; i < 240; i++) {
    if (first.process.exitCode !== null)
      throw new Error('Portable exited before opening the application');
    try {
      const response = await fetch(endpoint + '/json/version', {
        signal: AbortSignal.timeout(1000),
      });
      if (response.ok) {
        ready = true;
        break;
      }
    } catch {}
    await delay(500);
  }
  if (!ready) throw new Error('Portable did not open its renderer');
  browser = await chromium.connectOverCDP(endpoint);
  const context = browser.contexts()[0];
  for (let i = 0; i < 80; i++) {
    page = context.pages().find((p) => p.url().startsWith('file:'));
    if (page) break;
    await delay(250);
  }
  if (!page) throw new Error('Application window missing');
  await expect(page.getByRole('heading', { name: 'Hôm nay, mình ôn gì?' })).toBeVisible();
  console.log(`Portable opened normally in ${Date.now() - started} ms.`);
  const location = fileURLToPath(page.url());
  const marker = path.sep + 'resources' + path.sep + 'app.asar' + path.sep;
  const at = location.lastIndexOf(marker);
  if (at < 0) throw new Error('Unexpected application location');
  const runtime = location.slice(0, at),
    unpacked = path.join(runtime, 'resources', 'app.asar.unpacked');
  const pdfModule = path.join(unpacked, 'node_modules/pdfjs-dist/legacy/build/pdf.mjs'),
    ocrData = path.join(unpacked, 'resources/ocr/vie.traineddata');
  await access(pdfModule);
  await access(ocrData);
  // Opening again relays focus to the first instance, then cleans ONLY its own extraction dir.
  const second = launch();
  await waitExit(second, 120000);
  await access(pdfModule);
  await access(ocrData);
  await expect(page.getByRole('heading', { name: 'Hôm nay, mình ôn gì?' })).toBeVisible();
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  pdf.addPage().drawText('PDF works after opening portable twice.', { x: 50, y: 700, font });
  const textFile = path.join(profile, 'after-second-launch.pdf');
  await writeFile(textFile, await pdf.save());
  const text = await importFile(textFile);
  if (!text.units.some((unit) => unit.text.includes('PDF works')))
    throw new Error('PDF import failed after duplicate launch');
  const canvas = createCanvas(1100, 350),
    ctx = canvas.getContext('2d');
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, 1100, 350);
  ctx.fillStyle = 'black';
  ctx.font = '40px Arial';
  ctx.fillText('Local OCR still works.', 50, 130);
  const imagePdf = await PDFDocument.create();
  const image = await imagePdf.embedPng(canvas.toBuffer('image/png'));
  imagePdf.addPage([550, 175]).drawImage(image, { x: 0, y: 0, width: 550, height: 175 });
  const scanFile = path.join(profile, 'scan-after-second-launch.pdf');
  await writeFile(scanFile, await imagePdf.save());
  const scan = await importFile(scanFile);
  if (!scan.units.some((unit) => /OCR still works/i.test(unit.text) && unit.label.includes('OCR')))
    throw new Error('OCR failed after duplicate launch');
  await page.close();
  await waitExit(first, 30000);
  console.log(
    'PASS: real portable wrapper, duplicate launch exits cleanly, first PDF module and OCR assets stay intact, PDF and real OCR still work.',
  );
} finally {
  if (page && !page.isClosed()) await page.close().catch(() => {});
  if (browser) await browser.close().catch(() => {});
  for (const entry of launchers) {
    if (entry.process.exitCode === null) entry.process.kill();
  }
}
