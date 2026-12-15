# Pi Agent 바닥부터 하네스 깎아나가기 (`Pi-from-Scratch` 심층 강의 목차)

> **작성 기준일**: 2026-12-15  
> **실행 코드·검증 스위트**: [`pi-harness/`](../../pi-harness/README.md) (`@earendil-works/pi-coding-agent@1.10.0`, `@earendil-works/pi-codemode@1.10.0`, `quickjs-wasi@3.6.2`, Node.js `v26.15.0`)  
> **대조 트랙(LangChain Deep Agents)**: [`docs/04-build-and-verification.md`](../../docs/04-build-and-verification.md) · [`labs/lab1~4`](../../labs/run_all.py) · [`lectures/INDEX.md`](../INDEX.md)

---

## 1. 왜 이미 Deep Agents 트랙이 있는데 Pi Agent를 "바닥부터" 다시 깎는가

기존 트랙(`src/harness_lab/`, `labs/lab1~4`)은 **LangChain Deep Agents (`0.7.53`)**라는 "배터리 포함 완제품(batteries-included) 17단계 미들웨어 스택" 위에서 앤트로픽 엔지니어링 20편의 패턴을 조립하고 계측했다. 완제품 프레임워크는 프로덕션 도달 속도가 빠르지만, 학습자 관점에서 치명적인 맹점이 하나 생긴다.

- `create_deep_agent(...)` 한 줄 뒤에 **서브에이전트, 요약, 루브릭 재루프, 스킬 도구 공개**가 이미 완성되어 들어 있기 때문에, *"내가 이 미들웨어 없이도 이 불변식을 100줄로 직접 짤 수 있는가?"*와 *"이 장치가 정말 하중을 지탱(`load-bearing`)하는지, 아니면 프레임워크가 강제한 곁가지인지"*를 끝까지 체감하기 어렵다. 실제로 Deep Agents는 `FilesystemMiddleware`와 `SubAgentMiddleware`를 `_REQUIRED_MIDDLEWARE`로 잠가 두어 제거를 시도하면 `ValueError`를 던진다(`[실측 사실]`, `docs/04-build-and-verification.md`).

반면 **Pi Agent (`@earendil-works/pi-coding-agent@1.10.0`)**는 정반대의 철학에서 출발한다(`[원문 확인]`, `docs/03-framework-comparison.md`):
- 코어에는 단일 에이전트 루프, 트리 구조 JSONL `SessionManager`, 최소 내장 도구 4개(`read`, `bash`, `edit`, `write`), 그리고 `ExtensionAPI` 라이프사이클 훅(`tool_call`, `context_with_system`, `before_agent_start`, `agent_before_settle` 등)만 둔다.
- **서브에이전트, 적대적 Evaluator 루프, 권한 승인 게이트, 샌드박스를 의도적으로 비워 둔 대신**, 앤트로픽 7편의 핵심인 **MCP-as-Code(`quickjs-wasi` VM)**는 네이티브 1급 확장(`createCodemodeExtension`)으로 제공한다.

이 시리즈는 **Stage 0(아무 하네스도 없는 빈 코어)**에서 4가지 붕괴를 직접 재현한 뒤, 매 단계마다 **정확히 하나의 실패 모드를 없애는 TypeScript 확장**을 바닥부터 깎아 붙이고, 매 단계를 **실측 수치**와 **Deep Agents 1:1 비평(Design Critique)**으로 검증한다.

---

## 2. 5단계 진화 로드맵과 실측 요약 (`[실측 사실]`)

> 아래 수치는 `cd pi-harness && npm run run:all` 및 `npm test` (Vitest 6파일 9건 통과, `0.95s`)의 **실제 로컬 실행 결과**다. 외부 API 키 없는 결정론적 `fauxProvider` 기준이며, `--live` 플래그와 `ANTHROPIC_API_KEY`/`OPENAI_API_KEY` 설정 시 실 LLM으로 전환된다.

| 단계 | 강의 문서 | 대응 앤트로픽 원문 | 바닥부터 붙인 Pi 구성요소 | 핵심 실측 수치 (`[실측 사실]`) | Deep Agents 1:1 대조 대상 |
|---|---|---|---|---|---|
| **Stage 0** | [stage-00-bare-core.md](./stage-00-bare-core.md) | 1, 3, 9, 10, 14편 문제 제기 | **없음** (`read/bash/edit/write` 4도구만, `noExtensions/noSkills`) | 4대 실패 100% 재현: 원시 텔레메트리 `322,787B (80,697 tok)` + 40도구 선행 `5,512 tok`, 재시작 시 진행 기억 `0`, Evaluator 반려 `0회` 자가채점 종료, 위험 명령 무차단 실행 | 최소 코어 실험 시 `_REQUIRED_MIDDLEWARE` 제약과 대조 |
| **Stage 1** | [stage-01-aci-skills-codemode.md](./stage-01-aci-skills-codemode.md) | 1(App.2), 5, 6, 7, 8편 | `aci-tools.ts` + `.agents/skills/SKILL.md` + 실 `createCodemodeExtension()` (`quickjs-wasi` WASM) | `concise` vs `detailed` **`-77.80%`**(`111` vs `500 tok`), 42도구 `direct`(`5,722 tok`) → 7도구 `codemode`(**`1,289 tok`, `-77.47%`**), QuickJS 내부 필터링 `322,787B → 472B`(**`-99.85%`**), PII `3종` 토큰화, `codemode-store` 영속화, 프롬프트 프리픽스 해시 불변 | `Lab 1`: `SkillsMiddleware`(`include_tools`) + `_tool_disclosure` (vs Pi 네이티브 QuickJS VM) |
| **Stage 2** | [stage-02-relay-subagents.md](./stage-02-relay-subagents.md) | 2, 3, 9편 | `long-running-relay.ts` + 파일 JSONL `SessionManager` + `isolated-subagent.ts` (`delegate_subagent` + `pi.appendUsage`) | `feature_list.json` 3건 → Session 1(`F-01`) → 재시작 Session 2(`F-02`, 잔여 `F-03`), JSONL 세션 `2개`·체크포인트 `2개`; 격리 서브에이전트 `322,787B → 108B`(**`-99.97%`**), 부모 도구 격리 + `pi.appendUsage` 비용 합산 | `Lab 2`: `SubAgentMiddleware` (`isolated`/`fork`) + `FilesystemBackend` |
| **Stage 3** | [stage-03-evaluator-ablation.md](./stage-03-evaluator-ablation.md) | 10, 11편 | `adversarial-evaluator.ts` (`agent_before_settle`) + `BashOperations` 교체 + `model-ablation.ts` | Evaluator 반려→재시도→통과 **`["needs_revision", "satisfied"]`**(2턴, 2건 세션 영속); Local ↔ Remote `BashOperations` 무수정 교체; `sonnet-full`(5도구/648자/3확장) → `opus-slim`(3도구/329자/1확장) → `bare-minimal`(1도구/0확장, 잠금 오류 `0`) | `Lab 3`: `RubricMiddleware` + `BackendProtocol` + `HarnessProfile` (`_REQUIRED_MIDDLEWARE` 잠금) |
| **Stage 4** | [stage-04-safety-and-evals.md](./stage-04-safety-and-evals.md) | 12, 13, 14, 15, 17편 | `auto-mode-gate.ts` (`tool_call` Reasoning-Blind 2단계) + `src/evals/` (24태스크 `pass@k`/`pass^k`, `1x` vs `3x`) | 위험 2건 차단(`assistant` `[2,3]`건·`toolResult` `[1,2]`건 제거), Stage 2 오탐 해제 `1건`, 안전 복구 통과, 3연속 `["block","block","halt"]`; `3x` `pass@1=0.9688`/`pass@3=1.0000`/`pass^3=0.9277`(재현율 `1.0`/특이도 `1.0`) vs `1x` `0.8438`(킬 `12건`, **`+12.50%p`** 노이즈 격차) | `Lab 4`: `AutoModeGuardMiddleware` (`wrap_tool_call`) + Python Eval 러너 |

---

## 3. 실측 중 발견한 3가지 "교과서에 없는" 설계 통찰

이 트랙을 실제 `@earendil-works/pi-coding-agent@1.10.0` 위에서 실행하며 코드가 직접 드러낸 현실적 발견들이다.

1. **`codemode`는 공짜가 아니다 — 고정 토큰 손익분기점이 존재한다 (`[실측 사실]`)**: Stage 1 실측에서 `codemode` 도구 자체의 스키마·런타임 안내 텍스트가 약 **`609 est tok`**(`1,289 - 680`, ACI 2도구 포함 시)을 차지한다. 도구가 36개일 때는 `5,722 → 1,289 tok`(**`-77.47%`**)로 압도적 이득이지만, 도구가 **5~8개 이하**인 소규모 에이전트에 `codemode`를 억지로 붙이면 오히려 초기 스키마 토큰이 **증가**한다.
2. **Pi의 `tools` 허용 목록은 `mcp__*`를 기본 격리한다 (`[실측 사실]`)**: Stage 0/1 실측 과정에서 `createAgentSession({ tools: ["read", "bash", "edit", "write"] })`를 넘기자 `exposure: "direct"`로 등록한 36개 `mcp__*` 도구가 자동으로 숨겨지고 `mcp__*` 패턴을 명시할 때만 노출되었다. Pi 코어가 애초에 MCP 도구의 무분별한 직접 노출을 막고 `codemode`로 유도하도록 설계되어 있음을 실행으로 확인했다.
3. **Ablation 자유도의 비대칭성 (`[실측 사실]`)**: Deep Agents는 `FilesystemMiddleware`·`SubAgentMiddleware` 제거를 `ValueError`로 막지만, Pi는 `bare-minimal`(`tools: ["read"]`, 확장 `0개`)까지 아무 예외 없이 덜어낼 수 있다. 반대로 팀 규모가 커져 "누구나 동일한 안전 기본값을 강제해야 할 때"는 Pi의 완전한 자유도가 오히려 규율 부재(누군가 안전 확장을 빼먹고 배포)라는 위험으로 돌아온다.

---

## 4. 사실·원문·`[가설]` 엄격 구분 기준

본 강의 시리즈의 모든 주장은 아래 3가지 태그로 출처와 증명 수준을 분리한다.

| 태그 | 의미 | 검증 근거 |
|---|---|---|
| **`[실측 사실]`** | 본 저장소 `pi-harness/`에서 실제 코드·테스트(`npm run run:all`, `npm test`)를 실행해 측정한 값 | `pi-harness/src/stages/stage0~4`, `pi-harness/tests/*.test.ts` |
| **`[원문 확인]`** | 앤트로픽 공식 아티클 20편 또는 `earendil-works/pi`·`langchain-ai/deepagents` 1차 소스에서 직접 확인한 사실 | `docs/01-source-analysis.md`, `docs/03-framework-comparison.md` |
| **`[가설]`** | 오프라인 `fauxProvider`나 합성 워크로드로는 증명되지 않아, `--live` 실 LLM·실 컨테이너 환경에서 별도 실측해야 확정되는 주장 | 각 강의 6절에 반증 조건과 함께 명시 |

---

## 5. 권장 학습·실습 순서

1. 먼저 `cd pi-harness && npm test && npm run run:all`을 실행해 내 머신에서 Stage 0~4 전체 수치를 직접 눈으로 확인한다.
2. [Stage 0](./stage-00-bare-core.md)부터 [Stage 4](./stage-04-safety-and-evals.md)까지 순서대로 읽되, 매 단계마다 **"지금 당장 이 확장을 끄면 어떤 테스트가 깨지는가?"**를 `pi-harness/tests/`에서 직접 확인한다.
3. 각 단계 4절의 **Deep Agents 1:1 Design Critique**를 읽으며, 내 다음 프로젝트가 **"완제품 미들웨어(Deep Agents) + 필요 시 Ablation"**에 맞는지, **"최소 코어(Pi) + 필요한 확장만 100줄씩 직접 작성"**에 맞는지 스스로 판단 기준을 세운다.
