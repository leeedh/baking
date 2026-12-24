import { assertSameOrigin } from '@/lib/api/origin';
import { problem } from '@/lib/api/problem';
import { requireAdmin } from '@/lib/auth/require-admin';
import { runStorageCleanup } from '@/lib/storage/cleanup-runner';
import { NextResponse } from 'next/server';

/**
 * POST /api/admin/storage-cleanup — 삭제된 클래스의 남은 Storage 파일 정리를 이어 간다.
 * 클래스 삭제 요청이 시간 예산 안에 다 못 지운 접두어(`storage_cleanup_jobs`)를 재시도한다.
 * 운영자 대시보드가 열릴 때 조용히 부른다. 멱등 — 남은 작업이 없으면 바로 끝난다.
 * 대기열을 읽지 못하면 빈 대기열(0/0)로 답하지 않고 500을 돌려준다.
 * 응답은 이번 회차에 끝낸 수만 싣는다 — 한 번에 최대 20건·재시도 시각이 된 작업만 보므로
 * 남은 대기열 크기는 알 수 없고, 0을 '다 끝남'으로 오해하게 하지 않으려 내보내지 않는다.
 */
export async function POST(request: Request) {
  const crossOrigin = assertSameOrigin(request);
  if (crossOrigin) return crossOrigin;

  const denied = await requireAdmin();
  if (denied) return denied;

  const result = await runStorageCleanup(8_000);
  if (result.error) {
    return problem(
      500,
      'storage-cleanup-failed',
      'Storage cleanup queue unavailable',
      '정리 작업 목록을 읽지 못했습니다.',
    );
  }
  return NextResponse.json({ finished: result.finished });
}
