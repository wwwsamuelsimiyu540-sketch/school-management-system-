-- Also guard INSERTs of published exam controls, not only status updates.
-- This closes the direct-insert path around the publication approval check.

create or replace function public.require_approved_exam_marks_before_publish()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'published'
     and (tg_op = 'INSERT' or old.status is distinct from 'published') then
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
        select st.grade, st.stream, su.name as learning_area,
               max(m.updated_at) as latest_mark_update
        from public.exam_marks m
        join public.students st on st.id = m.student_id and st.school_id = m.school_id
        join public.subjects su on su.id = m.subject_id and su.school_id = m.school_id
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
before insert or update of status on public.school_exam_controls
for each row execute function public.require_approved_exam_marks_before_publish();
