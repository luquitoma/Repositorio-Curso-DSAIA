import { pool, withTransaction } from '../../shared/db.js';

export async function purchase({ userId, productId, idempotencyKey }) {
  if (!Number.isSafeInteger(productId) || productId <= 0) {
    const error = new Error('Produto inválido.');
    error.status = 400;
    throw error;
  }
  if (typeof idempotencyKey !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(idempotencyKey)) {
    const error = new Error('Chave de compra inválida.');
    error.status = 400;
    throw error;
  }
  return withTransaction(async (connection) => {
    const [users] = await connection.execute(
      'SELECT balance_cents FROM users WHERE id = ? FOR UPDATE',
      [userId]
    );
    if (!users.length) {
      const error = new Error('Conta não encontrada.');
      error.status = 401;
      throw error;
    }
    const [previousOrders] = await connection.execute(
      `SELECT o.id, o.total_cents, i.product_id, i.product_name
       FROM orders o JOIN order_items i ON i.order_id = o.id
       WHERE o.user_id = ? AND o.idempotency_key = ?`,
      [userId, idempotencyKey]
    );
    if (previousOrders.length) {
      const previous = previousOrders[0];
      if (Number(previous.product_id) !== productId) {
        const error = new Error('Esta chave de compra já foi usada para outro produto.');
        error.status = 409;
        throw error;
      }
      return {
        id: previous.id,
        product: previous.product_name,
        total_cents: previous.total_cents,
        repeated: true
      };
    }
    const [products] = await connection.execute(
      'SELECT id, name, price_cents, available FROM products WHERE id = ? AND archived_at IS NULL FOR UPDATE',
      [productId]
    );
    if (!products.length || !products[0].available) {
      const error = new Error('Produto indisponível para compra.');
      error.status = 409;
      throw error;
    }
    const product = products[0];
    if (Number(users[0].balance_cents) < Number(product.price_cents)) {
      const error = new Error('Saldo fictício insuficiente.');
      error.status = 422;
      throw error;
    }
    const [order] = await connection.execute(
      'INSERT INTO orders (user_id, total_cents, idempotency_key) VALUES (?, ?, ?)',
      [userId, product.price_cents, idempotencyKey]
    );
    await connection.execute(
      'INSERT INTO order_items (order_id, product_id, product_name, unit_price_cents) VALUES (?, ?, ?, ?)',
      [order.insertId, product.id, product.name, product.price_cents]
    );
    const [debit] = await connection.execute(
      'UPDATE users SET balance_cents = balance_cents - ? WHERE id = ? AND balance_cents >= ?',
      [product.price_cents, userId, product.price_cents]
    );
    if (!debit.affectedRows) {
      const error = new Error('Saldo fictício insuficiente.');
      error.status = 422;
      throw error;
    }
    await connection.execute(
      `INSERT INTO balance_movements (user_id, amount_cents, type, reason)
       VALUES (?, ?, 'debit', ?)`,
      [userId, product.price_cents, `Compra simulada #${order.insertId}`]
    );
    return { id: order.insertId, product: product.name, total_cents: product.price_cents, repeated: false };
  });
}

export async function listOrders(userId) {
  const [rows] = await pool.execute(
    `SELECT o.id, o.total_cents, o.status, o.created_at, i.product_name
     FROM orders o JOIN order_items i ON i.order_id = o.id
     WHERE o.user_id = ? ORDER BY o.created_at DESC`,
    [userId]
  );
  return rows;
}
