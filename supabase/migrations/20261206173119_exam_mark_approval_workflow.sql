-- Require school-level approval of every submitted exam mark group before publication.
-- Additive migration: preserves existing marks, exams, and moderation records.

create unique index if not exists school_assessment_moderation_exam_marks_scope_uidx
on public.school_assessment_moderation
  (school_id, assessment_type, assessment_id, grade, stream, learning_area)
where assessment_type = 'exam_marks' and assessment_id is not null
  and grade is not null and stream is not null and learning_area is not null;

create index if not exists exam_marks_exam_status_scope_idx
on public.exam_marks (school_id, exam_id, status, student_id, subject_id);

create or replace function public.touch_exam_marks_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists a_touch_exam_marks_updated_at on public.exam_marks;
create trigger a_touch_exam_marks_updated_at
before update on public.exam_marks
for each row execute function public.touch_exam_marks_updated_at();

create or replace function public.require_approved_exam_marks_before_publish()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'published' and old.status is distinct from 'published' then
    if not exists (
      select 1
      from public.exam_marks m
      where m.school_id = new.school_id
        and m.exam_id = new.exam_id
        and m.status = 'submitted'
    ) then
      raise exception 'This examination has no submitted marks to publish.';
    end if;

    if exists (
      with submitted_groups as (
        select
          st.grade,
          st.stream,
          su.name as learning_area,
          max(m.updated_at) as latest_mark_update
        from public.exam_marks m
        join public.students st
          on st.id = m.student_id and st.school_id = m.school_id
        join public.subjects su
          on su.id = m.subject_id and su.school_id = m.school_id
        where m.school_id = new.school_id
          and m.exam_id = new.exam_id
          and m.status = 'submitted'
        group by st.grade, st.stream, su.name
      )
      select 1
      from submitted_groups g
      where not exists (
        select 1
        from public.school_assessment_moderation mod
        where mod.school_id = new.school_id
          and mod.assessment_type = 'exam_marks'
          and mod.assessment_id = new.exam_id
          and mod.grade = g.grade
          and mod.stream = g.stream
          and mod.learning_area = g.learning_area
          and mod.moderation_status = 'approved'
          and mod.reviewed_at is not null
          and mod.reviewed_at >= g.latest_mark_update
      )
    ) then
      raise exception 'Approval is required for every submitted class, stream and subject before publishing this examination.';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists require_approved_exam_marks_before_publish on public.school_exam_controls;
create trigger require_approved_exam_marks_before_publish
before update of status on public.school_exam_controls
for each row execute function public.require_approved_exam_marks_before_publish();

comment on index public.school_assessment_moderation_exam_marks_scope_uidx is
  'Ensures one moderation decision per school, exam, grade, stream and subject.';
comment on function public.require_approved_exam_marks_before_publish() is
  'Prevents publication until every submitted exam mark group has current administrator approval.';
