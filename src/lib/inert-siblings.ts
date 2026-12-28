/** 모달이 열릴 때 배경만 비활성화하려고 쓰는 최소 형상(DOM Element가 만족한다). */
interface InertNode {
  inert: boolean;
  hasAttribute(name: string): boolean;
}

/**
 * `self`를 뺀 형제를 inert로 만들고 되돌리는 함수를 준다. 이전 값을 복원하므로 중첩 모달에 안전하다.
 * `data-inert-exempt`가 붙은 노드(토스트 라이브 리전)는 건드리지 않는다 — inert면 안내가 읽히지 않는다.
 */
export function inertSiblings(nodes: InertNode[], self: InertNode): () => void {
  const changed = nodes
    .filter((node) => node !== self && !node.hasAttribute('data-inert-exempt'))
    .map((node) => ({ node, previous: node.inert }));
  for (const { node } of changed) node.inert = true;
  return () => {
    for (const { node, previous } of changed) node.inert = previous;
  };
}
