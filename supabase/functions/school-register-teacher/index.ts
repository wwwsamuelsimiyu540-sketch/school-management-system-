import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
function response(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return response({ error: "Method not allowed" }, 405);
  const url = Deno.env.get("SUPABASE_URL");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  if (!url || !serviceKey || !anonKey) return response({ error: "Server configuration is incomplete." }, 500);
  const authorization = req.headers.get("Authorization");
  if (!authorization) return response({ error: "Sign in as a school administrator first." }, 401);
  const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const caller = createClient(url, anonKey, { global: { headers: { Authorization: authorization } }, auth: { autoRefreshToken: false, persistSession: false } });
  const { data: authData, error: authError } = await caller.auth.getUser();
  if (authError || !authData.user) return response({ error: "Your session is invalid. Sign in again." }, 401);
  const { data: actor, error: actorError } = await admin.from("profiles").select("role,school_id").eq("id", authData.user.id).single();
  if (actorError || !actor || actor.role !== "administrator" || !actor.school_id) {
    return response({ error: "Only a school administrator can register teachers for their own school." }, 403);
  }
  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return response({ error: "Invalid JSON request." }, 400); }
  const fullName = typeof body.full_name === "string" ? body.full_name.trim() : "";
  const suppliedEmail = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const email = suppliedEmail || `teacher-${crypto.randomUUID()}@school-login.invalid`;
  const password = typeof body.password === "string" ? body.password : "";
  const staffNo = typeof body.staff_no === "string" ? body.staff_no.trim() : "";
  const tscNo = typeof body.tsc_no === "string" ? body.tsc_no.trim() : "";
  let phone = typeof body.phone === "string" ? body.phone.trim() : "";
  if (phone) { let n = phone.replace(/[^0-9]/g, ""); if (n.startsWith("0") && n.length === 10) n = "254" + n.slice(1); if (n.length === 9 && /^[17]/.test(n)) n = "254" + n; phone = "+" + n; }
  const gender = typeof body.gender === "string" ? body.gender.trim() : "";
  const grade = typeof body.grade === "string" ? body.grade.trim() : "";
  const stream = typeof body.stream === "string" ? body.stream.trim() : "";
  const subjectIds = Array.isArray(body.subject_ids) ? [...new Set(body.subject_ids.filter((v): v is string => typeof v === "string" && v.length > 0))] : (typeof body.subject_id === "string" && body.subject_id ? [body.subject_id] : []);
  const teachingSubjects = Array.isArray(body.teaching_subjects) ? [...new Set(body.teaching_subjects.filter((v): v is string => typeof v === "string").map((v) => v.trim()).filter(Boolean))] : [];
  const hasAssignment = Boolean(grade || stream || subjectIds.length);
  if (fullName.length < 2 || fullName.length > 120 || (!suppliedEmail && !phone && !tscNo) || (suppliedEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(suppliedEmail)) || (phone && !/^\+[1-9][0-9]{8,14}$/.test(phone)) || tscNo.length > 40 || password.length < 10 || password.length > 128 || !staffNo || staffNo.length > 40 || teachingSubjects.length < 2 || teachingSubjects.length > 30 || (hasAssignment && (!grade || !stream || subjectIds.length < 1 || subjectIds.length > 30))) {
    return response({ error: "Enter a name, staff number, password (10–128 characters), at least one valid phone, email or TSC number, and two teaching subjects." }, 400);
  }
  if (gender && !["Female", "Male", "Prefer not to say"].includes(gender)) return response({ error: "Choose a valid gender option." }, 400);
  const { data: school, error: schoolError } = await admin.from("schools").select("id,status,school_level").eq("id", actor.school_id).maybeSingle();
  if (schoolError || !school || school.status !== "approved") return response({ error: "Your school must be approved before teacher accounts can be registered." }, 403);
  const { data: configuredSubjects, error: configuredSubjectsError } = await admin.from("subjects").select("name").eq("school_id", actor.school_id);
  if (configuredSubjectsError) return response({ error: "Could not verify the school's subject list." }, 500);
  const availableSubjectNames = new Set((configuredSubjects || []).map((x) => String(x.name || "").trim().toLowerCase()).filter(Boolean));
  if (teachingSubjects.some((name) => !availableSubjectNames.has(name.toLowerCase()))) return response({ error: "Choose teaching subjects from the subjects configured by this school." }, 400);
  let expectedLevel: string | null = null;
  if (hasAssignment) {
    expectedLevel = grade === "PP1" || grade === "PP2" ? "Pre-Primary" : /^Grade [1-6]$/.test(grade) ? "Primary" : /^Grade [7-9]$/.test(grade) ? "Junior School" : /^Grade (10|11|12)$/.test(grade) ? "Senior School" : null;
    if (!expectedLevel || !Array.isArray(school.school_level) || !school.school_level.includes(expectedLevel)) return response({ error: "The selected grade is outside the education levels registered for this school." }, 400);
    const { data: classRow, error: classError } = await admin.from("school_classes").select("id").eq("school_id", actor.school_id).eq("grade", grade).eq("stream", stream).maybeSingle();
    if (classError || !classRow) return response({ error: "That stream is not registered for the selected grade. Create the class and stream first." }, 400);
    const { data: subjects, error: subjectsError } = await admin.from("subjects").select("id,grade,education_level,pathway,track").eq("school_id", actor.school_id).in("id", subjectIds);
    if (subjectsError || !subjects || subjects.length !== subjectIds.length || subjects.some((subject) => subject.grade !== grade || subject.education_level !== expectedLevel || (expectedLevel === "Senior School" && (!subject.pathway || !subject.track)))) return response({ error: "Choose only subjects registered for this grade and education level in your school. Senior School subjects must include a pathway and track." }, 400);
  }
  for (const [column, value] of [["phone", phone], ["tsc_no", tscNo]] as const) {
    if (!value) continue;
    const variants = [value, value.toUpperCase(), value.toLowerCase()];
    if (column === "phone" && value.startsWith("+254")) variants.push("0" + value.slice(4), value.slice(1));
    const { data: matches, error: lookupError } = await admin.from("profiles").select("id").eq("role", "teacher").in(column, [...new Set(variants)]).limit(1);
    if (lookupError) return response({ error: "Could not verify teacher login identifier." }, 500);
    if (matches?.length) return response({ error: "That phone or TSC number is already registered to a teacher." }, 409);
  }
  const { data: existingStaff } = await admin.from("profiles").select("id").eq("school_id", actor.school_id).eq("staff_no", staffNo).maybeSingle();
  if (existingStaff) return response({ error: "That staff number is already registered in this school." }, 409);
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email, password, email_confirm: true, user_metadata: { full_name: fullName }
  });
  if (createError || !created.user) return response({ error: createError?.message || "Could not create the teacher login." }, 400);
  const { error: profileError } = await admin.from("profiles").upsert({
    id: created.user.id, school_id: actor.school_id, full_name: fullName, role: "teacher",
    phone: phone || null, staff_no: staffNo, tsc_no: tscNo || null, gender: gender || null,
    teaching_subjects: teachingSubjects
  }, { onConflict: "id" });
  if (profileError) {
    await admin.auth.admin.deleteUser(created.user.id);
    return response({ error: "Could not save the teacher profile; login creation was rolled back. " + profileError.message }, 500);
  }
  if (hasAssignment) {
    const assignmentRows = subjectIds.map((subject_id) => ({ school_id: actor.school_id, teacher_id: created.user.id, grade, stream, subject_id }));
    const { error: assignmentError } = await admin.from("teacher_assignments").insert(assignmentRows);
    if (assignmentError) {
      await admin.from("profiles").delete().eq("id", created.user.id);
      await admin.auth.admin.deleteUser(created.user.id);
      return response({ error: "Could not save the initial class, stream and subject assignment; teacher creation was rolled back. " + assignmentError.message }, 500);
    }
  }
  await admin.from("platform_activity_log").insert({
    actor_id: authData.user.id, school_id: actor.school_id, action: "teacher_registered",
    details: { teacher_id: created.user.id, staff_no: staffNo, teaching_subjects: teachingSubjects, grade, stream, subject_ids: subjectIds }
  });
  return response({ success: true, teacher_id: created.user.id, teaching_subjects: teachingSubjects, message: "Teacher account registered and teaching subjects saved." }, 201);
});