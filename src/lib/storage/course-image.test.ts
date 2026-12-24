import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { isOwnedPageImageUrl, ownedImageKey, pageImagePrefix } from './course-image';
import { safeStorageName } from './safe-name';

const BASE = 'https://abc.supabase.co/storage/v1/object/public/course-images/';
const COURSE = '11111111-2222-3333-4444-555555555555';
const OWN = `${BASE}pages/${COURSE}/photo.jpg`;

beforeAll(() => {
  vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://abc.supabase.co');
});
afterAll(() => {
  vi.unstubAllEnvs();
});

describe('isOwnedPageImageUrl', () => {
  it('우리 스토리지의 이 클래스 폴더 사진은 통과한다', () => {
    expect(isOwnedPageImageUrl(OWN)).toBe(true);
    expect(isOwnedPageImageUrl(OWN, COURSE)).toBe(true);
    expect(isOwnedPageImageUrl(`${OWN}?v=2`, COURSE)).toBe(true);
  });

  it('다른 도메인은 경로가 같아도 거부한다', () => {
    expect(isOwnedPageImageUrl(OWN.replace('abc.supabase.co', 'evil.example'))).toBe(false);
    expect(
      isOwnedPageImageUrl(OWN.replace('abc.supabase.co', 'abc.supabase.co.evil.example')),
    ).toBe(false);
    // 마커를 쿼리·하위 경로에 숨겨도 경로 시작을 비교하므로 막힌다.
    expect(
      isOwnedPageImageUrl(
        'https://abc.supabase.co/x?/storage/v1/object/public/course-images/pages/a',
      ),
    ).toBe(false);
  });

  it('http·다른 클래스 폴더·경로 이탈·폴더 자체는 거부한다', () => {
    expect(isOwnedPageImageUrl(OWN.replace('https://', 'http://'))).toBe(false);
    expect(isOwnedPageImageUrl(`${BASE}pages/other-course/photo.jpg`, COURSE)).toBe(false);
    expect(isOwnedPageImageUrl(`${BASE}pages/${COURSE}/%2e%2e/x.jpg`, COURSE)).toBe(false);
    expect(isOwnedPageImageUrl(`${BASE}pages/${COURSE}/`, COURSE)).toBe(false);
    expect(isOwnedPageImageUrl(`${BASE}thumbnails/x.jpg`)).toBe(false);
    expect(isOwnedPageImageUrl('not a url')).toBe(false);
  });

  it('대문자 UUID로 들어온 주소도 DB가 돌려준 소문자 폴더와 같은 클래스로 본다', () => {
    const lower = 'abcdef12-3456-4789-abcd-ef1234567890';
    const upper = lower.toUpperCase();
    expect(pageImagePrefix(upper)).toBe(`pages/${lower}/`);
    expect(isOwnedPageImageUrl(`${BASE}pages/${lower}/photo.jpg`, upper)).toBe(true);
  });

  it('스토리지 환경변수가 없으면 모두 거부한다', () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', '');
    expect(isOwnedPageImageUrl(OWN, COURSE)).toBe(false);
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://abc.supabase.co');
  });
});

describe('ownedImageKey', () => {
  it('우리 버킷 URL에서 키를 꺼내고 외부 URL은 null', () => {
    expect(ownedImageKey(OWN)).toBe(`pages/${COURSE}/photo.jpg`);
    expect(ownedImageKey('https://images.unsplash.com/x.jpg')).toBeNull();
    expect(ownedImageKey(null)).toBeNull();
  });
});

describe('isOwnedPageImageUrl — 로컬 Supabase 스택', () => {
  afterAll(() => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'https://abc.supabase.co');
  });

  it('설정된 스토리지가 루프백이면 그 origin의 HTTP만 받는다', () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://127.0.0.1:54321');
    const local = 'http://127.0.0.1:54321/storage/v1/object/public/course-images/pages/a.jpg';
    expect(isOwnedPageImageUrl(local)).toBe(true);
    // 다른 포트·다른 루프백 표기는 origin이 달라 거부한다.
    expect(isOwnedPageImageUrl(local.replace(':54321', ':9999'))).toBe(false);
    expect(isOwnedPageImageUrl(local.replace('127.0.0.1', 'localhost'))).toBe(false);
  });

  it('루프백이 아닌 HTTP 스토리지는 설정돼 있어도 거부한다', () => {
    vi.stubEnv('NEXT_PUBLIC_SUPABASE_URL', 'http://abc.supabase.co');
    expect(
      isOwnedPageImageUrl(
        'http://abc.supabase.co/storage/v1/object/public/course-images/pages/a.jpg',
      ),
    ).toBe(false);
  });
});

describe('업로드 키와 사진 주소 검증의 일치', () => {
  it('업로드 라우트가 만드는 키는 어떤 파일명이든 검증을 통과한다', () => {
    for (const name of [
      'cake..final.jpg',
      '...x...jpg',
      '../../a.png',
      '실습..사진.png',
      'a. .b.webp',
    ]) {
      const key = `${pageImagePrefix(COURSE)}${COURSE}-${safeStorageName(name, 'jpg', 'photo')}`;
      expect(isOwnedPageImageUrl(`${BASE}${key}`, COURSE), name).toBe(true);
    }
  });
});
