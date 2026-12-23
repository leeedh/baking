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
  return NextResponse.json({ finished: result.finished, pending: result.pending });
}
