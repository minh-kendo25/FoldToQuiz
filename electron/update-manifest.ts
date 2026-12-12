import { createHash, verify } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';

export function installerName(version: string) {
  return `FoldToQuiz-${version}-x64-setup.exe`;
}

export function installerUrl(version: string) {
  // Pin each installer to its own release. The updater also uses this path for old block maps.
  return `/minh-kendo25/FoldToQuiz/releases/download/v${version}/${installerName(version)}`;
}

const manifestSchema = z.strictObject({
  version: z.string().regex(/^\d+\.\d+\.\d+$/),
  files: z.tuple([
    z.strictObject({
      url: z.string(),
      sha512: z.string().regex(/^[A-Za-z0-9+/]{86}==$/),
      size: z.number().int().positive(),
    }),
  ]),
  signature: z.string().regex(/^[A-Za-z0-9+/]{86}==$/),
});

export type SignedUpdate = z.infer<typeof manifestSchema>;

export function signingBytes({ version, files }: Omit<SignedUpdate, 'signature'>) {
  const { url, sha512, size } = files[0];
  return Buffer.from(JSON.stringify({ version, files: [{ url, sha512, size }] }));
}

export function verifyManifest(info: unknown, publicKey: string) {
  const parsed = manifestSchema.safeParse(info);
  if (!parsed.success) return null;
  const update = parsed.data;
  if (update.files[0].url !== installerUrl(update.version)) return null;
  const signature = Buffer.from(update.signature, 'base64');
  return verify(null, signingBytes(update), publicKey, signature) ? update : null;
}

export async function fileHash(file: string) {
  const hash = createHash('sha512');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('base64');
}

export async function verifyInstaller(file: string, update: SignedUpdate) {
  const expected = update.files[0];
  return (
    path.basename(file) === installerName(update.version) &&
    (await stat(file)).size === expected.size &&
    (await fileHash(file)) === expected.sha512
  );
}
