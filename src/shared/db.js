import mysql from 'mysql2/promise';

const isProduction = process.env.NODE_ENV === 'production';

if (isProduction && !process.env.MYSQL_PASSWORD) {
  throw new Error('MYSQL_PASSWORD deve ser configurada em produção.');
}

export const pool = mysql.createPool({
  host: process.env.MYSQL_HOST || 'localhost',
  port: Number(process.env.MYSQL_PORT || 3306),
  database: process.env.MYSQL_DATABASE || 'instrument_store',
  user: process.env.MYSQL_USER || 'root',
  password: process.env.MYSQL_PASSWORD ?? '',
  waitForConnections: true,
  connectionLimit: 10,
  decimalNumbers: true
});

export async function withTransaction(callback) {
  const connection = await pool.getConnection();
  let transactionStarted = false;
  try {
    await connection.beginTransaction();
    transactionStarted = true;
    const result = await callback(connection);
    await connection.commit();
    transactionStarted = false;
    return result;
  } catch (error) {
    if (transactionStarted) {
      try {
        await connection.rollback();
      } catch (rollbackError) {
        console.error('Falha ao reverter transação MySQL.', rollbackError);
      }
    }
    throw error;
  } finally {
    connection.release();
  }
}

export async function closeDatabase() {
  await pool.end();
}
