import test from 'node:test';
import assert from 'node:assert/strict';
import {
  hashPassword, verifyPassword, createSession, getSessionUser,
  getSessionTtlSeconds, removeSession
} from '../src/features/auth/auth.service.js';

test('password hashes verify only the original password', () => {
  const hash = hashPassword('senha-segura-123');
  assert.notEqual(hash, 'senha-segura-123');
  assert.equal(verifyPassword('senha-segura-123', hash), true);
  assert.equal(verifyPassword('senha-incorreta', hash), false);
});

test('malformed password hashes fail verification safely', () => {
  assert.equal(verifyPassword('senha-segura-123', 'invalido'), false);
  assert.equal(verifyPassword('senha-segura-123', '00:00'), false);
  assert.equal(verifyPassword('senha-segura-123', null), false);
});

test('sessions are opaque, expire on a fixed TTL, and can be revoked', async () => {
  const token = await createSession(42);
  const request = { headers: { cookie: `instrument_session=${token}` } };

  assert.equal(token.length >= 40, true);
  assert.deepEqual(await getSessionUser(request), { id: 42 });
  assert.equal(getSessionTtlSeconds() > 0, true);
  await removeSession(request);
  assert.equal(await getSessionUser(request), null);
});
