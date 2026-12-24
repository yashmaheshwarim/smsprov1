import type { SupabaseClient } from "@supabase/supabase-js";
import { academicYearStart } from "./academic-year";

/** Check whether an enrollment number already belongs to any student. */
export async function isEnrollmentNoTaken(
  supabase: SupabaseClient,
  enrollmentNo: string
): Promise<boolean> {
  const { data, error } = await supabase
    .from("students")
    .select("id")
    .eq("enrollment_no", enrollmentNo)
    .limit(1);
  if (error) throw error;
  return (data?.length || 0) > 0;
}

/**
 * Generate an enrollment number for an academic year that is not used by any
 * student. Format: MT-<start year><6 random digits>, e.g. MT-2026482913.
 */
export async function generateUniqueEnrollmentNo(
  supabase: SupabaseClient,
  academicYear?: string | null
): Promise<string> {
  const year = academicYearStart(academicYear);
  for (let attempt = 0; attempt < 20; attempt++) {
    const suffix = Math.floor(100000 + Math.random() * 900000);
    const candidate = `MT-${year}${suffix}`;
    if (!(await isEnrollmentNoTaken(supabase, candidate))) return candidate;
  }
  // Final fallback that is almost certainly unique.
  return `MT-${year}${Date.now().toString().slice(-6)}`;
}
