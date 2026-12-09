import assert from 'node:assert/strict';
import test from 'node:test';
import {loadPure} from './helpers/load-pure.mjs';

const {isWriteRpc} = loadPure('src/lib/viewAs.js', ['isWriteRpc']);

test('no modo ver como aluno, funções que gravam ficam bloqueadas e as de leitura passam', () => {
  for (const name of ['pt_save_session', 'pt_mark_attendance', 'join_challenge', 'set_student_module_permissions', 'payment_generate_month', 'studio_pilates_sync_payouts', 'start_workout_run', 'save_workout_run_state', 'cancel_workout_run', 'pt_copy_week', 'payment_suspend_billing', 'payment_resume_billing', 'promote_nutrition_document', 'uma_funcao_nova'])
    assert.equal(isWriteRpc(name), true, name);
  for (const name of ['pt_snapshot', 'challenge_leaderboard', 'student_module_access', 'payment_access', 'get_student_module_permissions', 'invoice_enabled_students'])
    assert.equal(isWriteRpc(name), false, name);
});
