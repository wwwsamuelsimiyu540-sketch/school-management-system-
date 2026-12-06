create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create or replace function private.audit_exam_mark_changes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_school_id uuid;
  v_student_id uuid;
  v_exam_id uuid;
  v_subject_id uuid;
  v_grade text;
  v_stream text;
  v_action text;
  v_summary text;
  v_details jsonb;
  v_role text;
  v_actor_school uuid;
begin
  if tg_op = 'DELETE' then
    v_school_id := old.school_id;
    v_student_id := old.student_id;
    v_exam_id := old.exam_id;
    v_subject_id := old.subject_id;
    v_action := 'mark_deleted';
    v_summary := 'Deleted examination mark';
    v_details := jsonb_build_object('student_id', old.student_id, 'exam_id', old.exam_id, 'subject_id', old.subject_id, 'old_marks', old.marks, 'old_status', old.status, 'old_teacher_remark', old.teacher_remark);
  elsif tg_op = 'INSERT' then
    v_school_id := new.school_id;
    v_student_id := new.student_id;
    v_exam_id := new.exam_id;
    v_subject_id := new.subject_id;
    v_action := case when new.status = 'submitted' then 'mark_submitted' else 'mark_saved' end;
    v_summary := case when new.status = 'submitted' then 'Submitted examination mark' else 'Saved examination mark draft' end;
    v_details := jsonb_build_object('student_id', new.student_id, 'exam_id', new.exam_id, 'subject_id', new.subject_id, 'new_marks', new.marks, 'new_status', new.status, 'new_teacher_remark', new.teacher_remark);
  else
    v_school_id := new.school_id;
    v_student_id := new.student_id;
    v_exam_id := new.exam_id;
    v_subject_id := new.subject_id;
    v_action := case
      when old.status is distinct from new.status and new.status = 'submitted' then 'mark_submitted'
      when old.status is distinct from new.status and new.status = 'draft' then 'mark_returned_to_draft'
      else 'mark_updated'
    end;
    v_summary := case
      when v_action = 'mark_submitted' then 'Submitted examination mark'
      when v_action = 'mark_returned_to_draft' then 'Returned examination mark to draft'
      else 'Updated examination mark'
    end;
    v_details := jsonb_build_object('student_id', new.student_id, 'exam_id', new.exam_id, 'subject_id', new.subject_id, 'old_marks', old.marks, 'new_marks', new.marks, 'old_status', old.status, 'new_status', new.status, 'old_teacher_remark', old.teacher_remark, 'new_teacher_remark', new.teacher_remark);
  end if;

  if v_actor is null then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;

  select p.role, p.school_id into v_role, v_actor_school
  from public.profiles p where p.id = v_actor;

  if v_role not in ('teacher', 'administrator') or v_actor_school is distinct from v_school_id then
    if tg_op = 'DELETE' then return old; else return new; end if;
  end if;

  insert into public.school_admin_audit_log
    (school_id, actor_id, action, entity_type, entity_id, summary, details)
  values
    (v_school_id, v_actor, v_action, 'exam_marks',
     case when tg_op = 'DELETE' then old.id else new.id end,
     v_summary, v_details);

  if tg_op = 'DELETE' then
    select st.grade, coalesce(st.stream, '') into v_grade, v_stream
    from public.students st
    where st.id = v_student_id and st.school_id = v_school_id;

    if found then
      update public.school_assessment_moderation
      set moderation_status = 'pending',
          moderator_id = null,
          reviewed_at = null,
          notes = 'A mark was deleted after moderation; administrator review is required.'
      where school_id = v_school_id
        and assessment_type = 'exam_marks'
        and assessment_id = v_exam_id
        and grade = v_grade
        and coalesce(stream, '') = v_stream
        and learning_area = v_subject_id::text;
    end if;
    return old;
  end if;

  return new;
end;
$$;

revoke all on function private.audit_exam_mark_changes() from public, anon, authenticated;

drop trigger if exists audit_exam_mark_changes on public.exam_marks;
create trigger audit_exam_mark_changes
after insert or update or delete on public.exam_marks
for each row execute function private.audit_exam_mark_changes();

comment on function private.audit_exam_mark_changes() is
  'Writes school-scoped audit history for mark saves, submissions, corrections and deletions; invalidates prior moderation after deletion.';
