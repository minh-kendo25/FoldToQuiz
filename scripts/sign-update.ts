import { createPrivateKey, sign } from 'node:crypto';
import { stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import pkg from '../package.json';
import signingKey from '../electron/update-public-key.json';
import {
  fileHash,
  installerName,
  installerUrl,
  signingBytes,
  verifyManifest,
  type SignedUpdate,
} from '../electron/update-manifest.js';

const { version } = pkg;
const { publicKey } = signingKey;
const secret = process.env.FOLDTOQUIZ_UPDATE_KEY;
if (!secret) throw new Error('Missing release signing key.');
const privateKey = createPrivateKey({
  key: Buffer.from(secret, 'base64'),
  format: 'der',
  type: 'pkcs8',
});
const folder = path.resolve(import.meta.dirname, '../release');
const setup = path.join(folder, installerName(version));
if (!(await stat(setup + '.blockmap')).size) throw new Error('Missing installer block map.');
const update: Omit<SignedUpdate, 'signature'> = {
  version,
  files: [
    {
      url: installerUrl(version),
      sha512: await fileHash(setup),
      size: (await stat(setup)).size,
    },
  ],
};
const signature = sign(null, signingBytes(update), privateKey).toString('base64');
const manifest = { ...update, signature };
if (!verifyManifest(manifest, publicKey)) throw new Error('Signing key does not match the app.');
// JSON is valid YAML. Publish only the signed installer, never the portable as an update.
await writeFile(path.join(folder, 'latest.yml'), JSON.stringify(manifest, null, 2) + '\n');
