import { isIndexingAllowed } from '@/lib/indexing.mjs';
import { siteUrl, sitemapEntries } from '@/lib/seo';
import { afterEach, describe, expect, it, vi } from 'vitest';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('검색 노출 스위치', () => {
  it('값이 없거나 true가 아니면 차단한다', () => {
    expect(isIndexingAllowed(undefined)).toBe(false);
    expect(isIndexingAllowed('')).toBe(false);
    expect(isIndexingAllowed('false')).toBe(false);
    expect(isIndexingAllowed('TRUE')).toBe(false);
  });

  it("정확히 'true'일 때만 허용한다", () => {
    expect(isIndexingAllowed('true')).toBe(true);
  });

  async function headersWith(value: string) {
    vi.stubEnv('NEXT_PUBLIC_ALLOW_INDEXING', value);
    const config = (await import('../../next.config.mjs')).default;
    return (await config.headers?.()) ?? [];
  }

  it('차단 상태에서는 모든 경로에 X-Robots-Tag: noindex를 붙인다', async () => {
    expect(await headersWith('')).toEqual([
      { source: '/:path*', headers: [{ key: 'X-Robots-Tag', value: 'noindex' }] },
    ]);
  });

  it('허용 상태에서는 헤더를 붙이지 않는다', async () => {
    expect(await headersWith('true')).toEqual([]);
  });
});

describe('siteUrl', () => {
  it('설정이 없으면 운영 도메인을 쓴다', () => {
    expect(siteUrl(undefined)).toBe('https://sowoo.vercel.app');
    expect(siteUrl('')).toBe('https://sowoo.vercel.app');
  });

  it('끝의 슬래시를 떼어 경로가 겹치지 않게 한다', () => {
    expect(siteUrl('https://example.com/')).toBe('https://example.com');
  });
});

describe('sitemapEntries', () => {
  const urls = sitemapEntries('https://example.com', ['class-macarons']).map((e) => e.url);

  it('공개 화면과 강좌 상세를 ko·en으로 낸다', () => {
    expect(urls).toEqual(
      ['ko', 'en'].flatMap((locale) =>
        ['', '/about', '/classes', '/books', '/classes/class-macarons'].map(
          (path) => `https://example.com/${locale}${path}`,
        ),
      ),
    );
  });
});
