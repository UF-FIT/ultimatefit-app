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

const {partnerSettlement} = loadPure('src/lib/studio.js', ['partnerSettlement']);

test('acerto de contas: quem recebeu mais no bolso dá a diferença ao outro', () => {
  const s = partnerSettlement({
    charges: [
      {amount_cents: 3500, received_by: 'partner_a'},
      {amount_cents: 3500, received_by: 'partner_a'},
      {amount_cents: 4500, received_by: 'partner_b'},
      {amount_cents: 3500, received_by: 'studio'},
      {amount_cents: 3000, received_by: null},
    ],
    incomeRecords: [{amount_cents: 1000, received_by: 'partner_b'}],
    expenseRecords: [{amount_cents: 500, expense_paid_by: 'partner_a'}, {amount_cents: 9999, expense_paid_by: 'studio'}],
    partnerAPercent: 50,
  });
  assert.equal(s.receivedA, 7000);
  assert.equal(s.receivedB, 5500);
  assert.equal(s.receivedStudio, 3500);
  assert.equal(s.netA, 6500);
  assert.equal(s.netB, 5500);
  assert.equal(s.transfer, 500); // Rui dá 5 € ao Manuel
  assert.equal(s.unassignedCount, 1);
  assert.equal(s.unassignedCents, 3000);
});

test('acerto de contas respeita a percentagem e pode ser ao contrário', () => {
  const s = partnerSettlement({charges: [{amount_cents: 10000, received_by: 'partner_b'}], partnerAPercent: 60});
  assert.equal(s.transfer, -6000); // Manuel dá 60 € ao Rui
});
