import { getCatalog } from '@/lib/catalog';
import { siteUrl, sitemapEntries } from '@/lib/seo';
import type { MetadataRoute } from 'next';

// 빌드 때 만들면 CI의 자리표시 Supabase를 조회해 빌드가 깨진다. 카탈로그 자체는
// unstable_cache(CATALOG_TAG)에 있어 요청마다 DB를 치지 않는다.
export const dynamic = 'force-dynamic';

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const courses = await getCatalog('ko');
  return sitemapEntries(
    siteUrl(process.env.NEXT_PUBLIC_SITE_URL),
    courses.map((course) => course.id),
  );
}
