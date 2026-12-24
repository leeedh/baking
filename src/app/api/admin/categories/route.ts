import { assertSameOrigin } from '@/lib/api/origin';
import { problem, problemWithCause } from '@/lib/api/problem';
import { requireAdmin } from '@/lib/auth/require-admin';
import { CATALOG_TAG } from '@/lib/cache-tags';
import { CategoryNameKo } from '@/lib/category-name';
import { createAdminClient } from '@/lib/supabase/admin';
import { revalidateTag } from 'next/cache';
import { NextResponse } from 'next/server';
import { z } from 'zod';

// 강좌 카테고리 추가(POST)와 순서 변경(PUT).
const CreateSchema = z.object({
  nameKo: CategoryNameKo,
  nameEn: z.string().trim().max(80).optional().default(''),
});
const OrderSchema = z.object({
  ids: z
    .array(z.guid())
    .min(1)
    .max(200)
    .refine((ids) => new Set(ids).size === ids.length, { message: '중복된 ID가 있습니다.' }),
});

const invalid = () =>
  problem(400, 'invalid-request', 'Invalid request body', '요청 형식이 올바르지 않습니다.');

export async function POST(request: Request) {
  const crossOrigin = assertSameOrigin(request);
  if (crossOrigin) return crossOrigin;
  const denied = await requireAdmin();
  if (denied) return denied;

  const parsed = CreateSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return invalid();

  const admin = createAdminClient();
  const { data: last } = await admin
    .from('course_categories')
    .select('sort_order')
    .order('sort_order', { ascending: false })
    .limit(1)
    .maybeSingle();
  const { error } = await admin.from('course_categories').insert({
    name_ko: parsed.data.nameKo,
    name_en: parsed.data.nameEn,
    sort_order: (last?.sort_order ?? -1) + 1,
  });
  if (error?.code === '23505') {
    return problem(409, 'category-duplicate', 'Duplicate category', '이미 있는 카테고리입니다.');
  }
  if (error) {
    return problemWithCause(
      500,
      'category-save-failed',
      'Category creation failed',
      '카테고리를 추가하지 못했습니다.',
      error,
    );
  }

  revalidateTag(CATALOG_TAG);
  return NextResponse.json({ ok: true }, { status: 201 });
}

export async function PUT(request: Request) {
  const crossOrigin = assertSameOrigin(request);
  if (crossOrigin) return crossOrigin;
  const denied = await requireAdmin();
  if (denied) return denied;

  const parsed = OrderSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return invalid();
  const { ids } = parsed.data;

  // DB 함수가 한 문장으로 sort_order만 고친다(부분 반영·이름 되돌림 없음). 그 사이 지워진
  // 행은 건너뛰고, 그 사이 추가된 행은 끝 번호를 그대로 갖는다.
  const admin = createAdminClient();
  const { error } = await admin.rpc('reorder_course_categories', { p_ids: ids });
  if (error) {
    return problemWithCause(
      500,
      'category-save-failed',
      'Category reorder failed',
      '카테고리 순서를 저장하지 못했습니다.',
      error,
    );
  }

  revalidateTag(CATALOG_TAG);
  return NextResponse.json({ ok: true });
}
