import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {loadPure} from './helpers/load-pure.mjs';

const {challengeDays, challengeProgress, challengeStatusLabel} = loadPure('src/lib/challenges.js', ['challengeDays', 'challengeProgress', 'challengeStatusLabel']);

test('duração do desafio conta o primeiro e o último dia', () => {
  assert.equal(challengeDays({start_date: '2026-08-07', end_date: '2026-08-31'}), 25);
  assert.equal(challengeDays({start_date: '2026-12-01', end_date: '2026-12-01'}), 1);
  assert.equal(challengeDays({}), 0);
});

test('progresso fica entre 0 e 100 %', () => {
  assert.equal(challengeProgress(1500, 3000), 50);
  assert.equal(challengeProgress(4000, 3000), 100);
  assert.equal(challengeProgress(-10, 3000), 0);
  assert.equal(challengeProgress(10, 0), 0);
});

test('estados dos desafios em português', () => {
  assert.equal(challengeStatusLabel('active'), 'Ativo');
  assert.equal(challengeStatusLabel('completed'), 'Concluído');
});

test('a inscrição autónoma só aceita o próprio aluno e desafios ativos', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261202110000_challenge_self_enrollment.sql', import.meta.url), 'utf8');
  assert.match(sql, /current_student_id\(\)/);
  assert.match(sql, /target_status <> 'active'/);
  assert.match(sql, /target_end < current_date/);
  assert.match(sql, /revoke all on function public\.join_challenge\(uuid\) from public, anon/);
});

const extra = loadPure('src/lib/challenges.js', ['challengeTab', 'challengeTimeline']);

test('separadores: ativos, concluídos (inclui arquivados) e rascunhos', () => {
  assert.equal(extra.challengeTab('active'), 'active');
  assert.equal(extra.challengeTab('draft'), 'draft');
  assert.equal(extra.challengeTab('completed'), 'done');
  assert.equal(extra.challengeTab('archived'), 'done');
});

test('linha temporal do desafio', () => {
  const c = {start_date: '2026-12-01', end_date: '2026-12-30'};
  assert.equal(extra.challengeTimeline(c, '2026-11-29').label, 'Começa daqui a 2 dias');
  const running = extra.challengeTimeline(c, '2026-12-12');
  assert.equal(running.phase, 'running'); assert.equal(running.day, 12); assert.equal(running.label, 'Faltam 18 dias');
  assert.equal(extra.challengeTimeline(c, '2026-12-30').label, 'Último dia');
  assert.equal(extra.challengeTimeline({start_date: '2026-08-07', end_date: '2026-08-31'}, '2026-12-02').label, 'Terminou há 3 meses');
});
