/**
 * UUID v4 문자열. `crypto.randomUUID()`는 보안 컨텍스트(HTTPS·localhost)에서만 존재해서,
 * 휴대폰으로 LAN의 HTTP 주소를 열면 호출 즉시 던진다(렌더 중이면 화면 전체가 죽는다).
 * 그럴 때는 어디서나 있는 `getRandomValues()`로 같은 형식을 만든다 — 서버의 `z.guid()`를 통과한다.
 */
type RandomSource = {
  getRandomValues(array: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer>;
  randomUUID?: () => string;
};

export function randomId(source: RandomSource = globalThis.crypto): string {
  if (typeof source.randomUUID === 'function') return source.randomUUID();
  const b = source.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40; // version 4
  b[8] = (b[8] & 0x3f) | 0x80; // RFC 4122 variant
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
