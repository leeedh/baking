import { isIndexingAllowed } from '@/lib/indexing.mjs';
import { siteUrl } from '@/lib/seo';
import type { MetadataRoute } from 'next';

// 차단은 robots.txt의 Disallow가 아니라 X-Robots-Tag 헤더(next.config.mjs)로 한다.
// Disallow로 막으면 크롤러가 noindex를 읽지 못해 URL이 검색에 남을 수 있다.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: '*', allow: '/' },
    ...(isIndexingAllowed(process.env.NEXT_PUBLIC_ALLOW_INDEXING)
      ? { sitemap: `${siteUrl(process.env.NEXT_PUBLIC_SITE_URL)}/sitemap.xml` }
      : {}),
  };
}
