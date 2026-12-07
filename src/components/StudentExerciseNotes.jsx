import React, { useEffect, useState } from 'react';
import { MessageSquareText } from 'lucide-react';
import { supabase } from '../lib/supabase';

// Observações que o aluno deixou nos exercícios durante os treinos (visível para o professor).
export default function StudentExerciseNotes({ studentId }) {
  const [rows, setRows] = useState(null);
  useEffect(() => {
    let live = true;
    supabase.from('workout_exercise_notes').select('id,exercise_name,note,completed_on').eq('student_id', studentId)
      .order('completed_on', { ascending: false }).order('created_at', { ascending: false }).limit(12)
      .then(({ data }) => { if (live) setRows(data || []); });
    return () => { live = false; };
  }, [studentId]);
  if (!rows || !rows.length) return null;
  const date = value => value ? value.slice(8, 10) + '/' + value.slice(5, 7) : '';
  return <section className="card pad ufStudentNotesCard">
    <h2><MessageSquareText size={18}/>Observações do aluno nos treinos</h2>
    {rows.map(row => <article key={row.id}><div><b>{row.exercise_name}</b><small>{date(row.completed_on)}</small></div><p>{row.note}</p></article>)}
  </section>;
}
