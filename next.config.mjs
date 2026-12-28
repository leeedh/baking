import createNextIntlPlugin from 'next-intl/plugin';
import { isIndexingAllowed } from './src/lib/indexing.mjs';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

// 커버 이미지는 Supabase Storage(공개 course-images 버킷)에서 온다. 호스트를 하드코딩하면
// 프로젝트를 옮길 때 next/image가 조용히 막으므로 env에서 뽑는다(빌드 타임에 한 번 평가).
const supabaseHost = process.env.NEXT_PUBLIC_SUPABASE_URL
  ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).hostname
  : null;

/** @type {import('next').NextConfig} */
const nextConfig = {
  // 오픈 전에는 전 경로를 검색에서 뺀다(src/lib/indexing.mjs). 빌드 타임에 평가된다.
  async headers() {
    if (isIndexingAllowed(process.env.NEXT_PUBLIC_ALLOW_INDEXING)) return [];
    return [{ source: '/:path*', headers: [{ key: 'X-Robots-Tag', value: 'noindex' }] }];
  },
  images: {
    remotePatterns: [
      { protocol: 'https', hostname: 'images.unsplash.com' },
      // 시드 데이터의 외부 이미지(위)와 운영자가 올린 커버(아래)가 공존한다.
      ...(supabaseHost
        ? [{ protocol: 'https', hostname: supabaseHost, pathname: '/storage/v1/object/public/**' }]
        : []),
    ],
  },
};

// next-intl v3 플러그인은 Turbopack alias를 구 키 `experimental.turbo`에 넣어 Next 15.3+에서
// 매 기동마다 deprecated 경고가 뜬다. 같은 설정을 정식 키 `turbopack`으로 옮긴다(v4 업그레이드 시 제거).
const config = withNextIntl(nextConfig);
if (config.experimental?.turbo) {
  const { turbo, ...experimental } = config.experimental;
  config.turbopack = {
    ...config.turbopack,
    ...turbo,
    resolveAlias: { ...config.turbopack?.resolveAlias, ...turbo.resolveAlias },
  };
  config.experimental = experimental;
}

export default config;
