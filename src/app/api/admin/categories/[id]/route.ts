import { assertSameOrigin } from '@/lib/api/origin';
import { problem, problemWithCause } from '@/lib/api/problem';
import { requireAdmin } from '@/lib/auth/require-admin';
import { CATALOG_TAG } from '@/lib/cache-tags';
import { CategoryNameKo } from '@/lib/category-name';
import { createAdminClient } from '@/lib/supabase/admin';
import { revalidateTag } from 'next/cache';
import { NextResponse } from 'next/server';
import { z } from 'zod';

// 강좌 카테고리 이름 수정(PATCH)·삭제(DELETE).
// 한국어 이름을 바꾸면 FK의 on update cascade로 강좌의 값이 함께 바뀐다.
const BodySchema = z.object({
  nameKo: CategoryNameKo,
  nameEn: z.string().trim().max(80),
});

type Context = { params: Promise<{ id: string }> };

const notFound = () =>
  problem(404, 'category-not-found', 'Category not found', '카테고리를 찾을 수 없습니다.');

export async function PATCH(request: Request, { params }: Context) {
  const crossOrigin = assertSameOrigin(request);
  if (crossOrigin) return crossOrigin;
  const denied = await requireAdmin();
  if (denied) return denied;

  const { id } = await params;
  if (!z.guid().safeParse(id).success) return notFound();
  const parsed = BodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return problem(
      400,
      'invalid-request',
      'Invalid request body',
      '요청 형식이 올바르지 않습니다.',
    );
  }

  const admin = createAdminClient();
  const { data, error } = await admin
    .from('course_categories')
    .update({ name_ko: parsed.data.nameKo, name_en: parsed.data.nameEn })
    .eq('id', id)
    .select('id')
    .maybeSingle();
  if (error?.code === '23505') {
    return problem(409, 'category-duplicate', 'Duplicate category', '이미 있는 카테고리입니다.');
  }
  if (error) {
    return problemWithCause(
      500,
      'category-save-failed',
      'Category update failed',
      '카테고리를 저장하지 못했습니다.',
      error,
    );
  }
  if (!data) return notFound();

  revalidateTag(CATALOG_TAG);
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request, { params }: Context) {
  const crossOrigin = assertSameOrigin(request);
  if (crossOrigin) return crossOrigin;
  const denied = await requireAdmin();
  if (denied) return denied;

  const { id } = await params;
  if (!z.guid().safeParse(id).success) return notFound();

  const admin = createAdminClient();
  const { data, error } = await admin
    .from('course_categories')
    .delete()
    .eq('id', id)
    .select('id')
    .maybeSingle();
  // on delete restrict 위반은 PostgreSQL 버전에 따라 23001 또는 23503이다.
  if (error?.code === '23503' || error?.code === '23001') {
    return problem(
      409,
      'category-in-use',
      'Category in use',
      '이 카테고리를 쓰는 클래스가 있어 삭제할 수 없습니다.',
    );
  }
  if (error) {
    return problemWithCause(
      500,
      'category-delete-failed',
      'Category deletion failed',
      '카테고리를 삭제하지 못했습니다.',
      error,
    );
  }
  if (!data) return notFound();

  revalidateTag(CATALOG_TAG);
  return NextResponse.json({ ok: true });
}
