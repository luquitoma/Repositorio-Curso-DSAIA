import http from 'node:http';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import {
  register, login, createSession, getSessionUser, getSessionTtlSeconds,
  removeSession, currentUser
} from './features/auth/auth.service.js';
import {
  listCategories, findCategory, listProducts, findProduct, createCategory,
  createProduct, updateProduct, archiveProduct
} from './features/catalog/catalog.service.js';
import { addBalance, getSandboxLimits } from './features/sandbox/sandbox.service.js';
import { purchase, listOrders } from './features/orders/orders.service.js';

const root = path.dirname(fileURLToPath(import.meta.url));
const publicRoot = path.join(root, '..', 'public');
const port = Number(process.env.PORT || 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT deve ser um inteiro entre 1 e 65535.');
}

function json(response, status, data, headers = {}) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', ...headers });
  response.end(JSON.stringify(data));
}

function errorResponse(response, error) {
  const statusByCode = {
    ER_DUP_ENTRY: 409,
    ER_NO_REFERENCED_ROW_2: 422,
    ER_CHECK_CONSTRAINT_VIOLATED: 422
  };
  const requestedStatus = Number.isInteger(error.status) ? error.status : statusByCode[error.code];
  const status = requestedStatus >= 400 && requestedStatus <= 599 ? requestedStatus : 500;
  if (status === 500) console.error('Erro interno na API:', error.code || error.name || 'unknown');
  const databaseMessage = statusByCode[error.code]
    ? (error.code === 'ER_DUP_ENTRY' ? 'Já existe um registro com esses dados.' : 'Os dados informados não são válidos.')
    : null;
  json(response, status, {
    error: status === 500 ? 'Erro interno do servidor.' : databaseMessage || error.message,
    ...(error.fields && status !== 500 ? { fields: error.fields } : {})
  });
}

async function body(request) {
  if (request.body && typeof request.body === 'object' && !Buffer.isBuffer(request.body)) {
    if (Array.isArray(request.body)) {
      const error = new Error('O corpo JSON deve ser um objeto.');
      error.status = 400;
      throw error;
    }
    return request.body;
  }
  const chunks = [];
  let length = 0;
  for await (const chunk of request) {
    length += chunk.length;
    if (length > 1024 * 1024) {
      const error = new Error('O corpo da requisição excede o limite permitido.');
      error.status = 413;
      throw error;
    }
    chunks.push(chunk);
  }
  if (!length) return {};
  let parsed;
  try {
    parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    const error = new Error('JSON inválido.');
    error.status = 400;
    throw error;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    const error = new Error('O corpo JSON deve ser um objeto.');
    error.status = 400;
    throw error;
  }
  return parsed;
}

async function requireUser(request) {
  const session = await getSessionUser(request);
  if (!session) {
    const error = new Error('Autenticação necessária.');
    error.status = 401;
    throw error;
  }
  const user = await currentUser(session.id);
  if (!user) {
    const error = new Error('Sessão inválida.');
    error.status = 401;
    throw error;
  }
  return user;
}

async function requireAdmin(request) {
  const user = await requireUser(request);
  if (user.role !== 'admin') {
    const error = new Error('Acesso administrativo necessário.');
    error.status = 403;
    throw error;
  }
  return user;
}

async function api(request, response, url) {
  const { pathname, searchParams } = url;
  if (request.method === 'GET' && pathname === '/api/categories') {
    return json(response, 200, await listCategories());
  }
  if (request.method === 'GET' && pathname === '/api/products') {
    const categorySlug = searchParams.get('category');
    if (categorySlug && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(categorySlug)) {
      const error = new Error('Categoria inválida.');
      error.status = 400;
      throw error;
    }
    if (categorySlug && !(await findCategory(categorySlug))) {
      return json(response, 404, { error: 'Categoria não encontrada.' });
    }
    return json(response, 200, await listProducts(categorySlug));
  }
  if (request.method === 'GET' && pathname.startsWith('/api/products/')) {
    let slug;
    try { slug = decodeURIComponent(pathname.split('/').pop()); } catch {
      const error = new Error('Slug de produto inválido.');
      error.status = 400;
      throw error;
    }
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
      return json(response, 404, { error: 'Produto não encontrado.' });
    }
    const product = await findProduct(slug);
    return product ? json(response, 200, product) : json(response, 404, { error: 'Produto não encontrado.' });
  }
  if (request.method === 'POST' && pathname === '/api/auth/register') {
    const user = await register(await body(request));
    return json(response, 201, user);
  }
  if (request.method === 'POST' && pathname === '/api/auth/login') {
    const user = await login(await body(request));
    return json(response, 200, user, {
      'Set-Cookie': `instrument_session=${await createSession(user.id)}; Max-Age=${getSessionTtlSeconds()}; HttpOnly; SameSite=Lax; Path=/${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`
    });
  }
  if (request.method === 'POST' && pathname === '/api/auth/logout') {
    await removeSession(request);
    return json(response, 200, { ok: true }, {
      'Set-Cookie': `instrument_session=; Max-Age=0; HttpOnly; SameSite=Lax; Path=/${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`
    });
  }
  if (request.method === 'GET' && pathname === '/api/auth/me') {
    return json(response, 200, await requireUser(request));
  }
  if (request.method === 'POST' && pathname === '/api/sandbox/credit') {
    const user = await requireUser(request);
    const result = await addBalance({ userId: user.id, amountCents: Number((await body(request)).amountCents) });
    return json(response, 200, result);
  }
  if (request.method === 'GET' && pathname === '/api/sandbox/limits') {
    return json(response, 200, getSandboxLimits());
  }
  if (request.method === 'POST' && pathname === '/api/orders') {
    const user = await requireUser(request);
    const payload = await body(request);
    return json(response, 201, await purchase({
      userId: user.id,
      productId: Number(payload.productId),
      idempotencyKey: payload.idempotencyKey
    }));
  }
  if (request.method === 'GET' && pathname === '/api/orders') {
    const user = await requireUser(request);
    return json(response, 200, await listOrders(user.id));
  }
  if (request.method === 'POST' && pathname === '/api/admin/categories') {
    await requireAdmin(request);
    return json(response, 201, await createCategory(await body(request)));
  }
  if (request.method === 'POST' && pathname === '/api/admin/products') {
    await requireAdmin(request);
    return json(response, 201, await createProduct(await body(request)));
  }
  const productAdminPath = pathname.match(/^\/api\/admin\/products\/(\d+)$/);
  if (productAdminPath && request.method === 'PATCH') {
    await requireAdmin(request);
    return json(response, 200, await updateProduct(productAdminPath[1], await body(request)));
  }
  if (productAdminPath && request.method === 'DELETE') {
    await requireAdmin(request);
    return json(response, 200, await archiveProduct(productAdminPath[1]));
  }
  return json(response, 404, { error: 'Rota não encontrada.' });
}

async function staticFile(request, response, url) {
  let requested;
  try { requested = decodeURIComponent(url.pathname); } catch {
    return json(response, 400, { error: 'Caminho inválido.' });
  }
  if (requested === '/') requested = '/index.html';
  const filePath = path.resolve(publicRoot, `.${requested}`);
  const relativePath = path.relative(publicRoot, filePath);
  if (relativePath.startsWith('..') || path.isAbsolute(relativePath)) {
    return json(response, 403, { error: 'Acesso negado.' });
  }
  try {
    const content = await readFile(filePath);
    const extension = path.extname(filePath);
    const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
    response.writeHead(200, { 'Content-Type': `${types[extension] || 'application/octet-stream'}; charset=utf-8` });
    response.end(content);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    if (request.method === 'GET' && !path.extname(filePath)) {
      const fallback = await readFile(path.join(publicRoot, 'index.html'));
      response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      response.end(fallback);
    } else {
      json(response, 404, { error: 'Recurso não encontrado.' });
    }
  }
}

export async function handle(request, response) {
  try {
    const url = new URL(request.url, `http://${request.headers.host || 'localhost'}`);
    if (url.pathname.startsWith('/api/')) await api(request, response, url);
    else await staticFile(request, response, url);
  } catch (error) {
    errorResponse(response, error);
  }
}

export const server = http.createServer(handle);

if (process.env.NODE_ENV !== 'test' && process.env.VERCEL !== '1') {
  server.listen(port, () => console.log(`Instrument Store em http://localhost:${port}`));
  const shutdown = () => server.close(() => process.exit(0));
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}
