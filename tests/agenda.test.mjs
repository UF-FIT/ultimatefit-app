import assert from 'node:assert/strict';
import test from 'node:test';
import {loadPure} from './helpers/load-pure.mjs';

const {attendanceView, attendanceLabels, addDays, monday} = loadPure('src/lib/agenda.js', ['attendanceView', 'attendanceLabels', 'addDays', 'monday']);

test('"Marcar presença" só aparece para alunos por registar', () => {
  assert.equal(attendanceView('booked').type, 'markPresent');
  assert.equal(attendanceView(undefined).type, 'markPresent');
  for (const status of ['present', 'absent', 'cancelled']) {
    assert.equal(attendanceView(status).type, 'badge', `${status} não deve mostrar o botão`);
  }
});

test('falta e cancelamento mostram a etiqueta certa', () => {
  assert.deepEqual({...attendanceView('absent')}, {type: 'badge', tone: 'absent', label: 'Faltou'});
  assert.deepEqual({...attendanceView('cancelled')}, {type: 'badge', tone: 'cancelled', label: 'Cancelada'});
  assert.equal(attendanceView('present').label, attendanceLabels.present);
});

test('datas da agenda atravessam meses e anos', () => {
  assert.equal(addDays('2026-11-30', 1), '2026-12-01');
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
});

test('a semana começa à segunda-feira', () => {
  assert.equal(monday('2026-12-02'), '2026-11-30'); // quarta
  assert.equal(monday('2026-12-06'), '2026-11-30'); // domingo
  assert.equal(monday('2026-11-30'), '2026-11-30'); // segunda
});
