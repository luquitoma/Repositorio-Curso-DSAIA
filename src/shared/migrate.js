import mysql from 'mysql2/promise';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const database = process.env.MYSQL_DATABASE || 'instrument_store';
if (!/^[a-zA-Z0-9_]+$/.test(database)) {
  throw new Error('MYSQL_DATABASE pode conter apenas letras, números e sublinhados.');
}

const connection = await mysql.createConnection({
  host: process.env.MYSQL_HOST || 'localhost',
  port: Number(process.env.MYSQL_PORT || 3306),
  user: process.env.MYSQL_MIGRATION_USER || process.env.MYSQL_USER || 'root',
  password: process.env.MYSQL_MIGRATION_PASSWORD ?? process.env.MYSQL_PASSWORD ?? '',
  database,
  multipleStatements: true
});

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
} catch (error) {
  console.error('Falha ao executar migrações:', error.code || error.message);
  process.exitCode = 1;
} finally {
  await connection.end();
}

