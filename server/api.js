import { createHash, createHmac, createPrivateKey, createPublicKey, randomBytes, sign, timingSafeEqual, verify } from 'node:crypto';
import verificationKey from './age-verification-key.json' with { type: 'json' };
import { buildPoseidon } from 'circomlibjs';
import { groth16 } from 'snarkjs';
import { connectLambda, getStore } from '@netlify/blobs';

const SCALAR = 21888242871839275222246405745257275088548364400416034343698204186575808495617n;
const BASE = 21888242871839275222246405745257275088696311157297823662689037894645226208583n;
const COOKIE = 'age_proof_session';
const headers = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer', 'X-Frame-Options': 'DENY' };
const response = (statusCode, body, extra = {}) => ({ statusCode, headers: { ...headers, ...extra }, body: JSON.stringify(body) });
const fail = (status, code, error) => response(status, { error, code });
const b64 = value => Buffer.from(value).toString('base64url');
const secret = () => { const value = Buffer.from(process.env.AGE_TOKEN_SECRET || '', 'base64'); if (value.length < 32) throw Error('Configuration unavailable'); return value; };
const mac = (purpose, data) => createHmac('sha256', secret()).update(`${purpose}\0${data}`).digest();
const tokenFor = (purpose, data) => { const payload = b64(JSON.stringify(data)); return `${payload}.${b64(mac(purpose, payload))}`; };
function parseToken(purpose, token, now) {
  if (typeof token !== 'string' || token.length > 2048) return null;
  const parts = token.split('.');
  if (parts.length !== 2 || !/^[A-Za-z0-9_-]+$/.test(parts[0]) || !/^[A-Za-z0-9_-]+$/.test(parts[1])) return null;
  const expected = mac(purpose, parts[0]); const actual = Buffer.from(parts[1], 'base64url');
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  try { const data = JSON.parse(Buffer.from(parts[0], 'base64url').toString()); return Number.isSafeInteger(data.exp) && data.exp > now ? data : null; } catch { return null; }
}
const canonical = (value, modulus = SCALAR) => typeof value === 'string' && /^(0|[1-9][0-9]*)$/.test(value) && value.length <= 78 && BigInt(value) < modulus;
const randomField = () => BigInt(`0x${randomBytes(31).toString('hex')}`).toString();
const formatDate = date => `${date.getUTCFullYear()}${String(date.getUTCMonth() + 1).padStart(2, '0')}${String(date.getUTCDate()).padStart(2, '0')}`;
function eligible(date, now) {
  const y = date.getUTCFullYear() + 21; const m = date.getUTCMonth(); const d = date.getUTCDate();
  const anniversary = new Date(Date.UTC(y, m, d));
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()) > anniversary.getTime();
}
export function cutoffFor(now = new Date()) {
  const candidate = new Date(Date.UTC(now.getUTCFullYear() - 21, now.getUTCMonth(), now.getUTCDate() + 1));
  while (!eligible(candidate, now)) candidate.setUTCDate(candidate.getUTCDate() - 1);
  return formatDate(candidate);
}
function dateFromString(value) { return new Date(Date.UTC(Number(value.slice(0, 4)), Number(value.slice(4, 6)) - 1, Number(value.slice(6, 8)))); }
function fictionalBirthdate(body, today) {
  if (body.profile === 'custom') {
    if (!keysAre(body, ['profile', 'birthdate']) || typeof body.birthdate !== 'string' || !/^[1-9]\d{3}-\d{2}-\d{2}$/.test(body.birthdate)) return null;
    const date = body.birthdate.replaceAll('-', '');
    return formatDate(dateFromString(date)) === date && date <= formatDate(today) ? date : null;
  }
  if (!keysAre(body, ['profile']) || !['adult', 'underage', 'boundary'].includes(body.profile)) return null;
  const date = dateFromString(cutoffFor(today));
  date.setUTCDate(date.getUTCDate() + (body.profile === 'underage' ? 731 : body.profile === 'adult' ? -1826 : 1));
  return formatDate(date);
}
function publicKey() { return createPublicKey({ key: Buffer.from(process.env.AGE_ISSUER_PUBLIC_KEY || '', 'base64'), format: 'der', type: 'spki' }); }
function keyId(key) { return createHash('sha256').update(key.export({ format: 'der', type: 'spki' })).digest('base64url'); }
const credentialMessage = c => Buffer.from(JSON.stringify(['age-proof:credential:v1', c.commitment, c.keyId, c.expiresAt]));
function bodyOf(event) {
  if (event.isBase64Encoded || typeof event.body !== 'string' || Buffer.byteLength(event.body) > 32768 || !/^application\/json(?:\s*;|$)/i.test(event.headers?.['content-type'] || event.headers?.['Content-Type'] || '')) return null;
  try { const value = JSON.parse(event.body); return value && typeof value === 'object' && !Array.isArray(value) ? value : null; } catch { return null; }
}
const keysAre = (object, keys) => object && typeof object === 'object' && !Array.isArray(object) && Object.keys(object).length === keys.length && keys.every(key => Object.hasOwn(object, key));
const proofValidShape = proof => {
  const pair = v => Array.isArray(v) && v.length === 2 && v.every(x => canonical(x, BASE));
  return keysAre(proof, ['pi_a', 'pi_b', 'pi_c', 'protocol', 'curve']) && proof.protocol === 'groth16' && proof.curve === 'bn128' && Array.isArray(proof.pi_a) && proof.pi_a.length === 3 && proof.pi_a.every(x => canonical(x, BASE)) && proof.pi_a[2] === '1' && Array.isArray(proof.pi_b) && proof.pi_b.length === 3 && pair(proof.pi_b[0]) && pair(proof.pi_b[1]) && pair(proof.pi_b[2]) && proof.pi_b[2][0] === '1' && proof.pi_b[2][1] === '0' && Array.isArray(proof.pi_c) && proof.pi_c.length === 3 && proof.pi_c.every(x => canonical(x, BASE)) && proof.pi_c[2] === '1';
};
let poseidonPromise;
const poseidon = async (a, b) => { const p = await (poseidonPromise ||= buildPoseidon()); return p.F.toString(p([BigInt(a), BigInt(b)])); };
const isLocal = event => /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(event.headers?.host || event.headers?.Host || '');
const cookie = (value, maxAge, event) => `${COOKIE}=${value}; Path=/api/access; Max-Age=${maxAge}; HttpOnly; SameSite=Strict${isLocal(event) ? '' : '; Secure'}`;
const method = event => event.httpMethod?.toUpperCase();
export async function handle(route, event, overrides = {}) {
  const now = overrides.now ?? Date.now();
  try {
    if (route === 'access') {
      if (method(event) === 'DELETE') return response(200, { cleared: true }, { 'Set-Cookie': cookie('', 0, event) });
      if (method(event) !== 'GET') return fail(405, 'METHOD_NOT_ALLOWED', 'Method not allowed.');
      const cookies = (event.headers?.cookie || event.headers?.Cookie || '').split(';').map(s => s.trim());
      const session = cookies.find(s => s.startsWith(`${COOKIE}=`))?.slice(COOKIE.length + 1);
      if (!parseToken('access:v1', session, now)) return fail(401, 'UNAUTHORIZED', 'Verification required.');
      return response(200, { granted: true });
    }
    if (method(event) !== 'POST') return fail(405, 'METHOD_NOT_ALLOWED', 'Method not allowed.');
    const body = bodyOf(event); if (!body) return fail(400, 'INVALID_REQUEST', 'Invalid request.');
    if (route === 'issue') {
      const birthdate = fictionalBirthdate(body, new Date(now));
      if (!birthdate) return fail(400, 'INVALID_REQUEST', 'Choose a valid birthday that is today or earlier.');
      const salt = randomField(), commitment = await poseidon(birthdate, salt);
      const key = publicKey(), privateKey = createPrivateKey({ key: Buffer.from(process.env.AGE_ISSUER_PRIVATE_KEY || '', 'base64'), format: 'der', type: 'pkcs8' });
      const credential = { commitment, keyId: keyId(key), expiresAt: now + 15 * 60_000 };
      credential.signature = sign(null, credentialMessage(credential), privateKey).toString('base64url');
      return response(200, { birthdate, salt, credential });
    }
    if (route === 'challenge') {
      if (!keysAre(body, [])) return fail(400, 'INVALID_REQUEST', 'Invalid request.');
      const challenge = randomField(), cutoff = cutoffFor(new Date(now)), expiresAt = now + 5 * 60_000;
      return response(200, { challenge, cutoff, token: tokenFor('challenge:v1', { challenge, cutoff, exp: expiresAt }), expiresAt });
    }
    if (route === 'verify') {
      if (!keysAre(body, ['credential', 'proof', 'publicSignals', 'token'])) return fail(400, 'INVALID_REQUEST', 'Invalid request.');
      const c = body.credential, signals = body.publicSignals, t = parseToken('challenge:v1', body.token, now);
      if (!keysAre(c, ['commitment', 'keyId', 'expiresAt', 'signature']) || !canonical(c.commitment) || typeof c.keyId !== 'string' || !Number.isSafeInteger(c.expiresAt) || c.expiresAt <= now || typeof c.signature !== 'string' || !/^[A-Za-z0-9_-]{86}$/.test(c.signature) || !t || !canonical(t.challenge) || !/^\d{8}$/.test(t.cutoff) || !Array.isArray(signals) || signals.length !== 4 || !signals.every(x => canonical(x)) || !proofValidShape(body.proof)) return fail(400, 'INVALID_PROOF', 'Proof could not be verified.');
      const key = publicKey();
      if (c.keyId !== keyId(key) || !verify(null, credentialMessage(c), key, Buffer.from(c.signature, 'base64url')) || signals[1] !== c.commitment || signals[2] !== t.cutoff || signals[3] !== t.challenge) return fail(400, 'INVALID_PROOF', 'Proof could not be verified.');
      if (!await groth16.verify(verificationKey, signals, body.proof)) return fail(400, 'INVALID_PROOF', 'Proof could not be verified.');
      const consume = overrides.consume || (async id => { connectLambda(event); const context = JSON.parse(Buffer.from(event.blobs, 'base64').toString('utf8')); return (await getStore({ name: 'age-proof-challenges', consistency: 'strong', uncachedEdgeURL: context.url_uncached }).set(id, 'used', { onlyIfNew: true })).modified; });
      const id = createHash('sha256').update(body.token).digest('hex');
      if (!await consume(id)) return fail(409, 'CHALLENGE_USED', 'Challenge already used.');
      const session = tokenFor('access:v1', { exp: now + 5 * 60_000, nonce: randomBytes(16).toString('base64url') });
      return response(200, { verified: true }, { 'Set-Cookie': cookie(session, 300, event) });
    }
    return fail(404, 'NOT_FOUND', 'Not found.');
  } catch { return fail(500, 'SERVICE_UNAVAILABLE', 'Service unavailable.'); }
}
