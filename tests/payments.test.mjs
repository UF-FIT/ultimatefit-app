import assert from 'node:assert/strict';
import test from 'node:test';
import {loadPure} from './helpers/load-pure.mjs';

const {cents, paymentState} = loadPure('src/lib/payments.js', ['cents', 'paymentState']);

test('valores em euros são convertidos em cêntimos sem erros de arredondamento', () => {
  assert.equal(cents('45'), 4500);
  assert.equal(cents('12,50'), 1250);
  assert.equal(cents('0.1'), 10);
  assert.equal(cents(' 19.99 '), 1999);
});

test('valores inválidos são recusados', () => {
  for (const value of ['', 'abc', '-5', '10,555', '0', '1000000,01']) {
    assert.throws(() => cents(value), undefined, `devia recusar "${value}"`);
  }
});

test('pagamento pendente fora do prazo passa a "em atraso"', () => {
  assert.equal(paymentState({status: 'pending', due_on: '2026-11-30'}, '2026-12-02'), 'overdue');
  assert.equal(paymentState({status: 'pending', due_on: '2026-12-02'}, '2026-12-02'), 'pending');
  assert.equal(paymentState({status: 'paid', due_on: '2026-11-01'}, '2026-12-02'), 'paid');
});
