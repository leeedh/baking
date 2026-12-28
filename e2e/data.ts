import { createClient } from '@supabase/supabase-js';
import { E2E_EMAIL, E2E_PASSWORD, loadEnvLocal, requireEnv } from './env';

/** 시드 강좌로 고정한다 — 운영자가 만든 강좌는 언제든 비공개·삭제될 수 있다. */
export const COURSE_SLUG = 'class-macarons';

function client(keyName: string) {
  loadEnvLocal();
  return createClient(requireEnv('NEXT_PUBLIC_SUPABASE_URL'), requireEnv(keyName), {
    auth: { persistSession: false },
  });
}

/** E2E 계정의 세션으로 PostgREST를 직접 부르는 클라이언트(RLS·컬럼 권한 검사용). */
export async function studentClient() {
  const supabase = client('NEXT_PUBLIC_SUPABASE_ANON_KEY');
  const { data, error } = await supabase.auth.signInWithPassword({
    email: E2E_EMAIL,
    password: E2E_PASSWORD,
  });
  if (error) throw error;
  return { supabase, userId: data.user.id };
}

/** 비미리보기 차시는 anon에게 보이지 않아 service_role로 **읽기만** 한다. */
export async function courseLessons(): Promise<{
  preview: { id: string; duration_sec: number };
  locked: { id: string };
}> {
  const admin = client('SUPABASE_SERVICE_ROLE_KEY');
  const { data, error } = await admin
    .from('lessons')
    .select('id, is_preview, duration_sec, courses!inner(slug)')
    .eq('courses.slug', COURSE_SLUG);
  if (error) throw error;
  const preview = data.find((l) => l.is_preview && l.duration_sec);
  const locked = data.find((l) => !l.is_preview);
  if (!preview || !locked) {
    throw new Error(`E2E: ${COURSE_SLUG}에 미리보기·비미리보기 차시가 모두 필요합니다.`);
  }
  return { preview: { id: preview.id, duration_sec: preview.duration_sec }, locked };
}

/** **E2E 계정의** 진도만 지운다 — 이전 실행의 완강 기록이 남으면 위조 검사가 무의미해진다. */
export async function resetStudentProgress(userId: string): Promise<void> {
  const admin = client('SUPABASE_SERVICE_ROLE_KEY');
  const { error } = await admin.from('progress').delete().eq('user_id', userId);
  if (error) throw error;
}
