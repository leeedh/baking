---
name: project-tracking
description: Jira(DC 프로젝트) 이슈 조회·상태 전이·코멘트와 Notion 진행 현황 페이지 갱신 절차. Jira 이슈를 완료/검토중으로 옮기거나 Notion 진행 현황을 고칠 때 사용.
---

# Jira
이슈 추적은 **`claude.ai Atlassian Rovo` 커넥터**(cloudId `7cb9460c-4bd1-42dc-9f05-491aa11178dd`), 프로젝트 **`DC`(dessert Class)**. 다른 `mcp-atlassian` 커넥터는 접근 가능한 프로젝트가 없으니 쓰지 말 것. Jira의 EPIC/작업(DC-*)은 `Docs/plan.md`의 EPIC과 대응된다.

**주의**: `searchJiraIssuesUsingJql`를 프로젝트 전체에 돌리면 토큰 한도를 초과한다. **`fields`를 명시해도 초과한다**(실측) — 결과가 파일로 저장되므로 그 **JSON을 Python으로 파싱하는 것이 유일하게 확실한 방법**이다. 상태 전이 ID(DC 워크플로): **할일=11 · 진행중=21 · 검토중=31 · 완료=41**.

**완료 전이 전에 `getJiraIssue`로 `description`의 완료 기준을 읽을 것.** 요약(summary)만 보고 판단하면 오판한다 — DC-70·DC-54를 "완료"로 잘못 보고했다가 정정한 전례가 있다(하네스만 있고 요구된 테스트 커버리지가 없었고, 모달만 됐고 표 접근성은 미비했다).

**완료 기준에 키보드·스크린리더·시각 확인이나 실결제가 걸려 있으면 완료(41)가 아니라 검토중(31)**으로 올리고, 남은 검증을 체크리스트 코멘트로 남길 것. 범위에서 제외한 항목도 사유와 함께 코멘트에 적는다.

# Notion
진행 현황은 `아틀리에 크렘 — 프로젝트 진행 현황` 페이지와 그 하위 영역 페이지들이며 **비개발자 대상 서술**이라 코드 식별자·전문용어를 쓰지 않는다(코드 변경을 반영할 때 톤을 맞출 것). `notion-update-page`에 **긴 한글 본문을 `content_updates`로 넘기면 JSON 파싱이 깨진다** — 큰 블록은 `insert_content`, 기존 문장 교체는 짧은 `content_updates` 여러 건으로 나눌 것.
