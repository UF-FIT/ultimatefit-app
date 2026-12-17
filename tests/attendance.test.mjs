import assert from 'node:assert/strict';
import test from 'node:test';
import {loadPure} from './helpers/load-pure.mjs';

const {studentMonthSummary, studentHistory, attendanceTone, monthStats, shiftMonth} = loadPure('src/lib/attendance.js', ['studentMonthSummary', 'studentHistory', 'attendanceTone', 'monthStats', 'shiftMonth']);

const summary = {current: '2026-12', months: [
  {student_id: 'a', month: '2026-12', present: 6, absent: 0, unregistered: 0, upcoming: 3},
  {student_id: 'b', month: '2026-12', present: 3, absent: 3, unregistered: 0, upcoming: 2},
  {student_id: 'b', month: '2026-11', present: 8, absent: 1, unregistered: 0, upcoming: 0},
], packs: [{student_id: 'c', total: 8, used: 3}]};

test('previstas = presenças + faltas + por registar + por vir', () => {
  const s = studentMonthSummary(summary, 'a');
  assert.equal(s.expected, 9);
  assert.equal(s.present, 6);
  assert.equal(s.tone, 'good');
});

test('a cor conta só as aulas já passadas', () => {
  assert.equal(studentMonthSummary(summary, 'b').tone, 'bad');
  assert.equal(attendanceTone(monthStats({present: 0, absent: 0, upcoming: 4})), 'none');
  assert.equal(attendanceTone(monthStats({present: 4, absent: 1})), 'warn');
});

test('sem marcações usa o pack; sem nada não mostra', () => {
  assert.equal(studentMonthSummary(summary, 'c').kind, 'pack');
  assert.equal(studentMonthSummary(summary, 'z'), null);
});

test('histórico de 6 meses acaba no mês corrente', () => {
  const h = studentHistory(summary, 'b', 6);
  assert.equal(h.length, 6);
  assert.equal(h[5].key, '2026-12');
  assert.equal(h[4].present, 8);
  assert.equal(shiftMonth('2026-01', -1), '2025-12');
});
