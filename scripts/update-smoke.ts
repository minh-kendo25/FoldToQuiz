import assert from 'node:assert/strict';
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import { app } from 'electron';
import electronUpdater from 'electron-updater';
import { Updates } from '../electron/updates.js';
import {
  installerName,
  installerUrl,
  signingBytes,
  verifyManifest,
  type SignedUpdate,
} from '../electron/update-manifest.js';

// Use isolated Electron data and updater caches, even when a real installation is present.
const profile = mkdtempSync(path.join(import.meta.dirname, 'updates-'));
process.env.LOCALAPPDATA = profile;
app.setPath('userData', profile);
app.setPath('sessionData', profile);
const keys = generateKeyPairSync('ed25519');
const publicKey = keys.publicKey.export({ type: 'spki', format: 'pem' }).toString();
const oldVersion = app.getVersion();
const version = '99.1.2';
const block = 65536;
const oldParts = [1, 2, 3].map((v) => Buffer.alloc(block, v));
const newParts = [oldParts[0], Buffer.alloc(block, 4), oldParts[2]];
const payload = Buffer.concat(newParts);
function blockMap(parts: Buffer[]) {
  return gzipSync(
    JSON.stringify({
      version: '2',
      files: [
        {
          name: 'file',
          offset: 0,
          sizes: parts.map((v) => v.length),
          checksums: parts.map((v) => createHash('sha256').update(v).digest('base64')),
        },
      ],
    }),
  );
}
function manifest(target: string) {
  const info: Omit<SignedUpdate, 'signature'> = {
    version: target,
    files: [
      {
        url: installerUrl(target),
        size: payload.length,
        sha512: createHash('sha512').update(payload).digest('base64'),
      },
    ],
  };
  return { ...info, signature: sign(null, signingBytes(info), keys.privateKey).toString('base64') };
}
const valid = manifest(version);
let feed = manifest(oldVersion);
let transferred = 0;
let checks = 0;
const server = createServer((req, res) => {
  const url = new URL(req.url!, 'http://localhost').pathname;
  if (url === '/minh-kendo25/FoldToQuiz/releases/latest/download/latest.yml') {
    checks++;
    res.end(JSON.stringify(feed));
  } else if (url === installerUrl(oldVersion) + '.blockmap') {
    res.end(blockMap(oldParts));
  } else if (url === installerUrl(version) + '.blockmap') {
    res.end(blockMap(newParts));
  } else if (url === installerUrl(version)) {
    const range = req.headers.range?.match(/^bytes=(\d+)-(\d+)$/);
    const start = range ? Number(range[1]) : 0;
    const end = range ? Number(range[2]) : payload.length - 1;
    res.setHeader('Accept-Ranges', 'bytes');
    if (range) {
      res.statusCode = 206;
      res.setHeader('Content-Range', 'bytes ' + start + '-' + end + '/' + payload.length);
    }
    const data = payload.subarray(start, end + 1);
    transferred += data.length;
    res.setHeader('Content-Length', data.length);
    res.end(data);
  } else {
    res.writeHead(404).end();
  }
});
async function run() {
  await app.whenReady();
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  assert(address && typeof address === 'object');
  const url =
    'http://127.0.0.1:' + address.port + '/minh-kendo25/FoldToQuiz/releases/latest/download/';
  const events: string[] = [];
  function client(cache: string) {
    const updater = new electronUpdater.NsisUpdater();
    updater.forceDevUpdateConfig = true;
    const config = path.join(profile, cache + '.yml');
    updater.updateConfigPath = config;
    writeFileSync(
      config,
      JSON.stringify({
        provider: 'generic',
        url,
        useMultipleRangeRequest: false,
        updaterCacheDirName: cache,
      }),
    );
    // The fixture is inert data, never execute it.
    updater.quitAndInstall = (silent, force) => {
      events.push('install-' + silent + '-' + force);
    };
    return new Updates(updater, publicKey, () => {});
  }
  mkdirSync(path.join(profile, 'delta'));
  writeFileSync(path.join(profile, 'delta', 'installer.exe'), Buffer.concat(oldParts));
  const manager = client('delta');
  const status = () => manager.state.status;
  assert(!verifyManifest({ ...valid, packages: {} }, publicKey));
  assert(
    !verifyManifest(
      { ...valid, files: [{ ...valid.files[0], url: 'https://example.org/other.exe' }] },
      publicKey,
    ),
  );
  await manager.check('startup');
  assert.equal(status(), 'current');
  await manager.check('startup');
  assert.equal(checks, 1);
  feed = { ...valid, files: [{ ...valid.files[0], size: 50 }] };
  await manager.check();
  assert.equal(status(), 'error');
  await manager.download();
  feed = valid;
  await Promise.all([manager.check('background'), manager.check()]);
  assert.equal(status(), 'available');
  assert(manager.state.status === 'available' && !manager.state.startup);
  assert.equal(checks, 3);
  assert.equal(transferred, 0);
  await Promise.all([manager.download(), manager.download()]);
  assert.equal(status(), 'ready', JSON.stringify(manager.state));
  assert.equal(transferred, block);
  console.log(
    'PASS: signed feed, no unsolicited download, differential bytes',
    transferred,
    '/',
    payload.length,
  );
  writeFileSync(
    path.join(profile, 'delta', 'pending', installerName(version)),
    Buffer.alloc(payload.length),
  );
  await manager.install(async () => {});
  assert.equal(status(), 'error');
  assert.equal(events.length, 0);
  await manager.check();
  await manager.download();
  assert.equal(status(), 'ready');
  transferred = 0;
  const fresh = client('full');
  await fresh.check('startup');
  assert.deepEqual(fresh.state, {
    status: 'available',
    version,
    size: payload.length,
    startup: true,
  });
  await fresh.download();
  assert.equal(fresh.state.status, 'ready', JSON.stringify(fresh.state));
  assert.equal(transferred, payload.length);
  await fresh.install(async () => {
    events.push('saved');
  });
  assert.deepEqual(events, ['saved', 'install-true-true']);
  console.log('PASS: rejected tampering, full fallback, save before requested restart.');
}
run()
  .then(
    () => app.exit(0),
    (err) => {
      console.error(err);
      app.exit(1);
    },
  )
  .finally(() => server.close());
