import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
const { privateKey, publicKey } = generateKeyPairSync('ed25519');
const key = privateKey.export({ format: 'der', type: 'pkcs8' }).toString('base64');
const publicKeyValue = publicKey.export({ format: 'der', type: 'spki' }).toString('base64');
const secret = randomBytes(32).toString('base64');
try {
  writeFileSync('.env', `AGE_ISSUER_PRIVATE_KEY=${key}\nAGE_ISSUER_PUBLIC_KEY=${publicKeyValue}\nAGE_TOKEN_SECRET=${secret}\n`, { flag: 'wx', mode: 0o600 });
  console.log('Created .env with local issuer and token keys.');
} catch (error) {
  if (error.code === 'EEXIST') console.error('.env already exists; no changes made.');
  else throw error;
  process.exitCode = 1;
}
