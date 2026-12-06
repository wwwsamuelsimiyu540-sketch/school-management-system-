CREATE OR REPLACE FUNCTION public.validate_school_level_record()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_school_id uuid;
  v_grade text;
  v_level text;
  v_levels text[];
  v_student_pathway text;
BEGIN
  v_school_id := NEW.school_id;

  IF TG_TABLE_NAME IN ('exam_marks','attendance_records','fee_payments') THEN
    SELECT st.grade, st.pathway INTO v_grade, v_student_pathway
    FROM public.students st
    WHERE st.id = NEW.student_id AND st.school_id = NEW.school_id;
    IF v_grade IS NULL THEN
      RAISE EXCEPTION 'The selected student must belong to this school.' USING ERRCODE = '23514';
    END IF;
  ELSE
    v_grade := NEW.grade;
    IF TG_TABLE_NAME = 'students' THEN
      v_student_pathway := NEW.pathway;
      NEW.track := NULL;
    ELSIF TG_TABLE_NAME = 'subjects' THEN
      NEW.track := NULL;
    END IF;
  END IF;

  v_level := public.school_level_for_grade(v_grade);
  IF v_level IS NULL THEN
    RAISE EXCEPTION 'Invalid grade/class "%". Use PP1–PP2 or Grade 1–12.', v_grade USING ERRCODE = '23514';
  END IF;

  SELECT school_level INTO v_levels FROM public.schools WHERE id = v_school_id;
  IF v_levels IS NULL OR NOT (v_level = ANY(v_levels)) THEN
    RAISE EXCEPTION 'This school has not registered the education level for %.', v_grade USING ERRCODE = '23514';
  END IF;

  IF TG_TABLE_NAME = 'subjects' THEN
    IF NEW.education_level IS DISTINCT FROM v_level THEN
      RAISE EXCEPTION 'Subject education level must match grade % (%).', v_grade, v_level USING ERRCODE = '23514';
    END IF;
    IF v_level = 'Senior School' AND NEW.pathway IS NOT NULL
       AND NEW.pathway NOT IN ('STEM','Social Sciences','Arts & Sports') THEN
      RAISE EXCEPTION 'Choose STEM, Social Sciences, Arts & Sports, or leave this subject shared across pathways.' USING ERRCODE = '23514';
    END IF;
    IF v_level <> 'Senior School' THEN
      NEW.pathway := NULL;
    END IF;

  ELSIF TG_TABLE_NAME = 'students' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.school_classes c
      WHERE c.school_id = NEW.school_id AND c.grade = NEW.grade AND c.stream = NEW.stream
    ) THEN
      RAISE EXCEPTION 'Register this grade and stream under Classes & Streams before enrolling students.' USING ERRCODE = '23514';
    END IF;
    IF v_level = 'Senior School' THEN
      IF nullif(trim(coalesce(NEW.pathway,'')),'') IS NULL THEN
        RAISE EXCEPTION 'Select a Senior School pathway (STEM, Social Sciences, or Arts & Sports) for this student.' USING ERRCODE = '23514';
      ELSIF NOT EXISTS (
        SELECT 1 FROM public.subjects s
        WHERE s.school_id = NEW.school_id AND s.grade = NEW.grade
          AND s.education_level = 'Senior School' AND s.pathway = NEW.pathway
      ) THEN
        RAISE EXCEPTION 'Choose a Senior School pathway that has pathway-specific subjects configured for this grade.' USING ERRCODE = '23514';
      END IF;
    ELSE
      NEW.pathway := NULL;
    END IF;

  ELSIF TG_TABLE_NAME = 'teacher_assignments' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.school_classes c
      WHERE c.school_id = NEW.school_id AND c.grade = NEW.grade AND c.stream = NEW.stream
    ) THEN
      RAISE EXCEPTION 'Teacher assignments must use a registered class and stream.' USING ERRCODE = '23514';
    END IF;
    IF NEW.subject_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.subjects s
      WHERE s.id = NEW.subject_id AND s.school_id = NEW.school_id
        AND s.grade = NEW.grade AND s.education_level = v_level
        AND (v_level <> 'Senior School' OR s.pathway IS NULL
             OR s.pathway IN ('STEM','Social Sciences','Arts & Sports'))
    ) THEN
      RAISE EXCEPTION 'The assigned subject must belong to this school and grade.' USING ERRCODE = '23514';
    END IF;
    IF NOT EXISTS (
      SELECT 1 FROM public.profiles p
      WHERE p.id = NEW.teacher_id AND p.school_id = NEW.school_id AND p.role = 'teacher'
    ) THEN
      RAISE EXCEPTION 'Select a teacher account belonging to this school.' USING ERRCODE = '23514';
    END IF;

  ELSIF TG_TABLE_NAME = 'school_grading_scales' THEN
    IF NEW.education_level IS DISTINCT FROM v_level THEN
      RAISE EXCEPTION 'Grading scale education level must match its grade.' USING ERRCODE = '23514';
    END IF;
    IF NEW.min_score < 0 OR NEW.max_score > 100 OR NEW.min_score > NEW.max_score THEN
      RAISE EXCEPTION 'Grading ranges must be between 0 and 100, with minimum not greater than maximum.' USING ERRCODE = '23514';
    END IF;

  ELSIF TG_TABLE_NAME = 'school_rubric_criteria' THEN
    IF NEW.education_level IS NOT NULL AND NEW.education_level IS DISTINCT FROM v_level THEN
      RAISE EXCEPTION 'Rubric education level must match its grade.' USING ERRCODE = '23514';
    END IF;
    IF NEW.subject_id IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM public.subjects s
      WHERE s.id = NEW.subject_id AND s.school_id = NEW.school_id AND s.grade = NEW.grade
    ) THEN
      RAISE EXCEPTION 'A rubric subject must belong to the selected grade and school.' USING ERRCODE = '23514';
    END IF;

  ELSIF TG_TABLE_NAME = 'exam_marks' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.exams e
      JOIN public.subjects su ON su.id = NEW.subject_id AND su.school_id = NEW.school_id
      WHERE e.id = NEW.exam_id AND e.school_id = NEW.school_id
        AND su.grade = v_grade
        AND (v_level <> 'Senior School' OR su.pathway IS NULL OR su.pathway = v_student_pathway)
    ) THEN
      RAISE EXCEPTION 'Marks must match the student grade and, for pathway-specific Senior School subjects, the student pathway.' USING ERRCODE = '23514';
    END IF;
    IF NEW.marks < 0 OR NEW.marks > 100 THEN
      RAISE EXCEPTION 'Marks must be between 0 and 100.' USING ERRCODE = '23514';
    END IF;

  ELSIF TG_TABLE_NAME = 'attendance_records' THEN
    NULL;
  ELSIF TG_TABLE_NAME = 'fee_payments' THEN
    IF NEW.amount <= 0 THEN
      RAISE EXCEPTION 'A fee payment must be greater than zero.' USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;

-- Remove the obsolete technical / track classifications from existing records.
UPDATE public.subjects SET track = NULL WHERE track IS NOT NULL;
UPDATE public.students SET track = NULL WHERE track IS NOT NULL;