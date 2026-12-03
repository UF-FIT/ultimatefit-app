import assert from 'node:assert/strict';
import test from 'node:test';
import {loadPure} from './helpers/load-pure.mjs';

const {missingInvoiceFields} = loadPure('src/lib/invoices.js', ['missingInvoiceFields']);

test('indica os dados fiscais em falta para passar a fatura', () => {
  assert.deepEqual([...missingInvoiceFields({})], ['NIF', 'morada', 'código postal', 'localidade', 'email']);
  assert.deepEqual([...missingInvoiceFields({nif: '123456789', address: 'Rua A', postalCode: '3880-000', city: 'Ovar', email: 'a@b.pt'})], []);
  assert.deepEqual([...missingInvoiceFields({nif: '1', address: 'x', postalCode: 'y', city: 'z', email: 'sem-arroba'})], ['email']);
});
