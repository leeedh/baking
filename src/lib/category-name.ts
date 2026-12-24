import { ALL_CATEGORIES } from '@/lib/course-categories';
import { z } from 'zod';

/** 카테고리 한국어 이름. 필터 해제를 뜻하는 값과 겹치면 그 카테고리를 걸러 볼 수 없다. */
export const CategoryNameKo = z
  .string()
  .trim()
  .min(1)
  .max(80)
  .refine((name) => name !== ALL_CATEGORIES);
