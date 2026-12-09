import mysql from 'mysql2/promise';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const database = process.env.MYSQL_DATABASE || 'instrument_store';
if (!/^[a-zA-Z0-9_]+$/.test(database)) {
  throw new Error('MYSQL_DATABASE pode conter apenas letras, números e sublinhados.');
}

const connectionOptions = {
  host: process.env.MYSQL_HOST || 'localhost',
  port: Number(process.env.MYSQL_PORT || 3306),
  user: process.env.MYSQL_MIGRATION_USER || process.env.MYSQL_USER || 'root',
  password: process.env.MYSQL_MIGRATION_PASSWORD ?? process.env.MYSQL_PASSWORD ?? '',
  database,
  multipleStatements: true,
  connectTimeout: 10000
};

const transientConnectionErrors = new Set([
  'ECONNREFUSED', 'ETIMEDOUT', 'ECONNRESET', 'EHOSTUNREACH', 'ENETUNREACH', 'EAI_AGAIN'
]);

function hasTransientConnectionError(error) {
  if (transientConnectionErrors.has(error?.code)) return true;
  return Array.isArray(error?.errors) && error.errors.some(hasTransientConnectionError);
}

async function connectWithRetry() {
  const maxAttempts = 12;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      return await mysql.createConnection(connectionOptions);
    } catch (error) {
      if (attempt === maxAttempts || !hasTransientConnectionError(error)) throw error;
      const delayMs = Math.min(1000 * (2 ** (attempt - 1)), 10000);
      console.warn(`MySQL indisponível; nova tentativa em ${delayMs / 1000}s (${attempt}/${maxAttempts - 1}).`);
      await new Promise(resolve => setTimeout(resolve, delayMs));
    }
  }
  throw new Error('Não foi possível conectar ao MySQL.');
}

const connection = await connectWithRetry();

async function migrationExists(version) {
  const [rows] = await connection.execute(
    'SELECT version FROM schema_migrations WHERE version = ?',
    [version]
  );
  return rows.length > 0;
}

async function columnExists(table, column) {
  const [rows] = await connection.execute(
    `SELECT 1 FROM information_schema.columns
     WHERE table_schema = ? AND table_name = ? AND column_name = ?`,
    [database, table, column]
  );
  return rows.length > 0;
}

async function indexExists(table, index) {
  const [rows] = await connection.execute(
    `SELECT 1 FROM information_schema.statistics
     WHERE table_schema = ? AND table_name = ? AND index_name = ?`,
    [database, table, index]
  );
  return rows.length > 0;
}

async function constraintExists(table, constraint) {
  const [rows] = await connection.execute(
    `SELECT 1 FROM information_schema.table_constraints
     WHERE table_schema = ? AND table_name = ? AND constraint_name = ?`,
    [database, table, constraint]
  );
  return rows.length > 0;
}

try {
  await connection.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version VARCHAR(100) PRIMARY KEY,
    applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`);

  if (!(await migrationExists('001_initial_schema'))) {
    const schemaPath = fileURLToPath(new URL('../../database/schema.sql', import.meta.url));
    const schema = await readFile(schemaPath, 'utf8');
    const schemaForDatabase = schema
      .replace(/^\s*CREATE DATABASE IF NOT EXISTS instrument_store;\s*/i, '')
      .replace(/^\s*USE instrument_store;\s*/i, '');
    await connection.query(schemaForDatabase);
    await connection.execute(
      'INSERT INTO schema_migrations (version) VALUES (?)',
      ['001_initial_schema']
    );
    console.log('Migração 001_initial_schema aplicada.');
  }

  if (!(await migrationExists('002_catalog_archive_and_order_idempotency'))) {
    if (!(await columnExists('products', 'archived_at'))) {
      await connection.query('ALTER TABLE products ADD COLUMN archived_at TIMESTAMP NULL DEFAULT NULL');
    }
    if (!(await columnExists('orders', 'idempotency_key'))) {
      await connection.query('ALTER TABLE orders ADD COLUMN idempotency_key CHAR(36) NULL');
    }
    if (!(await indexExists('orders', 'uq_orders_user_idempotency'))) {
      await connection.query(
        'ALTER TABLE orders ADD CONSTRAINT uq_orders_user_idempotency UNIQUE (user_id, idempotency_key)'
      );
    }
    if (!(await indexExists('orders', 'idx_orders_user_created'))) {
      await connection.query('ALTER TABLE orders ADD INDEX idx_orders_user_created (user_id, created_at)');
    }
    if (!(await indexExists('balance_movements', 'idx_movements_user_created'))) {
      await connection.query('ALTER TABLE balance_movements ADD INDEX idx_movements_user_created (user_id, created_at)');
    }
    const checks = [
      ['users', 'chk_users_balance_nonnegative', 'balance_cents BETWEEN 0 AND 9007199254740991'],
      ['products', 'chk_products_price_positive', 'price_cents BETWEEN 1 AND 9007199254740991'],
      ['balance_movements', 'chk_movements_amount_positive', 'amount_cents BETWEEN 1 AND 9007199254740991'],
      ['orders', 'chk_orders_total_positive', 'total_cents BETWEEN 1 AND 9007199254740991'],
      ['order_items', 'chk_items_unit_price_positive', 'unit_price_cents BETWEEN 1 AND 9007199254740991'],
      ['order_items', 'chk_items_quantity_positive', 'quantity > 0']
    ];
    for (const [table, name, expression] of checks) {
      if (!(await constraintExists(table, name))) {
        await connection.query(`ALTER TABLE \`${table}\` ADD CONSTRAINT \`${name}\` CHECK (${expression})`);
      }
    }
    await connection.execute(
      'INSERT INTO schema_migrations (version) VALUES (?)',
      ['002_catalog_archive_and_order_idempotency']
    );
    console.log('Migração 002_catalog_archive_and_order_idempotency aplicada.');
  }

  if (!(await migrationExists('003_persistent_sessions'))) {
    await connection.query(`CREATE TABLE IF NOT EXISTS sessions (
      token_hash CHAR(64) PRIMARY KEY,
      user_id INT UNSIGNED NOT NULL,
      expires_at TIMESTAMP NOT NULL,
      created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
      CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      INDEX idx_sessions_expires (expires_at)
    )`);
    await connection.execute(
      'INSERT INTO schema_migrations (version) VALUES (?)',
      ['003_persistent_sessions']
    );
    console.log('MigraÃ§Ã£o 003_persistent_sessions aplicada.');
  }

  if (!(await migrationExists('004_correct_instrument_images'))) {
    await connection.execute(
      `UPDATE products
       SET image_url = ?
       WHERE slug = 'bateria-pulso'
         AND (image_url IS NULL OR image_url = ?)`,
      [
        'https://commons.wikimedia.org/wiki/Special:FilePath/5-piece_drum_kit_with_two_crash_cymbals.jpg?width=800',
        'https://images.unsplash.com/photo-1543443258-92b04ad5ec67?w=800'
      ]
    );
    await connection.execute(
      `UPDATE products
       SET image_url = ?
       WHERE slug = 'saxofone-brisa'
         AND (image_url IS NULL OR image_url = ?)`,
      [
        'https://commons.wikimedia.org/wiki/Special:FilePath/KeilwerthAltoSax.JPG?width=800',
        'https://images.unsplash.com/photo-1605020420620-20c943cc4669?w=800'
      ]
    );
    await connection.execute(
      'INSERT INTO schema_migrations (version) VALUES (?)',
      ['004_correct_instrument_images']
    );
    console.log('Migração 004_correct_instrument_images aplicada.');
  }
} catch (error) {
  console.error('Falha ao executar migrações:', error.code || error.message);
  process.exitCode = 1;
} finally {
  await connection.end();
}

