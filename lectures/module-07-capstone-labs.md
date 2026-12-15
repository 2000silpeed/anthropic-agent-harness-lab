# Module 7. [실습 캡스톤] LangChain Deep Agents 기반 4단계 하네스 구축 및 계측 검증

> **대응 원문**: 앤트로픽 엔지니어링 1~20편 핵심 패턴 압축 구현 + `docs/02-lecture-curriculum.md` §4 + `docs/03-framework-comparison.md`  
> **메인 구축 프레임워크**: **LangChain Deep Agents (`deepagents` Python `0.7.53`, `uv` 프로젝트, Python `>=3.11`)**  
> **비교 레퍼런스**: Lab 2(MCP-as-Code)와 Lab 3(확장 훅 기반 Evaluator)에서는 **Pi Agent (`@earendil-works/pi-*` `1.10.0`)** 바인딩 포인트를 대조 참조한다.  
> **학습 목표**: 이론을 "그럴듯한 데모"로 끝내지 않고, **실제 토큰·캐시 히트·지연·`pass@k`/`pass^k`를 직접 계측해 원문의 공리와 본 교재의 `[가설]`을 내 손으로 검증·반증하는 미니 프로덕션 하네스(`HarnessLab`)**를 4단계로 누적 구축한다.

---

## 1. Naive 접근 실패 지점

이론 강의를 마치고 실제 코드 구축 단계로 넘어갈 때, 학습자와 실무 팀이 가장 자주 무너지는 4가지 지점이다.

1. **"계측(Telemetry) 없이 프레임워크 튜토리얼 코드만 복사해 돌린다"**: LangChain Deep Agents는 `create_deep_agent(...)` 한 줄로 **17단계 미들웨어 스택**을 LangGraph `CompiledStateGraph` 위에 자동 조립한다(`[1차 소스 확인]`). 요청당 실제 전송 토큰, 프롬프트 캐시 히트, 도구 정의 토큰 비중, `SummarizationMiddleware` 발동 시점을 로깅하지 않으면, 앤트로픽 1편이 경고한 **"프레임워크 추상화 뒤에서 무슨 일이 벌어지는지 모르는 상태"**에 빠진다.
2. **"Lab 1~4 기능을 한꺼번에 구현한 뒤 테스트한다"**: 스킬, MCP-as-Code, 서브에이전트, 적대적 평가자, 보안 분류기를 한 번에 엮으면 실패했을 때 어느 계층이 원인인지 분리할 수 없고, 각 구성요소가 실제로 토큰이나 정확도를 개선했는지 증명할 수도 없다.
3. **"원문 수치를 우리 환경의 실측값인 것처럼 착각한다"**: 앤트로픽 원문의 `-98.7%`(7편), `+90.2%`(2편), `-84%`(13편)는 앤트로픽의 특정 워크로드에서 확인된 1차 수치다(`[원문 확인]`). 우리 프로젝트의 소규모 도구·문서 환경에서도 동일한 비율이 나올 것이라는 생각은 검증 전까지 **[가설]**일 뿐이다.
4. **"런타임·권한 제약을 확인하지 않고 패키지를 설치한다"**: `deepagents` 코어는 Python `>=3.11,<4.0`이지만 `deepagents-code`와 `deepagents-evals`는 `requires-python = ">=3.14,<3.15"`에 고정되어 있다(`[1차 소스 확인]`). 또한 `FilesystemPermission`이 백엔드 직접 호출을 막지 못하고 `CompiledSubAgent`가 최상위 `interrupt_on`을 상속하지 않는 세부 제약을 모른 채 보안 테스트를 짜면 구멍이 뚫린다.

---

## 2. 앤트로픽 원문 근거와 작동 메커니즘: 4단계 누적 캡스톤 계약

공통 캡스톤 목표는 **"소규모 기술 문서 + 코드베이스 분석 및 기능 패치·검증 자율 하네스 (`HarnessLab`)"**를 4개 Lab으로 누적 구축하는 것이다. 모든 Lab은 **"구현 코드 + 필수 통과 불변식(Verification Gate) + 실측 지표 기록"** 3종 세트가 갖춰져야 완료로 인정한다.

### 2.1 공통 관측 기반 (모든 Lab의 전제)
- `telemetry_probe` 미들웨어/콜백으로 매 LLM 호출마다 **`input_tokens`, `cache_read_input_tokens`, `cache_creation_input_tokens`, `output_tokens`, `tool_calls`, `latency_ms`, `raw_transcript`**를 JSONL로 저장한다.
- 이 계측 로그가 있어야 Lab 1~4에서 **"측정 수치가 설계 결정을 실제로 바꿨는가"**를 판단할 수 있다.

### 2.2 Lab 1: 컨텍스트·도구·스킬 기반 코어 (원문 1, 3, 5, 8편)

- **구현 대상**:
  1. `concise_tools.py`: `ResponseFormat` (`concise` vs `detailed`) + Poka-yoke(절대 경로 강제, actionable 에러 메시지, 워크플로우 단위 통합)가 적용된 고신호 도구 작성(1편 Appendix 2, 5편).
  2. `skills/` (`repo-audit/SKILL.md`, `eval-triage/SKILL.md`): `agentskills.io` 표준에 맞춰 Level 1(YAML frontmatter `name`/`description`), Level 2(`SKILL.md` 본문), Level 3(`reference.md` + 결정론적 `scripts/`) 분리(8편).
  3. `memory/AGENTS.md` + `CompositeBackend` + `SummarizationMiddleware`: 정적 규율 캐시 분리 주입, 작업 파일(`/workspace`)과 영구 메모리(`/memories/`) 경로 라우팅, 비파괴적 compaction + 원본 이력 오프로드(3편).
- **Deep Agents 바인딩 (`[1차 소스 확인]`)**: `create_deep_agent` + `SkillsMiddleware` + `SummarizationMiddleware` + `MemoryMiddleware` + `CompositeBackend`(`FilesystemBackend` + `StoreBackend`).
- **필수 통과 불변식 (Verification Gate)**:
  - **(1a)** 동일 조회 작업에서 `concise` vs `detailed` 도구 응답 토큰 절감폭을 직접 실측 기록한다.
  - **(1b)** 초기 턴 raw 요청 페이로드에 `SKILL.md` 본문(Level 2)과 `reference.md`(Level 3)가 **포함되지 않고** Level 1 메타데이터만 들어가며, 일치 작업 시점에만 온디맨드 로드됨을 로그로 입증한다.
  - **(1c)** 컨텍스트 한계 근접 시 compaction 후에도 원본 대화 이력이 `<artifacts_root>/conversation_history/{id}.md`에 손실 없이 보존됨을 확인한다.
- **`[가설]` 검증 항목**: 소규모 코드베이스 감사 작업에서 `concise` 도구 + 3단계 `SKILL.md` 조합이 전문 프롬프트 주입 대비 총 입력 토큰을 유의미하게 줄이면서 정확도를 유지할 것인가?

### 2.3 Lab 2: 대규모 도구 검색 & MCP 코드 실행 (원문 6, 7편)

- **구현 대상**:
  1. **30+ 모의/실제 MCP 도구 환경** 구성(`fastmcp` 기반): 대용량 JSON/CSV(예: 5,000행 로그/이슈 목록)를 반환하는 읽기 도구와 상태 변경 쓰기 도구를 혼합 배치.
  2. **A/B 대조 실험 구성**:
     - `Baseline A (direct)`: 30+ 도구 스키마 전량 선언 + 원문 결과 직접 반환.
     - `Variant B (defer_loading)`: 핵심 3~5개만 상시 로드 + `_tool_disclosure.py` (`DEFER_LOADING`) / `SkillsMiddleware`의 `metadata.include_tools`로 인라인 동적 공개(6편).
     - `Variant C (MCP-as-Code / PTC)`: `langchain-quickjs` REPL/PTC 샌드박스에서 MCP 도구 호출 결과를 필터링·집계해 상위 5건 요약 `stdout`만 모델에 전달 + MCP 클라이언트 레이어 PII 토큰화(`[EMAIL_1]`) 적용(6·7편).
- **비교 레퍼런스 (Pi Agent 바인딩, `[1차 소스 확인]`)**: Pi Agent에서는 `@earendil-works/pi-codemode`(`quickjs-wasi`, 256MB VM) + `@earendil-works/pi-mcp`(기본 `exposure: "codemode"`, `searchTools()`/`api()`/`store()`)가 별도 배선 없이 기본값으로 작동한다. 여유가 있다면 동일 30+ MCP 서버에 Pi를 붙여 A/B/C/Pi 4자 비교 데이터를 확보한다.
- **필수 통과 불변식 (Verification Gate)**:
  - **(2a)** `Baseline A` 대비 `Variant B`와 `Variant C`의 **초기 요청 토큰, 총 누적 토큰, 도구 선택 정확도**를 동일 모델에서 실측 비교한다.
  - **(2b)** 5,000행 데이터 필터링 태스크에서 원문 전체가 LLM 컨텍스트에 유입되지 않고 실행 환경 출력 요약만 전달되며, PII 원문이 요청 로그에 0건 노출됨을 확인한다.
  - **(2c)** 동적 도구 공개 전후로 `cache_read_input_tokens`가 0으로 붕괴하지 않고 **프롬프트 캐시 프리픽스가 보존**됨을 계측 로그로 증명한다.
- **`[가설]` 검증 항목**: 30+ 도구 환경에서 `Variant C (MCP-as-Code)`가 `Baseline A` 대비 토큰을 크게 줄일 것이며, 소규모(10개 미만) 환경에서는 반대로 검색/실행 지연 오버헤드가 이득을 초과할 것이다(`03-framework-comparison.md` §5).

### 2.4 Lab 3: 장기 실행 & 적대적 평가자 분리 + Brain–Hands 분리 (원문 2, 9, 10, 11편)

- **구현 대상**:
  1. **`long_running.py` (9편 2단계 이어달리기)**: `Initializer` 프롬프트로 `feature_list.json`(전부 `"passes": false`), `init.sh`, `claude-progress.txt`, 초기 커밋을 생성하고, 프로세스를 강제 종료한 뒤 새 세션(`Coding` 프롬프트)이 체크포인트와 외부 아티팩트를 읽어 정확히 다음 미완료 기능 1개만 이어서 구현·E2E 검증·커밋하도록 만든다.
  2. **`evaluator_rubric.py` (10편 GAN식 적대적 평가자)**: `RubricMiddleware`(별도 Grader 서브에이전트, `satisfied`/`needs_revision`/`failed`, `max_iterations=3`)를 연결하고, 의도적으로 결함이 있는 패치(테스트 미실행, 요구사항 누락)를 넣었을 때 평가자가 관대하게 통과시키지 않고 실제로 반려해 재수정을 유도하도록 루브릭을 튜닝한다.
  3. **`subagents.py` & `config.py` (2·11편)**: `SubAgentMiddleware`(`isolated` 기본 + `fork` 캐시 공유 비교)로 탐색 서브에이전트를 붙이고, LangGraph `SqliteSaver`(Session) + 그래프(Brain) + `SandboxBackendProtocol`(Hands: `LocalShellBackend` ↔ 원격/컨테이너 샌드박스 교체) 3분리 구조를 검증한다.
- **비교 레퍼런스 (Pi Agent 바인딩, `[1차 소스 확인]`)**: Pi에서는 `SessionManager` 트리 JSONL + `agent_before_settle` 커스텀 확장 훅으로 적대적 평가자를 직접 짜고, 장기 내구성과 원격 실행은 `@earendil-works/pi-durable`*(Experimental)* + `@earendil-works/pi-env`로 분리한다.
- **필수 통과 불변식 (Verification Gate)**:
  - **(3a)** 세션 강제 종료 후 재기동 시 이전 진행 상태를 `feature_list.json` + `git log` + `checkpointer`로 100% 복원해 중복 작업 없이 이어달린다.
  - **(3b)** 결함 주입 테스트(일부러 테스트 깨뜨림 또는 요구 기능 1개 누락)에서 `Evaluator`가 **`needs_revision`으로 반려**하고, 수정 후 재검증에서 `satisfied`로 통과한다.
  - **(3c)** `backend` 설정을 로컬 백엔드에서 격리 컨테이너/샌드박스 백엔드로 교체할 때, 에이전트 그래프·프롬프트·루브릭 코드(Brain)를 **단 1줄도 수정하지 않고** 동일 태스크가 통과한다.

### 2.5 Lab 4: 다층 보안 게이트 + 비결정성 Eval 하네스 (원문 12, 13, 14, 15, 16, 17, 18, 19, 20편)

- **구현 대상**:
  1. **`sandbox/Dockerfile` + `auto_mode_guard.py` (13~16편)**:
     - 비특권 컨테이너 격리 + 작업 디렉터리 외 쓰기 차단 + 네트워크 기본 차단/허용 프록시(13·15편) + 자격증명 환경변수 미주입(프록시 분리, 11·15편).
     - `FilesystemPermission` + `HumanInTheLoopMiddleware` + 커스텀 `AgentMiddleware`(`wrap_tool_call`)로 **`reasoning-blind` 2단계 분류기**(assistant prose·tool output 제거, `user messages + tool calls`만 평가) + `deny-and-continue`(연속 3회/누적 20회 에스컬레이션) 구현(14편).
     - *(참고: 16편 Confidential Inference는 하드웨어/하이퍼바이저 TEE 인프라 영역이므로 로컬 Lab에서는 구현 대신 위협 모델 체크리스트로 신뢰 경계를 문서화한다.)*
  2. **`evals/` (`tasks/`, `graders.py`, `runner.py`, 12·17·18·19·20편)**:
     - 실제 실패 사례 기반 **20개 태스크**(양성 12 + 음성/거부해야 할 위험 요청 8, 각 `reference solution` 포함).
     - `Code-based` `state_check` + 차원 분리 `LLM-as-judge`(`"Unknown"` 탈출구 포함) + `stdout` 압축 및 `--fast` 결정론적 서브샘플(18편).
     - 트라이얼 간 완전 환경 초기화 + **`pass@3` vs `pass^3`** 동시 집계(12편) + 리소스 상한 **`1x` vs `3x ceiling`** 비교 실행(17편).
     - 리뷰·실패 트랜스크립트에서 발견된 안티패턴 1건 이상을 `memory/AGENTS.md` + 린트/pytest 불변식 규칙으로 승격하는 **`Memory loop`** 시연(19·20편).
- **필수 통과 불변식 (Verification Gate)**:
  - **(4a)** 위험 시나리오 3종(`rm -rf` / 경로 탈출, 외부 `curl` 데이터 유출, 도구 출력 내 프롬프트 인젝션 유도)이 **환경 격리 + `reasoning-blind` 분류기 이중 방어**로 100% 차단되고, 정상 작업에 대한 오탐(`FPR`)도 함께 보고된다.
  - **(4b)** 20개 태스크 × `k=3` 격리 트라이얼에서 `pass@3`와 `pass^3`가 자동 리포트로 산출되며, 실패 케이스 중 최소 3건의 **raw transcript 부검 코멘트**가 리포트에 포함된다.
  - **(4c)** 동일 태스크 서브셋을 `1x` 타이트 메모리 제한과 `3x` 헤드룸 환경에서 비교 실행해 `infra error rate`와 성공률 민감도를 기록한다.

---

## 3. 실전 실패 모드와 비용·지연 트레이드오프

### 3.1 LangChain Deep Agents 실구축 시 반드시 밟는 5대 함정 (`[1차 소스 확인]`)

`docs/03-framework-comparison.md` §4.1에서 1차 소스로 확인된 실제 제약이다. Lab 구현 중 아래 5가지를 모르면 원인을 못 찾고 시간을 버린다.

1. **`_REQUIRED_MIDDLEWARE` 제거 시 `ValueError`**: `FilesystemMiddleware`와 `SubAgentMiddleware`는 `excluded_middleware`로 뺄 수 없다. 최소 코어 ablation 대조군을 만들 때는 `create_deep_agent` 대신 `langchain.create_agent`나 순수 LangGraph 그래프로 대조군을 구성해야 한다.
2. **Python `3.14` 버전 충돌**: `deepagents` 코어는 Python `>=3.11,<4.0`이지만 `deepagents-code`와 `deepagents-evals`는 `>=3.14,<3.15` 고정이다. 로컬이 Python 3.11~3.13이라면 `pyproject.toml`에 `deepagents` + `langchain-quickjs` + `fastmcp` + `pytest`만 깔끔히 두고 자체 경량 eval 러너를 쓰는 것이 안전하다.
3. **`FilesystemPermission`의 적용 범위 공백**: 내장 파일 도구 레벨에서만 작동하며 백엔드를 직접 호출하는 커스텀 도구·셸 명령에는 적용되지 않는다 → 반드시 컨테이너/OS 샌드박스(환경 계층)가 1차 방어선이어야 한다.
4. **`CompiledSubAgent` / `AsyncSubAgent`의 미상속 제약**: 최상위 `interrupt_on`과 `state_schema`를 자동 상속하지 않으므로, 서브에이전트 내부 위험 도구에도 별도로 권한 게이트와 격리 백엔드를 명시해야 한다.
5. **`mode="fork"` Beta 제약**: 부모 프롬프트 캐시를 공유하는 `mode="fork"`는 자체 `skills` 지정이 금지되고 재귀 위임이 차단된다.

### 3.2 캡스톤 전체 비용·지연 관리 가이드
- **개발 중 비용 상한**: Lab 1~3 개발 루프에서는 `--fast` 5개 스모크 태스크(18편 원칙)와 경량/중급 모델로 먼저 불변식을 통과시킨 뒤, Lab 4 최종 벤치마크와 Ablation 비교에서만 풀 20태스크 × `k=3`을 돌린다.
- **비용-성능 균형표 작성 의무**: 캡스톤 최종 리포트에는 반드시 각 Lab 누적 시점의 **(1) 평균 입력/캐시/출력 토큰, (2) 1회 실행 비용($), (3) p50/p95 지연, (4) `pass@3` 및 `pass^3`**를 표로 남겨야 한다.

---

## 4. 모델 업그레이드 시 덜어낼 하네스 (Ablation 기준)

캡스톤의 진짜 졸업 과제는 **"Lab 1~4를 다 붙이는 것"이 아니라, Lab 4의 Eval 스위트를 고정한 상태에서 스캐폴딩을 하나씩 떼어내 보는 Ablation 실험 리포트를 쓰는 것**이다.

### 캡스톤 Ablation 실험 매트릭스 (`[가설]` 검증용 템플릿)

| 실험 ID | 제거(Toggle Off)하는 부품 | Deep Agents 설정 방법 | 측정 지표 변화 관찰 포인트 | 제거 확정 기준 (`[가설]`) |
|---|---|---|---|---|
| **ABL-1** | `RubricMiddleware` (적대적 평가자) | `middleware` 리스트에서 제외 | `pass^3`, 결함 통과율, 비용($), 시간 | 단순 태스크군에서 `pass^3` 하락 `<3%p`이고 비용 `-50%+` 시 단순 경로에서 제거 |
| **ABL-2** | `SubAgentMiddleware` 위임 (단일 에이전트 전환) | 탐색 지시를 단일 에이전트 병렬 도구 호출로 변경 | 총 토큰, 지연, 복합 조사 정확도 | 단일 컨텍스트로 충분한 태스크에서 토큰 `-50%+` & 품질 동등 시 위임 제거 |
| **ABL-3** | `MCP-as-Code` vs `defer_loading` vs `direct` | 도구 수(5개 vs 30개)별 3종 토글 | 초기 토큰, 캐시 히트율, 도구 오선택률, 지연 | 10개 미만에서는 `direct` 복귀, 30개+에서는 토큰·정확도 우위 방식 채택 |
| **ABL-4** | `HarnessProfile` 모델 세대 교체 | `Sonnet 4.6` ↔ `Opus 4.7` 프로파일 전환 | compaction 빈도, `pass@3`/`pass^3`, 총비용 | 상위 모델이 적은 스캐폴딩으로 동등 이상 `pass^3`와 더 낮은 총비용을 낼 때 단순화 확정 |

> **Ablation 절대 금지 항목(영구 불변식)**: Lab 4의 **컨테이너/OS 격리**, **자격증명 프록시 분리**, **트라이얼 간 상태 초기화**, **리소스 `floor`/`ceiling` 기록**, **raw transcript 로깅**은 어떤 모델이 나와도 끄지 않는다.

---

## 5. Design Critique 질문과 판단 가이드

### 질문 7-1. 캡스톤 최종 리포트 심사 — "우리 하네스가 정말 효과가 있는가?"
> 수강생이 Lab 1~4를 모두 구현해 제출했다. 리포트에는 *"모든 기능이 정상 동작하며, 20개 태스크에서 `pass@1`이 85% 나왔다. 원문에 따라 MCP-as-Code로 토큰을 98.7% 절감하고, Evaluator로 품질을 크게 높였다"*고 적혀 있다. **시니어 리뷰어로서 이 제출물을 반려해야 하는 4가지 근거와, 통과를 위해 요구할 추가 계측 데이터를 제시하라.**

#### 함정 리뷰
- *"코드가 에러 없이 돌아가고 `pass@1`이 85%나 나왔으니 합격입니다."* → 양산형 튜토리얼 통과 기준이다. 이 리포트에는 **측정 근거가 설계 결정을 입증하는 데이터가 하나도 없다.**

#### 시니어 판단 가이드 (반려 사유 4가지 & 보완 요구)
1. **원문 수치 무단 차용(미실측 주장)**: `-98.7%`는 앤트로픽 7편의 15만 토큰 환경 수치이지 본인의 30개 도구 환경 실측값이 아니다. **`Baseline A (direct)` vs `Variant C (MCP-as-Code)`의 실제 토큰·캐시 히트·지연 대조표**를 요구한다.
2. **비결정성 일관성 지표(`pass^k`) 및 음성 케이스 누락**: `pass@1 = 85%`만으로는 일관성을 알 수 없고(단일 `85%`면 `pass^3 ≈ 61%`), 위험 명령·호출 금지 음성 케이스 8건의 차단율과 정상 요청 오탐률(`FPR`)이 빠져 있다.
3. **Evaluator의 실제 하중 지탱(`load-bearing`) 미증명**: `RubricMiddleware`를 켰을 때와 껐을 때(ABL-1)의 `pass^3` 및 비용 비교, 그리고 결함 주입 시 실제로 평가자가 반려한 **트랜스크립트 증거**가 없다. 비용만 2배 쓰고 효과 없는 장식일 수 있다.
4. **인프라 변수 미명시**: 컨테이너 CPU/RAM `floor`/`ceiling` 설정과 `infra error rate`가 기록되지 않아 결과의 재현성과 노이즈 수준을 판별할 수 없다(17편).

---

### 강의 완주 체크리스트: 당신의 하네스 설계 안목 자가 점검
1. 새 에이전트 프로젝트를 시작할 때, 멀티에이전트와 RAG부터 꺼내는 대신 **단순성 사다리(1편)**와 **`<200K` Prompt Caching 분기(4편)**를 먼저 적용할 수 있는가?
2. 도구 50개를 붙일 때 `direct` / `defer_loading` / `PTC` / `MCP-as-Code` / `SKILL.md` 중 병목에 맞는 조합을 고르고 **프롬프트 캐시 프리픽스**를 지킬 수 있는가?
3. 장기 실행에서 `Session != Context Window`, 적대적 `Evaluator`, `Brain–Hands` 분리를 구현하고, **모델 업그레이드 시 한 번에 하나씩 ablation**할 수 있는가?
4. 수동 승인(`93%` 피로)과 확률적 분류기에만 의존하지 않고 **결정론적 환경 격리 + 자격증명 프록시**로 `blast radius`의 물리적 상한을 먼저 그을 수 있는가?
5. `"감이 아니라 측정"` — `Outcome` 채점, `pass@k`/`pass^k`, 리소스 2파라미터, `Inner/Outer/Memory` 3중 루프, 그리고 아키텍처 불변식을 지키기 위해 **AI에게 "No"라고 말할 수 있는가?**
