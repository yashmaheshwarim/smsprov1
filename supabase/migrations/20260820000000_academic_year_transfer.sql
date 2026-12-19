-- Academic year support + student transfer between academic years
-- Migration: 20260820000000_academic_year_transfer.sql
--
-- A student record belongs to one academic year. Transferring a student to a
-- new academic year creates a NEW student row for that year (with all details
-- copied) and links it to the old row through previous_student_id. The old
-- academic year row and its fees are never changed.
--
-- batch_fees and student_fees are also tagged with academic_year so fees for
-- the next academic year can be created in advance.

ALTER TABLE public.students
  ADD COLUMN IF NOT EXISTS academic_year TEXT,
  ADD COLUMN IF NOT EXISTS previous_student_id UUID REFERENCES public.students(id) ON DELETE SET NULL;

ALTER TABLE public.batch_fees
  ADD COLUMN IF NOT EXISTS academic_year TEXT;

ALTER TABLE public.student_fees
  ADD COLUMN IF NOT EXISTS academic_year TEXT;

-- Backfill existing rows with the current academic year (June-May cycle)
DO $$
DECLARE
  y INT := EXTRACT(YEAR FROM now())::INT;
  m INT := EXTRACT(MONTH FROM now())::INT;
  start_year INT := CASE WHEN m >= 6 THEN y ELSE y - 1 END;
  cur TEXT := start_year::TEXT || '-' || LPAD(((start_year + 1) % 100)::TEXT, 2, '0');
BEGIN
  UPDATE public.students SET academic_year = cur WHERE academic_year IS NULL;
  UPDATE public.batch_fees SET academic_year = cur WHERE academic_year IS NULL;
  UPDATE public.student_fees sf
    SET academic_year = COALESCE(
      (SELECT s.academic_year FROM public.students s WHERE s.id = sf.student_id),
      cur
    )
    WHERE sf.academic_year IS NULL;
END $$;

CREATE INDEX IF NOT EXISTS idx_students_academic_year ON public.students(institute_id, academic_year);
CREATE INDEX IF NOT EXISTS idx_students_previous_student_id ON public.students(previous_student_id);
CREATE INDEX IF NOT EXISTS idx_batch_fees_academic_year ON public.batch_fees(institute_id, academic_year);
CREATE INDEX IF NOT EXISTS idx_student_fees_academic_year ON public.student_fees(institute_id, academic_year);

COMMENT ON COLUMN public.students.academic_year IS 'Academic year of this student record, e.g. 2026-27';
COMMENT ON COLUMN public.students.previous_student_id IS 'Student record from the previous academic year that this record was transferred from';
COMMENT ON COLUMN public.batch_fees.academic_year IS 'Academic year this fee structure belongs to';
COMMENT ON COLUMN public.student_fees.academic_year IS 'Academic year this student fee belongs to';

-- Refresh the PostgREST schema cache so the new columns are immediately visible
NOTIFY pgrst, 'reload schema';
