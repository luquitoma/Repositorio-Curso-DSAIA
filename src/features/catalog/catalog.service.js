import { pool } from '../../shared/db.js';

export async function listCategories() {
  const [rows] = await pool.execute(
    'SELECT id, name, slug, description FROM categories ORDER BY name'
  );
  return rows;
}

export async function findCategory(slug) {
  const [rows] = await pool.execute(
    'SELECT id, name, slug, description FROM categories WHERE slug = ?',
    [slug]
  );
  return rows[0] || null;
}

export async function listProducts(categorySlug) {
  const query = `SELECT p.id, p.name, p.slug, p.description, p.price_cents, p.image_url,
    p.available, c.name AS category_name, c.slug AS category_slug
    FROM products p JOIN categories c ON c.id = p.category_id
    WHERE p.archived_at IS NULL ${categorySlug ? 'AND c.slug = ?' : ''}
    ORDER BY p.name`;
  const [rows] = await pool.execute(query, categorySlug ? [categorySlug] : []);
  return rows;
}

export async function findProduct(slug) {
  const [rows] = await pool.execute(
    `SELECT p.id, p.name, p.slug, p.description, p.price_cents, p.image_url,
      p.available, c.name AS category_name, c.slug AS category_slug
     FROM products p JOIN categories c ON c.id = p.category_id
     WHERE p.slug = ? AND p.archived_at IS NULL`,
    [slug]
  );
  return rows[0] || null;
}

function invalid(message) {
  const error = new Error(message);
  error.status = 400;
  return error;
}

function validateText(value, label, maxLength) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > maxLength) {
    throw invalid(`${label} é obrigatório e deve ter até ${maxLength} caracteres.`);
  }
  return value.trim();
}

function validateSlug(slug, maxLength = 160) {
  const value = validateText(slug, 'Slug', maxLength);
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value)) {
    throw invalid('Slug deve conter apenas letras minúsculas, números e hífens.');
  }
  return value;
}

export async function createCategory(input = {}) {
  const name = validateText(input.name, 'Nome', 120);
  const slug = validateSlug(input.slug, 120);
  const description = validateText(input.description, 'Descrição', 5000);
  const [result] = await pool.execute(
    'INSERT INTO categories (name, slug, description) VALUES (?, ?, ?)',
    [name, slug, description]
  );
  return { id: result.insertId, name, slug, description };
}

export async function createProduct(input = {}) {
  const categoryId = Number(input.categoryId);
  const name = validateText(input.name, 'Nome', 160);
  const slug = validateSlug(input.slug);
  const description = validateText(input.description, 'Descrição', 5000);
  const priceCents = Number(input.priceCents);
  const imageUrl = input.imageUrl == null || input.imageUrl === ''
    ? null
    : validateText(input.imageUrl, 'URL da imagem', 500);
  if (!Number.isSafeInteger(categoryId) || categoryId <= 0) throw invalid('Categoria inválida.');
  if (!Number.isSafeInteger(priceCents) || priceCents <= 0) throw invalid('O preço deve ser um valor positivo em centavos.');
  if (imageUrl && !/^https?:\/\/\S+$/i.test(imageUrl)) throw invalid('A URL da imagem deve usar http ou https.');
  const [category] = await pool.execute('SELECT id FROM categories WHERE id = ?', [categoryId]);
  if (!category.length) {
    const error = new Error('Categoria não encontrada.');
    error.status = 422;
    throw error;
  }
  const [result] = await pool.execute(
    `INSERT INTO products
      (category_id, name, slug, description, price_cents, image_url)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [categoryId, name, slug, description, priceCents, imageUrl]
  );
  return { id: result.insertId, name, slug, description, price_cents: priceCents, available: true };
}

export async function updateProduct(productId, input = {}) {
  const id = Number(productId);
  if (!Number.isSafeInteger(id) || id <= 0) throw invalid('Produto inválido.');
  const updates = [];
  const values = [];
  if (Object.hasOwn(input, 'name')) {
    updates.push('name = ?');
    values.push(validateText(input.name, 'Nome', 160));
  }
  if (Object.hasOwn(input, 'slug')) {
    updates.push('slug = ?');
    values.push(validateSlug(input.slug));
  }
  if (Object.hasOwn(input, 'description')) {
    updates.push('description = ?');
    values.push(validateText(input.description, 'Descrição', 5000));
  }
  if (Object.hasOwn(input, 'priceCents')) {
    const priceCents = Number(input.priceCents);
    if (!Number.isSafeInteger(priceCents) || priceCents <= 0) {
      throw invalid('O preço deve ser um valor positivo em centavos.');
    }
    updates.push('price_cents = ?');
    values.push(priceCents);
  }
  if (Object.hasOwn(input, 'categoryId')) {
    const categoryId = Number(input.categoryId);
    if (!Number.isSafeInteger(categoryId) || categoryId <= 0) throw invalid('Categoria inválida.');
    const [category] = await pool.execute('SELECT id FROM categories WHERE id = ?', [categoryId]);
    if (!category.length) {
      const error = new Error('Categoria não encontrada.');
      error.status = 422;
      throw error;
    }
    updates.push('category_id = ?');
    values.push(categoryId);
  }
  if (Object.hasOwn(input, 'imageUrl')) {
    const imageUrl = input.imageUrl == null || input.imageUrl === ''
      ? null
      : validateText(input.imageUrl, 'URL da imagem', 500);
    if (imageUrl && !/^https?:\/\/\S+$/i.test(imageUrl)) throw invalid('A URL da imagem deve usar http ou https.');
    updates.push('image_url = ?');
    values.push(imageUrl);
  }
  if (Object.hasOwn(input, 'available')) {
    if (typeof input.available !== 'boolean') throw invalid('Disponibilidade deve ser verdadeira ou falsa.');
    updates.push('available = ?');
    values.push(input.available);
  }
  if (!updates.length) throw invalid('Informe ao menos um campo para atualizar.');
  values.push(id);
  const [result] = await pool.execute(
    `UPDATE products SET ${updates.join(', ')} WHERE id = ? AND archived_at IS NULL`,
    values
  );
  if (!result.affectedRows) {
    const [existing] = await pool.execute(
      'SELECT id FROM products WHERE id = ? AND archived_at IS NULL',
      [id]
    );
    if (!existing.length) {
      const error = new Error('Produto não encontrado.');
      error.status = 404;
      throw error;
    }
  }
  const [rows] = await pool.execute(
    `SELECT id, name, slug, description, price_cents, image_url, available
     FROM products WHERE id = ?`,
    [id]
  );
  return rows[0];
}

export async function archiveProduct(productId) {
  const id = Number(productId);
  if (!Number.isSafeInteger(id) || id <= 0) throw invalid('Produto inválido.');
  const [result] = await pool.execute(
    'UPDATE products SET archived_at = CURRENT_TIMESTAMP, available = FALSE WHERE id = ? AND archived_at IS NULL',
    [id]
  );
  if (!result.affectedRows) {
    const error = new Error('Produto não encontrado.');
    error.status = 404;
    throw error;
  }
  return { id, archived: true };
}
