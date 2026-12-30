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

const more = loadPure('src/lib/agenda.js', ['pastDateWarning', 'savedSessionMessage']);

test('a confirmação diz em que dia e hora ficou a sessão', () => {
  assert.equal(more.savedSessionMessage('2026-11-03T11:00'), 'Sessão guardada para terça-feira, 3 de novembro às 11:00.');
});

test('aviso quando a data escolhida ficou bem para trás', () => {
  assert.match(more.pastDateWarning('2026-11-03', '2026-12-02'), /há 29 dias/);
  assert.equal(more.pastDateWarning('2026-11-30', '2026-12-02'), '');
  assert.equal(more.pastDateWarning('2026-12-10', '2026-12-02'), '');
});

test('número da aula dentro do pack', () => {
  const {numberPackSessions, sessionPackLabels} = loadPure('src/lib/agenda.js', ['numberPackSessions', 'sessionPackLabels']);
  const row = (session_id, day, status, deduct, student_id = 'a', pack_id = 'p') => ({session_id, student_id, pack_id, status, deduct, starts_at: `2026-12-${day}T10:00:00+00:00`});
  const rows = [
    row('s4', '20', 'booked', false), row('s1', '01', 'present', true), row('s1', '01', 'present', true, 'b'),
    row('s2', '05', 'cancelled', false), row('s2b', '06', 'absent', false), row('s3', '10', 'absent', true), row('s5', '22', 'booked', false),
  ];
  const n = numberPackSessions(rows);
  assert.deepEqual({...n}, {'p:s1': 1, 'p:s3': 2, 'p:s4': 3, 'p:s5': 4});
  const labels = (id, total = 10) => Array.from(sessionPackLabels(rows.filter(r => r.session_id === id), [{id: 'p', total}], n), l => l.text);
  assert.deepEqual(labels('s1'), ['1 de 10']);
  assert.deepEqual(labels('s2'), []);
  assert.deepEqual(labels('s5'), ['4 de 10']);
  assert.deepEqual(labels('s5', 3), ['pack esgotado']);
});

const {eventNameOptions, repeatedFirstNames, fitName} = loadPure('src/lib/agenda.js', ['eventNameOptions', 'repeatedFirstNames', 'fitName']);

test('nomes na grelha: uma linha, apelido só quando distingue', () => {
  const repeated = repeatedFirstNames(['Ana Teste Silva', 'Ana Prova Jesus', 'Filipe Demo Oliveira', 'Filipe Santos', 'Susana Santos', 'Daniel Silva']);
  const first = names => eventNameOptions(names, repeated)[0];
  assert.equal(first(['Ana Teste da Silva', 'Daniel Silva']), 'Ana Silva + Daniel');
  assert.equal(first(['Ana Prova Jesus', 'Adolfo Jesus']), 'Ana Jesus + Adolfo');
  assert.equal(first(['Mariana Um', 'Isabel Dois']), 'Mariana + Isabel');
  assert.equal(first(['Susana Santos', 'Filipe Santos']), 'Susana + Filipe');
  const duo = eventNameOptions(['Elisabete Dias', 'Filipe Demo Oliveira'], repeated);
  assert.deepEqual([...duo], ['Elisabete + Filipe Oliveira', 'Elisabete + Filipe']);
  assert.equal(fitName(duo, 20, text => text.length), 'Elisabete + Filipe');
  assert.equal(fitName(duo, 40, text => text.length), 'Elisabete + Filipe Oliveira');
  assert.equal(fitName(eventNameOptions(['Marta Modelo dos Santos Rocha'], repeated), 20, text => text.length), 'Marta Modelo Rocha');
});

const register = loadPure('src/lib/agenda.js', ['sessionRegisterState', 'registerMarks']);
const at = (starts_at, ...statuses) => register.sessionRegisterState({starts_at}, statuses.map(status => ({status})), Date.parse('2026-12-30T12:00:00Z'));

test('semana: só treinos já começados e com alguém por registar pedem registo', () => {
  assert.equal(at('2026-12-30T08:00:00Z', 'booked'), 'missing');
  assert.equal(at('2026-12-30T08:00:00Z', 'present', 'booked'), 'missing');
  assert.equal(at('2026-12-30T18:00:00Z', 'booked'), 'upcoming');
  assert.equal(at('2026-12-30T08:00:00Z', 'present', 'absent'), 'done');
  assert.equal(at('2026-12-30T08:00:00Z', 'cancelled', 'booked'), 'missing');
  assert.equal(at('2026-12-30T08:00:00Z', 'cancelled', 'present'), 'done');
  assert.equal(at('2026-12-30T08:00:00Z', 'cancelled'), 'cancelled');
});

test('semana: um símbolo por aluno no duo, contagem a partir de 3', () => {
  const marks = (...statuses) => JSON.parse(JSON.stringify(register.registerMarks(statuses.map(status => ({status})))));
  assert.deepEqual(marks('present', 'absent'), [{status: 'present', count: 1}, {status: 'absent', count: 1}]);
  assert.deepEqual(marks('present', 'cancelled'), [{status: 'present', count: 1}]);
  assert.deepEqual(marks('present', 'present', 'absent'), [{status: 'present', count: 2}, {status: 'absent', count: 1}]);
});
