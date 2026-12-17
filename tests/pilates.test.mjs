import assert from 'node:assert/strict';
import test from 'node:test';
import {loadPure} from './helpers/load-pure.mjs';

const {pilatesTeacherSummary} = loadPure('src/lib/studio.js', ['pilatesTeacherSummary']);

test('pagamento por professor soma só as aulas dadas, com o valor de cada aula', () => {
  const classes = [
    {teacher_name: 'Diana', status: 'given', rate_cents: 2000},
    {teacher_name: 'Diana', status: 'given', rate_cents: 2000},
    {teacher_name: 'Diana', status: 'planned', rate_cents: 2000},
    {teacher_name: 'Diana', status: 'cancelled', rate_cents: 2000},
    {teacher_name: 'Sofia', status: 'given', rate_cents: 2500},
  ];
  const payouts = [{source_ref: 'Diana', status: 'pending', amount_cents: 4000}];
  const [diana, sofia] = pilatesTeacherSummary(classes, payouts);
  assert.equal(diana.teacher, 'Diana');
  assert.equal(diana.given, 2);
  assert.equal(diana.planned, 1);
  assert.equal(diana.due, 4000);
  assert.equal(diana.payout.amount_cents, 4000);
  assert.equal(sofia.due, 2500);
  assert.equal(sofia.payout, null);
});

test('um pagamento já registado sem aulas no mês continua visível', () => {
  const [row] = pilatesTeacherSummary([], [{source_ref: 'Diana', status: 'paid', amount_cents: 16000}]);
  assert.equal(row.due, 0);
  assert.equal(row.payout.status, 'paid');
});
