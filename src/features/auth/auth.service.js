import crypto from 'node:crypto';
import { pool } from '../../shared/db.js';

const sessions = new Map();
const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const useMemorySessions = process.env.NODE_ENV === 'test' || Boolean(process.env.NODE_TEST_CONTEXT);

function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  if (typeof password !== 'string' || typeof stored !== 'string') return false;
  const [salt, expected, extra] = stored.split(':');
  if (extra !== undefined || !/^[a-f0-9]{32}$/i.test(salt || '') ||
      !/^[a-f0-9]{128}$/i.test(expected || '')) return false;
  const actual = crypto.scryptSync(password, salt, 64);
  return crypto.timingSafeEqual(actual, Buffer.from(expected, 'hex'));
}

export async function getSessionUser(request) {
  const token = request.headers.cookie?.match(/instrument_session=([^;]+)/)?.[1];
  if (!token) return null;
  if (useMemorySessions) {
    const session = sessions.get(token);
    if (!session || session.expiresAt <= Date.now()) {
      sessions.delete(token);
      return null;
    }
    return { id: session.userId };
  }
  const [rows] = await pool.execute(
    'SELECT user_id FROM sessions WHERE token_hash = ? AND expires_at > CURRENT_TIMESTAMP',
    [crypto.createHash('sha256').update(token).digest('hex')]
  );
  return rows.length ? { id: rows[0].user_id } : null;
}

export async function createSession(userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  if (useMemorySessions) {
    sessions.set(token, { userId, expiresAt: Date.now() + SESSION_TTL_MS });
  } else {
    await pool.execute(
      'INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, DATE_ADD(CURRENT_TIMESTAMP, INTERVAL ? SECOND))',
      [crypto.createHash('sha256').update(token).digest('hex'), userId, Math.floor(SESSION_TTL_MS / 1000)]
    );
  }
  return token;
}

export async function removeSession(request) {
  const token = request.headers.cookie?.match(/instrument_session=([^;]+)/)?.[1];
  if (!token) return;
  if (useMemorySessions) sessions.delete(token);
  else await pool.execute('DELETE FROM sessions WHERE token_hash = ?', [crypto.createHash('sha256').update(token).digest('hex')]);
}

export function getSessionTtlSeconds() {
  return Math.floor(SESSION_TTL_MS / 1000);
}

const sessionCleanup = setInterval(() => {
  const now = Date.now();
  for (const [token, session] of sessions) {
    if (session.expiresAt <= now) sessions.delete(token);
  }
}, 15 * 60 * 1000);
sessionCleanup.unref();

export async function register(input = {}) {
  const { name, email, password } = input;
  const cleanName = typeof name === 'string' ? name.trim() : '';
  const normalizedEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  const fields = {};
  if (cleanName.length < 2 || cleanName.length > 120) {
    fields.name = 'Informe um nome entre 2 e 120 caracteres.';
  }
  if (normalizedEmail.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
    fields.email = 'Informe um email válido com até 254 caracteres.';
  }
  if (typeof password !== 'string' || password.length < 8 || password.length > 128) {
    fields.password = 'A senha deve conter entre 8 e 128 caracteres.';
  }
  if (Object.keys(fields).length) {
    const error = new Error('Revise os campos destacados e tente novamente.');
    error.status = 400;
    error.fields = fields;
    throw error;
  }
  try {
    const [result] = await pool.execute(
      'INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)',
      [cleanName, normalizedEmail, hashPassword(password)]
    );
    return { id: result.insertId, name: cleanName, email: normalizedEmail, role: 'customer' };
  } catch (error) {
    if (error.code === 'ER_DUP_ENTRY') {
      const duplicate = new Error('Este email já está cadastrado.');
      duplicate.status = 409;
      duplicate.fields = { email: duplicate.message };
      throw duplicate;
    }
    throw error;
  }
}

export async function login(input = {}) {
  const email = typeof input.email === 'string' ? input.email.trim().toLowerCase() : '';
  const password = typeof input.password === 'string' ? input.password : '';
  if (!email || !password) {
    const error = new Error('Email ou senha inválidos.');
    error.status = 401;
    throw error;
  }
  const [rows] = await pool.execute(
    'SELECT id, name, email, role, password_hash, balance_cents FROM users WHERE email = ?',
    [email]
  );
  if (!rows.length || !verifyPassword(password, rows[0].password_hash)) {
    const error = new Error('Email ou senha inválidos.');
    error.status = 401;
    throw error;
  }
  const { password_hash: ignored, ...user } = rows[0];
  return user;
}

export async function currentUser(userId) {
  const [rows] = await pool.execute(
    'SELECT id, name, email, role, balance_cents FROM users WHERE id = ?',
    [userId]
  );
  return rows[0] || null;
}

export { hashPassword, verifyPassword };
