import { withTransaction } from '../../shared/db.js';

const DEFAULT_MAX_CREDIT_CENTS = 1000000;
const configuredMaxCredit = process.env.MAX_SANDBOX_CREDIT_CENTS;
const parsedMaxCredit = configuredMaxCredit === undefined
  ? DEFAULT_MAX_CREDIT_CENTS
  : Number(configuredMaxCredit);

if (!Number.isSafeInteger(parsedMaxCredit) || parsedMaxCredit <= 0) {
  throw new Error('MAX_SANDBOX_CREDIT_CENTS deve ser um inteiro positivo.');
}

export function getSandboxLimits() {
  return { maxCreditCents: parsedMaxCredit };
}

export async function addBalance({ userId, amountCents }) {
  const { maxCreditCents } = getSandboxLimits();
  if (!Number.isSafeInteger(amountCents) || amountCents <= 0 || amountCents > maxCreditCents) {
    const error = new Error(`Informe um valor inteiro positivo de até ${maxCreditCents} centavos.`);
    error.status = 400;
    throw error;
  }
  return withTransaction(async (connection) => {
    const [result] = await connection.execute(
      'UPDATE users SET balance_cents = balance_cents + ? WHERE id = ? AND balance_cents <= ?',
      [amountCents, userId, Number.MAX_SAFE_INTEGER - amountCents]
    );
    if (!result.affectedRows) {
      const error = new Error('Conta não encontrada ou limite de saldo atingido.');
      error.status = 422;
      throw error;
    }
    await connection.execute(
      `INSERT INTO balance_movements (user_id, amount_cents, type, reason)
       VALUES (?, ?, 'credit', 'Crédito gerado no sandbox fictício')`,
      [userId, amountCents]
    );
    const [rows] = await connection.execute(
      'SELECT balance_cents FROM users WHERE id = ?',
      [userId]
    );
    return rows[0];
  });
}
