# AI 에이전트 하네스 & 컨텍스트 엔지니어링 심층 강의 목차 (`INDEX`)

> **작성 기준일**: 2026-12-15  
> **원천 자료**: `@kaigooddev` X Note Tweet 큐레이션 및 앤트로픽 공식 엔지니어링 아티클 20편 ([01-source-analysis.md](../docs/01-source-analysis.md)), 커리큘럼 설계안 ([02-lecture-curriculum.md](../docs/02-lecture-curriculum.md)), 프레임워크 1차 비교 ([03-framework-comparison.md](../docs/03-framework-comparison.md))  
> **메인 실습 프레임워크**: **LangChain Deep Agents (`deepagents` Python `0.7.53`)** + 핵심 비교 레퍼런스 **Pi Agent (`@earendil-works/pi-*` `1.10.0`, Module 2·3 집중 대조)**

---

## 1. 이 강의가 기르려는 것: "기능 조립법"이 아니라 "하네스 설계 안목"

시중의 평균적인 AI 에이전트 튜토리얼은 "SDK 설치 → 도구 3개 연결 → 멀티에이전트 3개 묶기"에서 멈춘다. 그러나 앤트로픽 엔지니어링 아티클 20편(`2024-09-19` ~ `2026-11-25`)이 실전 프로덕션에서 반복해서 증명한 현실은 정반대다.

1. **더 비싼 모델보다 하네스와 컨텍스트 효율이 결과를 가른다 (`[원문 확인]`)**: 동일 `Claude Opus 4.5`로 2D 레트로 게임 메이커를 만들 때 단독 세션(`20분 / $9`)은 플레이 불가능한 앱을 냈지만, 플래너-빌더-평가자 하네스(`6시간 / $200`)는 실제 동작하는 16기능 앱을 만들었다(10편). MCP 서버 5개(58개 도구)만 연결해도 요청을 읽기도 전에 `~55K` 토큰(내부 최대 `134K`)이 사라지지만(6편), MCP-as-Code 실행으로 바꾸면 `150,000 → 2,000` 토큰(`-98.7%`)으로 줄어든다(7편).
2. **하네스의 모든 구성요소는 "모델의 한계에 대한 임시 가설"이다 (`[원문 확인]`)**: `Sonnet 4.5`에서 필수였던 `context reset`은 `Opus 4.5`에서 제거되었고, `Opus 4.5`에서 필수였던 `Sprint` 분해는 `Opus 4.6`에서 제거되었다(10편). 좋은 엔지니어는 스캐폴딩을 **덧붙이는 능력**보다 모델 업그레이드 시 측정 근거로 **덜어내는 능력(Ablation)**에서 갈린다.
3. **생성 비용이 급락할수록 병목은 검증(Verification)과 격리(Containment)로 이동한다 (`[원문 확인]`)**: 사용자는 권한 팝업의 `93%`를 습관적으로 클릭하고(14편), 테스트 통과율 `98%`인 Rust 마이그레이션 코드는 실제 프로덕션 입력에서 `25%`만 일치한다(19편). 일일 머지 `30,000건`을 넘기면 분산 Git 자체가 무너진다(20편).

### 본 교재의 사실·가설 엄격 구분 원칙
- **`[원문 확인]`**: 앤트로픽 공식 기술 아티클 20편 본문 텍스트 또는 공식 GitHub 저장소(`langchain-ai/deepagents`, `earendil-works/pi`) `main` 브랜치 1차 소스에서 직접 확인된 수치와 구조다.
- **`[가설]`**: 아직 본 프로젝트에서 직접 실측하지 않았거나 소규모 팀·특정 환경으로 일반화한 기대 효과다. 본 교재는 증명되지 않은 곁가지 최적화를 사실처럼 포장하지 않으며, 각 `[가설]`을 어떤 측정 지표로 반증·확증할지 함께 적는다.
- **미확인 차트 수치 배제**: 원문 4편 Appendix 차트, 5편 Slack/Asana 내부 막대 그래프, 16편 Confidential Inference 지연 오버헤드 등 텍스트 본문에 수치가 없는 항목은 추정해 적지 않는다.

---

## 2. 전체 모듈 구성 (Module 0 ~ Module 7)

모든 모듈은 동일한 **5단 안목 훈련 구조**로 작성되었다.
1. **Naive 접근 실패 지점**: "그냥 이렇게 하면 되지 않을까?"가 프로덕션에서 무너지는 지점
2. **앤트로픽 원문 근거와 작동 메커니즘**: 1차 원문 수치·아키텍처·프레임워크 구현 매핑
3. **실전 실패 모드와 비용·지연 트레이드오프**: 원문 포스트모텀 부검 + 도입 시 치러야 하는 대가
4. **모델 업그레이드 시 덜어낼 하네스 (Ablation 기준)**: 무엇이 임시 스캐폴딩이고 무엇이 영구 불변식인가
5. **Design Critique 질문과 판단 가이드**: 시니어 의사결정 훈련 문제 + 함정 선택지 해부

| 모듈 | 파일 링크 | 핵심 주제 | 대응 앤트로픽 원문 | 권장 학습 시간 | 핵심 산출물 |
|---|---|---|---|---|---|
| **Module 0** | [module-00-orientation.md](./module-00-orientation.md) | 오리엔테이션: 모델 중심에서 하네스·컨텍스트 엔지니어링으로 | 전체 개요 + 1, 3, 10, 11편 핵심 공리 | 1h | 실패 원인 진단표 & 하네스 가정 목록표 |
| **Module 1** | [module-01-patterns-and-context.md](./module-01-patterns-and-context.md) | 패턴의 경제학: 워크플로, 멀티에이전트, 컨텍스트·검색 | Ch.1 (1~4편) | 3h | 패턴 선택 매트릭스 & 컨텍스트 예산 설계서 |
| **Module 2** | [module-02-aci-tools-mcp-skills.md](./module-02-aci-tools-mcp-skills.md) | ACI: 도구 설계, 동적 검색, MCP 코드 실행, 스킬 *(Deep Agents vs Pi 집중 비교)* | Ch.2 (5~8편) | 3h | 도구 리팩터링 명세 & CodeMode/`SKILL.md` 설계 |
| **Module 3** | [module-03-long-running-harnesses.md](./module-03-long-running-harnesses.md) | 장기 실행 하네스: 세션 이어달리기, 적대적 평가자, Brain–Hands 분리 *(Deep Agents vs Pi 집중 비교)* | Ch.3 (9~11편) | 3.5h | 2단계/3역할 상태 머신 & 3분리 인터페이스 |
| **Module 4** | [module-04-evals-and-infra-noise.md](./module-04-evals-and-infra-noise.md) | 비결정적 에이전트의 평가 과학과 인프라 노이즈 통제 | Ch.3 (12편) + Ch.5 (17편) | 2.5h | 20~50태스크 Eval 스위트 & 리소스 2파라미터 명세 |
| **Module 5** | [module-05-security-and-containment.md](./module-05-security-and-containment.md) | 승인 피로를 넘는 심층 방어: 샌드박스, Auto Mode, 격리, 기밀 추론 | Ch.4 (13~16편) | 3h | 위협 모델별 격리 패턴 & 자격증명 비노출 프록시 |
| **Module 6** | [module-06-scale-operations.md](./module-06-scale-operations.md) | 에이전트 스케일 운영: 병렬 스웜, 3중 검증 루프, VCS 병목과 엔지니어의 역할 | Ch.5 (18~20편) | 2.5h | `Inner/Outer/Memory` 루프 & Guardrail 정책 |
| **Module 7** | [module-07-capstone-labs.md](./module-07-capstone-labs.md) | 통합 실습 캡스톤: LangChain Deep Agents 4단계 Lab & 계측 검증 | 1~20편 전 범위 통합 | 6h+ | Deep Agents 4단계 Lab 계약 + 자체 Eval 리포트 |

---

## 3. 앤트로픽 엔지니어링 원문 20편 전체 커버리지 매핑표

아래 20편은 `@kaigooddev` 게시물 원문에 수록된 전 편이며, 본 강의 8개 모듈에 **단 한 편도 빠짐없이** 인용·해설된다.

| # | 챕터 | 아티클 원제 (발행일) | 공식 URL | 주 해설 모듈 | 보조 인용 모듈 |
|---|---|---|---|---|---|
| 1 | Ch.1 | Building effective agents (`2024-12-19`) | `https://www.anthropic.com/research/building-effective-agents` | Module 1 | Module 0, 2, 7 |
| 2 | Ch.1 | How we built our multi-agent research system (`2025-06-13`) | `https://www.anthropic.com/research/multi-agent-research-system` | Module 1 | Module 3, 7 |
| 3 | Ch.1 | Effective context engineering for AI agents (`2025-09-29`) | `https://www.anthropic.com/research/effective-context-engineering-for-ai-agents` | Module 1 | Module 0, 7 |
| 4 | Ch.1 | Introducing Contextual Retrieval (`2024-09-19`) | `https://www.anthropic.com/research/contextual-retrieval` | Module 1 | Module 7 |
| 5 | Ch.2 | Writing effective tools for agents — with agents (`2025-09-11`) | `https://www.anthropic.com/research/writing-tools-for-agents` | Module 2 | Module 4, 7 |
| 6 | Ch.2 | Introducing advanced tool use on the Claude Developer Platform (`2025-11-24`) | `https://www.anthropic.com/research/advanced-tool-use` | Module 2 | Module 7 |
| 7 | Ch.2 | Code execution with MCP: Building more efficient agents (`2025-11-04`) | `https://www.anthropic.com/research/code-execution-with-mcp` | Module 2 | Module 5, 7 |
| 8 | Ch.2 | Equipping agents for the real world with Agent Skills (`2025-10-16` / `2025-12-18`) | `https://www.anthropic.com/research/equipping-agents-for-the-real-world-with-agent-skills` | Module 2 | Module 5, 7 |
| 9 | Ch.3 | Effective harnesses for long-running agents (`2025-11-26`) | `https://www.anthropic.com/research/effective-harnesses-for-long-running-agents` | Module 3 | Module 7 |
| 10 | Ch.3 | Harness design for long-running application development (`2026-03-24`) | `https://www.anthropic.com/research/harness-design-long-running-apps` | Module 3 | Module 0, 7 |
| 11 | Ch.3 | Scaling Managed Agents: Decoupling the brain from the hands (`2026-04-08`) | `https://www.anthropic.com/research/managed-agents` | Module 3 | Module 0, 5, 7 |
| 12 | Ch.3 | Demystifying evals for AI agents (`2026-01-09`) | `https://www.anthropic.com/research/demystifying-evals-for-ai-agents` | Module 4 | Module 7 |
| 13 | Ch.4 | Beyond permission prompts: making Claude Code more secure and autonomous (`2025-10-20`) | `https://www.anthropic.com/research/claude-code-sandboxing` | Module 5 | Module 7 |
| 14 | Ch.4 | How we built Claude Code auto mode: a safer way to skip permissions (`2026-03-25`) | `https://www.anthropic.com/research/claude-code-auto-mode` | Module 5 | Module 7 |
| 15 | Ch.4 | How we contain Claude across products (`2026-05-25`) | `https://www.anthropic.com/research/how-we-contain-claude` | Module 5 | Module 7 |
| 16 | Ch.4 | Confidential Inference via Trusted Virtual Machines (`2025-06-18`) | `https://www.anthropic.com/research/confidential-inference-trusted-vms` | Module 5 | Module 7 |
| 17 | Ch.5 | Quantifying infrastructure noise in agentic coding evals (`2026-02-05`) | `https://www.anthropic.com/research/infrastructure-noise` | Module 4 | Module 7 |
| 18 | Ch.5 | Building a C compiler with a team of parallel Claudes (`2026-02-05`) | `https://www.anthropic.com/research/building-c-compiler` | Module 6 | Module 7 |
| 19 | Ch.5 | Migrating our Messages API to Rust (`2026-11-25`) | `https://www.anthropic.com/research/migrating-api-to-rust` | Module 6 | Module 4, 7 |
| 20 | Ch.5 | Redesigning source control at Anthropic (`2026-10-13`) | `https://www.anthropic.com/research/redesigning-source-control` | Module 6 | Module 7 |

---

## 4. 권장 학습 동선과 프레임워크 활용 가이드

- **1회독(설계 감각 확립)**: `Module 0 → Module 1 → Module 2 → Module 3 → Module 4 → Module 5 → Module 6` 순서로 읽되, 각 모듈의 **Design Critique**를 먼저 스스로 답해 본 뒤 판단 가이드를 대조한다.
- **실습 결합(구축과 계측)**: 이론을 끝낸 뒤 `Module 7`의 4단계 Lab을 **LangChain Deep Agents (`deepagents` Python)** 기반으로 구현·계측한다. 단, `Module 2`(MCP-as-Code)와 `Module 3`(최소 코어 vs 완제품 미들웨어)에서는 **Pi Agent (`@earendil-works/pi-codemode`, `@earendil-works/pi-mcp`, `ExtensionAPI`)** 비교 코드와 설계 철학을 나란히 대조해 "프레임워크 종속"이 아닌 "원리 중심"의 판단력을 유지한다.
- **연계 자료**:
  - 앤트로픽 원문 20편 그림 포함 한국어 완역본: [translations/README.md](../translations/README.md)
  - Pi Agent 최소 코어 5단계 바닥부터 구축 강의 & 실행 스위트: [pi-from-scratch/INDEX.md](./pi-from-scratch/INDEX.md) · [pi-harness/README.md](../pi-harness/README.md)
- **실무 적용 규율 (`[가설]` 검증 원칙)**: 사내 프로젝트에 하네스 구성요소를 하나 붙일 때마다 **(1) 이 구성요소가 제거하려는 구체적 실패 모드 1건**, **(2) 제거했을 때 악화되는 계측 지표 1건**, **(3) 다음 모델 출시 시 ablation 재검증 일정**을 기록하지 못하면 도입하지 않는다.
