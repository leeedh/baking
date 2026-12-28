import { routing } from '@/i18n/routing';

const DEFAULT_SITE_URL = 'https://sowoo.vercel.app';

/** sitemap에 싣는 공개 화면. 인증 화면·랜딩 후보(noindex)·리다이렉트는 뺀다. */
const PUBLIC_PATHS = ['', '/about', '/classes', '/books'];

export function siteUrl(value: string | undefined): string {
  return (value || DEFAULT_SITE_URL).replace(/\/+$/, '');
}

export function sitemapEntries(base: string, courseSlugs: string[]): { url: string }[] {
  const paths = [...PUBLIC_PATHS, ...courseSlugs.map((slug) => `/classes/${slug}`)];
  return routing.locales.flatMap((locale) =>
    paths.map((path) => ({ url: `${base}/${locale}${path}` })),
  );
}
