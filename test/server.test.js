import test from 'node:test';
import assert from 'node:assert/strict';
import { generateKeyPairSync, randomBytes } from 'node:crypto';
import { groth16 } from 'snarkjs';
import { cutoffFor, handle } from '../server/api.js';
const { privateKey, publicKey } = generateKeyPairSync('ed25519');
process.env.AGE_ISSUER_PRIVATE_KEY = privateKey.export({ type: 'pkcs8', format: 'der' }).toString('base64');
process.env.AGE_ISSUER_PUBLIC_KEY = publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
process.env.AGE_TOKEN_SECRET = randomBytes(32).toString('base64');
const now = Date.UTC(2025, 2, 2, 12);
const event = (body, method = 'POST', extra = {}) => ({ httpMethod: method, headers: { 'content-type': 'application/json', host: 'localhost:8888', ...extra }, body: JSON.stringify(body) });
const json = result => JSON.parse(result.body);
test('UTC cutoff is the day after the 21st birthday, including leap days', () => {
  assert.equal(cutoffFor(new Date('2025-03-01T23:59:59Z')), '20040228');
  assert.equal(cutoffFor(new Date('2025-03-02T00:00:00Z')), '20040301');
  assert.equal(cutoffFor(new Date('2024-02-29T00:00:00Z')), '20030228');
  assert.equal(cutoffFor(new Date('2026-01-01T00:00:00Z')), '20041231');
});
test('issue, challenge, proof, replay and protected access', async () => {
  assert.equal((await handle('access', event({}, 'GET'), { now })).statusCode, 401);
  assert.equal((await handle('issue', event({ profile: 'invalid' }), { now })).statusCode, 400);
  for (const birthdate of ['2003-02-29', '2025-03-03', '20040229']) {
    assert.equal((await handle('issue', event({ profile: 'custom', birthdate }), { now })).statusCode, 400);
  }
  assert.equal((await handle('issue', event({ profile: 'adult', birthdate: '2004-02-29' }), { now })).statusCode, 400);
  assert.equal((await handle('challenge', { ...event({}), body: '{' }, { now })).statusCode, 400);
  const adult = json(await handle('issue', event({ profile: 'adult' }), { now }));
  const custom = await handle('issue', event({ profile: 'custom', birthdate: '2004-02-29' }), { now });
  assert.equal(custom.statusCode, 200);
  const issued = json(custom);
  assert.equal(issued.birthdate, '20040229');
  const underage = json(await handle('issue', event({ profile: 'underage' }), { now }));
  assert.ok(adult.birthdate < '20040301');
  const boundary = json(await handle('issue', event({ profile: 'boundary' }), { now }));
  assert.equal(boundary.birthdate, '20040302');
  assert.ok(underage.birthdate > boundary.birthdate);
  const ch = json(await handle('challenge', event({}), { now }));
  const { proof, publicSignals } = await groth16.fullProve({ birthdate: issued.birthdate, salt: issued.salt, commitment: issued.credential.commitment, cutoff: ch.cutoff, challenge: ch.challenge }, 'public/zk/age.wasm', 'public/zk/age.zkey');
  const body = { credential: issued.credential, proof, publicSignals, token: ch.token };
  const seen = new Set(); const consume = async id => { if (seen.has(id)) return false; seen.add(id); return true; };
  const altered = structuredClone(body); altered.publicSignals[3] = '1';
  assert.equal((await handle('verify', event(altered), { now, consume })).statusCode, 400);
  const changedProof = structuredClone(body); changedProof.proof.pi_a[0] = '1';
  assert.equal((await handle('verify', event(changedProof), { now, consume })).statusCode, 400);
  const results = await Promise.all([handle('verify', event(body), { now, consume }), handle('verify', event(body), { now, consume })]);
  assert.deepEqual(results.map(r => r.statusCode).sort(), [200, 409]);
  const success = results.find(r => r.statusCode === 200);
  const cookie = success.headers['Set-Cookie'].split(';')[0];
  assert.deepEqual(json(await handle('access', event({}, 'GET', { cookie }), { now })), { granted: true });
  assert.equal((await handle('access', event({}, 'GET', { cookie }), { now: now + 300001 })).statusCode, 401);
  assert.match((await handle('access', event({}, 'DELETE'), { now })).headers['Set-Cookie'], /Max-Age=0/);
  assert.equal((await handle('verify', event(body), { now: now + 300001, consume })).statusCode, 400);
  for (const rejected of [boundary, underage]) {
    await assert.rejects(groth16.fullProve({ birthdate: rejected.birthdate, salt: rejected.salt, commitment: rejected.credential.commitment, cutoff: ch.cutoff, challenge: ch.challenge }, 'public/zk/age.wasm', 'public/zk/age.zkey'));
  }
});
