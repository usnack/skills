# productivity

업무 조사, 선행 작업, 의사결정 보고, 설계 인터뷰와 세션 회고를 지원하는 플러그인입니다.

| 스킬 | 역할 |
| --- | --- |
| [intern](skills/intern/SKILL.md) | Notion과 Slack 조사, Orca worktree 작업, PR과 간결한 TASK.md 보고 |
| [session-retro](skills/session-retro/SKILL.md) | 현재 세션을 회고하고 스킬, 메모리, 프로젝트 문서의 개선안을 승인받아 반영 |
| [grill-with-ui](skills/grill-with-ui/SKILL.md) | 브라우저에서 설계 질문에 답하고 라운드별 결정을 검토 |

`$grill-with-ui 자동채점 정책을 같이 정해줘`처럼 요청합니다. Node.js 18 이상과 로컬 브라우저가 필요합니다. 별도 패키지 설치 없이 한 탭에서 선택, 의견 작성, 보류, 설명 요청을 할 수 있습니다. 질문과 답변은 시스템 임시 폴더에 남습니다.

세션을 마무리할 때 `$session-retro`를 호출합니다. 제안을 확인한 뒤 “1번과 3번만 반영해줘”처럼 선택합니다.

`$intern 이 Notion 페이지에 있는 작업을 진행해줘: {URL}`처럼 요청합니다. 현재 브랜치의 upstream을 기준으로 Orca worktree를 만들며, 미푸시 커밋이 있으면 먼저 푸시 여부를 묻습니다. 완료 후 기준 원격 브랜치를 대상으로 PR을 생성합니다. 결과는 별도 worktree의 `{작업명}/TASK.md`에 저장됩니다.

설치는 [저장소 안내](../../README.md)를 참고합니다.

intern을 실행하려면 `orca-cli` 스킬과 Orca CLI를 사용할 수 있어야 합니다. 사용자 결정이 필요한 작업에서는 `grill-with-docs`, `grilling`, `domain-modeling` 스킬을 사용할 수 있어야 합니다. `TASK.md`의 frontmatter에는 작업을 수행한 Codex 세션 ID를 기록합니다.
