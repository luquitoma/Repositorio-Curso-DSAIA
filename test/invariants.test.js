import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from '../src/features/auth/auth.service.js';
import { createProduct, updateProduct } from '../src/features/catalog/catalog.service.js';
import { addBalance } from '../src/features/sandbox/sandbox.service.js';
import { purchase } from '../src/features/orders/orders.service.js';

test('registration rejects invalid fields before database access', async () => {
  await assert.rejects(register({ name: 'A', email: 'not-an-email', password: 'short' }), {
    status: 400
  });
});

test('catalog writes reject invalid slugs and prices before database access', async () => {
  await assert.rejects(createProduct({
    categoryId: 1,
    name: 'Produto',
    slug: 'Slug Inválido',
    description: 'Descrição',
    priceCents: 500
  }), { status: 400 });
  await assert.rejects(updateProduct(1, { priceCents: 0 }), { status: 400 });
});

test('sandbox rejects invalid credits before opening a database transaction', async () => {
  await assert.rejects(addBalance({ userId: 1, amountCents: 0 }), { status: 400 });
  await assert.rejects(addBalance({ userId: 1, amountCents: -1 }), { status: 400 });
});

test('purchases require a valid product and idempotency key before database access', async () => {
  await assert.rejects(purchase({ userId: 1, productId: 0, idempotencyKey: 'not-a-uuid' }), {
    status: 400
  });
  await assert.rejects(purchase({ userId: 1, productId: 1 }), { status: 400 });
});

test('invalid email is surfaced as a field-level registration error', async () => {
  await assert.rejects(
    register({ name: 'Pessoa Exemplo', email: 'EXEMPLO@INVALID', password: 'senha-segura-123' }),
    (error) => error.status === 400 && error.fields.email === 'Informe um email válido com até 254 caracteres.'
  );
});
