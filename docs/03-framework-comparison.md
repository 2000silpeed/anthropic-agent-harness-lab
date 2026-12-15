# 구축 프레임워크 1차 출처 정밀 비교 설계안: LangChain Deep Agents vs Pi Agent

> **검증 기준일**: 2026-12-15 (양쪽 공식 GitHub `main` 브랜치 직접 확인, 두 저장소 모두 2026-12-15 최신 푸시 기준)  
> **목적**: `docs/01-source-analysis.md`(앤트로픽 20편)와 `docs/02-lecture-curriculum.md`(강의 커리큘럼·Lab 1~4)를 실제 동작하는 AI 에이전트 하네스로 구축하기 전에, **LangChain Deep Agents**와 **Pi Agent**의 아키텍처·API·한계를 1차 출처로 대조해 2단계 구축 프레임워크를 확정한다.

---

## 1. 1차 출처 검증 목록 및 기본 스펙 대조 (`[원문·소스 확인 사실]`)

| 항목 | LangChain Deep Agents | Pi Agent |
|---|---|---|
| **공식 저장소** | Python: `https://github.com/langchain-ai/deepagents` (32,006 stars)<br>JS/TS: `https://github.com/langchain-ai/deepagentsjs` (1,669 stars) | `https://github.com/earendil-works/pi` (127,168 stars; 구 `badlogic/pi-mono`가 리다이렉트됨), `https://pi.dev` |
| **라이선스** | MIT | MIT |
| **핵심 패키지명 & 확인 버전** | Python: `deepagents` `0.7.53`, `deepagents-code`(`dcode`) `0.2.26`, `deepagents-evals` `0.0.1`<br>JS/TS: `deepagents` `1.17.3` | 모노레포 일괄 `1.10.0`: `@earendil-works/pi-coding-agent`, `@earendil-works/pi-agent-core`, `@earendil-works/pi-ai`, `@earendil-works/pi-codemode`, `@earendil-works/pi-mcp`, `@earendil-works/pi-durable`*(Experimental)*, `@earendil-works/pi-tui`, `@earendil-works/pi-telemetry`, `@earendil-works/pi-schema`, `@earendil-works/chord`, `@earendil-works/pi-env`, `packages/evals` |
| **런타임 요구사항** | Python 코어 `>=3.11,<4.0` *(단, `deepagents-code`·`deepagents-evals`는 `>=3.14,<3.15` 고정)* | Node.js `>=22.19.0`, ESM (`"type": "module"`) *(단, Gondolin micro-VM 확장은 Node `>=23.6` + QEMU 요구)* |
| **기반 런타임 스택** | `langchain>=1.6.0` + `langgraph>=1.3.3` + `langsmith>=0.16.12` (`CompiledStateGraph` + `AgentMiddleware` 스택) | 자체 경량 런타임(`pi-ai` + `pi-agent-core` + `jiti` 무컴파일 TS 확장 로더 + `quickjs-wasi` 3.6.2 + Rust 데몬 `pi-env`) |
| **공식 포지셔닝** | *"The batteries-included agent harness"* — Claude Code에서 영감을 받은 의견이 뚜렷한(opinionated) 프로덕션 하네스 | *"A minimal, extensible agent harness that you can make your own"* — 최소 코어 + TypeScript 확장·패키지 조합형 |
| **직접 확인한 1차 소스 파일** | `README.md`, `libs/deepagents/pyproject.toml`, `graph.py`, `middleware/{__init__,subagents,summarization,skills,permissions,rubric,_tool_disclosure}.py`, `backends/__init__.py`, `libs/{code,evals}/pyproject.toml`, `deepagentsjs/libs/deepagents/package.json` | `README.md`, `packages/{coding-agent,agent,durable,codemode,mcp}/package.json`, `coding-agent/docs/{how-pi-works,sdk,extensions,skills,compaction,codemode,mcp,containerization,security}.md`, `packages/{durable,evals,env}/README.md` |

---

## 2. 설계 철학의 구조적 차이

### 2.1 LangChain Deep Agents: "미들웨어 스택 기반 완제품 하네스"
- `create_deep_agent(...)` 호출 한 번으로 **17단계에 이르는 정교하게 정렬된 미들웨어 스택**(`FilesystemMiddleware` → `SubAgentMiddleware` → `_ParentNotifierMiddleware` → `SummarizationMiddleware` → `PatchToolCallsMiddleware` → `AsyncSubAgentMiddleware` → 사용자 `middleware` → 모델 프로파일 `extra_middleware` → `SkillsMiddleware` → `Anthropic/Bedrock/FireworksPromptCachingMiddleware` → `MemoryMiddleware` → `HumanInTheLoopMiddleware` → `UnsupportedContentMiddleware` → `ModelRefusalMiddleware` → `_ToolExclusionMiddleware`)을 LangGraph `CompiledStateGraph` 위에 자동 조립한다.
- **프롬프트 캐시 순서까지 코어에서 통제**: `SkillsMiddleware`를 캐싱 직전에, `MemoryMiddleware`를 캐싱 이후 별도 `cache_control` 블록으로 배치하고, `HarnessProfile`별 모델 튜닝(`_anthropic_opus_4_7.py`, `_anthropic_sonnet_4_6.py`, `_openai_codex.py` 등)을 내장한다.
- **단, 추상화 층이 깊다**: LangChain `create_agent` → LangGraph `Pregel`/`DeltaChannel` → Deep Agents 미들웨어/프로파일이 3중으로 겹쳐 있어, README 스스로도 *"에이전트 루프 형태 자체를 커스텀해야 하면 LangGraph로 내려가고, 번들 미들웨어가 불필요하면 `create_agent`를 쓰라"*고 명시한다.

### 2.2 Pi Agent: "최소 코어 + 확장/패키지 조합형 툴킷"
- 코어(`@earendil-works/pi-coding-agent`)는 단일 에이전트 루프, **트리 구조 JSONL 세션(`SessionManager`)**, 최소 내장 툴(`read`, `bash`, `edit`, `write` 중심 + `grep`/`find`/`ls`/`powershell`), 그리고 `jiti` 기반 TypeScript 확장 시스템(`export default function (pi: ExtensionAPI)`)에 집중한다.
- **의도적으로 비워 둔 기능**: **서브에이전트, Plan Mode, 내장 권한 승인 시스템, 내장 샌드박스를 코어에서 의도적으로 제외**했다. 필요한 기능은 `pi.on(...)` 라이프사이클 훅(`tool_call`, `tool_result`, `context`, `session_before_compact`, `agent_before_settle` 등)과 `pi.registerTool(...)`로 직접 짜거나 Pi 패키지로 붙인다.
- **반면 MCP CodeMode는 네이티브 1급 시민**: `@earendil-works/pi-codemode`(`quickjs-wasi`)와 `@earendil-works/pi-mcp`가 기본 통합되어 있으며, MCP 툴의 **기본 노출 모드가 `codemode`**다. 즉 앤트로픽 7편(*Code execution with MCP*)의 패턴이 코어 생태계에 가장 깔끔하게 녹아 있다. 또한 장기 내구성 실행은 별도 패키지 `@earendil-works/pi-durable`*(Experimental)*과 원격 실행 데몬 `@earendil-works/pi-env`로 분리돼 있다.

---

## 3. 앤트로픽 20편 핵심 구성요소별 1:1 매핑 비교표 (`[1차 소스 기반]`)

> 범례: **내장(Out-of-the-box)** = 기본 제공·설정으로 즉시 사용 / **확장·조합(Extension/Partner)** = 공식 확장·파트너 패키지로 구성 / **직접 구축(Custom)** = 프레임워크 훅·프로토콜 위에 직접 설계 필요

| # | 앤트로픽 원문 구성요소 (대응 아티클) | LangChain Deep Agents (`langchain-ai/deepagents`) | Pi Agent (`earendil-works/pi`) | 구현성·적합성 비교 |
|---|---|---|---|---|
| 1 | **에이전트 루프 & 워크플로 라우팅** (1편) | **[내장]** `create_deep_agent()` → LangGraph `CompiledStateGraph`; 커스텀 워크플로·라우팅은 임의 `CompiledStateGraph`를 `CompiledSubAgent`로 삽입 가능 | **[내장/직접]** `createAgentSession()` 단일 루프(`steer`/`followUp`/`abort`, 툴 기본 병렬·파일별 직렬화). 고정 워크플로/라우팅은 TS 코드 또는 `input`/`before_agent_start` 훅으로 직접 작성 | 복잡한 그래프 워크플로는 Deep Agents(LangGraph)가 유리; 단순 루프의 투명성·디버깅은 Pi가 유리 |
| 2 | **멀티에이전트 & 서브에이전트 위임** (2편) | **[내장]** `SubAgentMiddleware` (`task` 도구): 기본 `general-purpose` + 선언적 `SubAgent`(`mode="isolated"` 기본, `mode="fork"` Beta 캐시 프리픽스 공유) + `CompiledSubAgent` + 원격 `AsyncSubAgentMiddleware` | **[확장]** 코어 비내장. `examples/extensions/subagent/`(`pi.registerTool` + `pi.exec` + `pi.appendUsage`) 또는 `pi-durable`의 `tx.createConversation({ ownership })` 패턴으로 직접 조합 | Deep Agents가 압도적 내장 지원(특히 `fork` 캐시 공유·상태 필터링). Pi는 원리를 직접 짜며 배우기 좋음 |
| 3 | **컨텍스트 압축(Compaction) & 이력 보존** (3편) | **[내장]** `SummarizationMiddleware`: 모델 프로파일 기반 자동 트리거(`0.85`/`0.10`), 사전 tool-arg 절단, `reuse_agent_prompt=True` 캐시 공유 요약, 비파괴적 `_summarization_event` + `<artifacts_root>/conversation_history/{id}.md` 오프로드, `compact_conversation` 도구, `_clip_overflow_tail` | **[내장]** `SessionManager` 트리 JSONL + 자동/수동(`/compact`) compaction(`reserveTokens: 16384`, `keepRecentTokens: 20000`, 모델별 `modelOverrides`), 툴 결과 경계 절단 금지, `readFiles`/`modifiedFiles` 추적, `/tree` 브랜치 요약, `session_before_compact` 훅; `pi-durable`은 `backgroundTokens: 32768` 선제 백그라운드 압축 지원 | 양쪽 모두 최상급. Deep Agents는 대용량 툴 결과·미디어 오프로드와 캐시 공유 요약이 강점; Pi는 트리 분기/포크 및 백그라운드 압축(`pi-durable`)이 강점 |
| 4 | **영구 메모리 & 정적 컨텍스트 (`AGENTS.md`)** (3편) | **[내장]** `MemoryMiddleware`(`AGENTS.md`, `add_cache_control=True`) + `StoreBackend`(LangGraph `BaseStore` 영구 저장) + `CompositeBackend` 경로 라우팅 | **[내장]** `AGENTS.override.md`/`AGENTS.md`/`CLAUDE.md` 자동 로드 + `codemode`의 `store()`/`load()` 브랜치별 영속화 + `pi-durable`의 타입드 `defineDoc` / SQLite·DO 스토리지 | Deep Agents는 경로별 메모리·스토어 라우팅이 정교; Pi는 로컬 컨텍스트 파일과 `pi-durable` 문서 스토어가 간결 |
| 5 | **점진적 공개 스킬 (`SKILL.md` / `agentskills.io`)** (8편) | **[내장]** `SkillsMiddleware`: `agentskills.io` 표준, 메타데이터만 프롬프트 노출, `read_file` 온디맨드 로드, `pinned_skills`, **`metadata.include_tools` + `SkillToolResolver`**로 스킬 읽을 때만 연동 도구 동적 공개 | **[내장]** `agentskills.io` 표준(`.agents/skills/` 등 상위 탐색), 이름·설명·경로만 프롬프트 노출, 온디맨드 읽기 + `/skill:name` 강제 호출 *(참고: `allowed-tools`는 파싱 후 무시)* | 양쪽 모두 표준 준수. Deep Agents는 스킬 연동 도구 공개(`include_tools`)까지 지원해 한 수 위 |
| 6 | **동적 도구 검색 & 캐시 보존 공개 (`defer_loading`)** (6편) | **[내장]** `_tool_disclosure.py` (`ToolDisclosure`, `DEFER_LOADING = "defer_loading"`): Anthropic `tool_addition` / OpenAI `additional_tools` 인라인 블록 삽입으로 **프롬프트 캐시 프리픽스 보존** + 루트 `oneOf`/`anyOf`/`allOf` 스키마 사전 차단 | **[내장 확장]** `builtin:tool_search` (`exposure: "deferred"` → 검색 매칭 시 트랜스크립트 기록 + 다음 요청 로드) 및 `codemode` 내 BM25 `searchTools()` / `api()` | Deep Agents는 프로바이더 네이티브 인라인 도구 공개로 캐시 보존; Pi는 `codemode`+`api()`로 아예 선언 목록 자체를 비워 캐시 보존 |
| 7 | **MCP 코드 실행 (150K→2K 토큰 패턴)** (6·7편) | **[확장/파트너]** `langchain-quickjs`(`libs/partners/quickjs`, REPL/PTC/FS shim) + `fastmcp`/`langchain[mcp]` 조합. 코어 `deepagents` 기본 미들웨어에는 미포함(`deepagents[quickjs]` extra 또는 `deepagents-code` 기본 포함) | **[내장 확장]** `@earendil-works/pi-codemode` (`quickjs-wasi`, 256MB VM, `tools.*`/`models.*`/`api()`/`store()`) + `@earendil-works/pi-mcp`(**기본 `exposure: "codemode"`**, 1줄 네임스페이스 요약, 20KB 초과 결과도 스크립트에 원본 전달 후 필터링) | **Pi Agent의 결정적 강점**. 7편 패턴이 별도 배선 없이 기본값으로 작동 |
| 8 | **장기 실행 하네스 & 외부 상태 영속성** (9편) | **[내장/조합]** LangGraph `checkpointer`(SQLite 등) + `DeltaChannel` O(N) 스냅샷 + `FilesystemBackend`/`CompositeBackend`로 `feature_list.json`·`progress.txt` 관리 | **[내장/확장]** `SessionManager` 트리 JSONL + `pi-durable`*(Experimental)*의 단일 원자적 `commit(tx)`, 단계별 체크포인트 `defineTask`, `sleepUntil`/`defineSignal` 파킹, `restartLimit`, SQLite/JSONL/Cloudflare DO 백엔드 | 프로덕션 안정성은 LangGraph checkpointer가 우위; 장기 sleep/signal/원자적 커밋 추상화는 `pi-durable`이 매우 현대적이나 Experimental |
| 9 | **플래너–빌더–평가자 (GAN식 적대적 루프)** (10편) | **[내장]** **`RubricMiddleware`**: 종료 직전(`after_agent`) 별도 Grader 서브에이전트 자동 호출 → `satisfied`/`needs_revision`/`failed` 구조화 판정 → 누락 기준 커버리지 검증 → `jump_to="model"` 재루프 (`max_iterations=3`) | **[직접 구축]** 코어 비내장. `plan-mode` 확장 + `agent_before_settle` 또는 `turn_end` 훅에서 별도 평가 세션/모델(`models.classify` 또는 서브에이전트)을 호출해 피드백을 `followUp()`/`steer()`로 주입해야 함 | **Deep Agents의 결정적 강점**. `RubricMiddleware`가 10편의 핵심 패턴을 제품 수준으로 구현 완료 |
| 10 | **Brain–Hands–Session 3분리 (메타-하네스)** (11편) | **[내장/파트너]** 그래프(Brain) + Checkpointer/Store(Session) + `SandboxBackendProtocol`(Hands: `State`/`Filesystem`/`LocalShell`/`LangSmithSandbox`/`Daytona`/`Modal`/`Runloop`/`Vercel`/`AgentCore`/`OpenShell`) 교체 가능 | **[확장/패키지]** `pi-durable`(원자적 Session + 무상태에 가까운 Task 재개) + `ExecutionEnv` 추상화 + **`@earendil-works/pi-env`**(소형 Rust 데몬 `pi-env` + SSH/릴레이 `RemoteExecutionEnv` + 영속 PTY `openTerminal`) | 클라우드 매니지드 샌드박스 생태계는 Deep Agents가 풍부; SSH·원격 머신 경량 분리는 Pi의 `pi-env` Rust 데몬이 매우 깔끔 |
| 11 | **평가 하네스 (`pass@k`/`pass^k`, 컨테이너 격리)** (12·17편) | **[내장/생태계]** `libs/evals` (`deepagents-evals`, `Harbor` 통합, `harbor-langsmith`, `openevals`, `tau2-airline`/`memory-agent-bench` 등) + **LangSmith** 1급 트레이싱·온라인/오프라인 eval | **[내장/경량]** `packages/evals`: `vitest-evals` 기반 Docker 격리(`with_docs` vs `without_docs` A/B lift, 비특권 UID 강등으로 채점 코드 격리, `codemode-tools.eval.ts`), `@earendil-works/pi-telemetry` | 엔터프라이즈 규모 eval·벤치마크·트레이싱 UI는 Deep Agents+LangSmith/Harbor가 강력; 로컬/CI 코드 중심 단위 eval은 Pi의 `vitest-evals`가 가볍고 투명 |
| 12 | **OS / 컨테이너 / VM 격리 & 자격증명 보호** (13·15·16편) | **[파트너/경계 위임]** *"trust the LLM"* 모델. 도구/샌드박스 계층에서 격리 강제(`Modal`/`Daytona`/`Runloop`/`Vercel`/`OpenShell`/`LangSmithSandbox`/`QuickJS`) | **[외부 격리 위임]** 내장 샌드박스 없음 명시. 공식 4패턴 문서화: Plain Docker, **Docker Sandboxes(`sbx`)**(호스트 키 유지 + 프록시 치환), **NVIDIA OpenShell**, **Gondolin**(QEMU 로컬 Linux micro-VM) | 양쪽 모두 모델 자기검열에 의존하지 않는 점은 앤트로픽 15편과 일치. 로컬 개발자용 격리 가이드는 Pi(`sbx`/Gondolin)가 실용적이고, 클라우드 원격 샌드박스 통합은 Deep Agents가 풍부 |
| 13 | **권한 승인 게이트 (HITL / Auto Mode 분류기)** (13·14편) | **[내장 + 커스텀]** `FilesystemPermission`(`allow`/`deny`/`interrupt`, first-match-wins) + `HumanInTheLoopMiddleware`(`interrupt_on`). Auto Mode식 2단계 `reasoning-blind` 분류기는 커스텀 `AgentMiddleware`(`wrap_tool_call`)로 추가 가능 | **[확장 직접 구축]** 내장 승인 게이트 없음(프로젝트 리소스 로드만 `Project Trust`로 게이트). 대신 **`tool_call` 이벤트 훅**이 인자 검사·변조·`{ block: true, reason }` 차단을 지원해 Auto Mode식 2단계 분류기·`deny-and-continue`를 매우 간결하게 구현 가능 | 내장 HITL 승인 흐름은 Deep Agents가 즉시 사용 가능; Auto Mode식 커스텀 2단계 `reasoning-blind` 분류기 실험은 Pi의 `tool_call` 훅이 직관적 |
| 14 | **모델별 하네스 튜닝 & Ablation** (10편) | **[내장]** `profiles/harness/` (`_anthropic_opus_4_7.py`, `_anthropic_sonnet_4_6.py`, `_openai_codex.py` 등): 프롬프트·도구 설명·`extra_middleware`·`excluded_middleware`·`excluded_tools` 선언적 관리 | **[부분 내장]** `compaction.modelOverrides["provider/modelId"]`, `pi-ai` 모델 카탈로그, 확장 내부 조건 분기로 직접 관리 | 모델 세대별 스캐폴딩 on/off(ablation) 체계는 Deep Agents `HarnessProfile`이 명시적 구조 제공 |
| 15 | **병렬 운영 & 관측성 (트레이싱/텔레메트리)** (18·19·20편) | **[내장]** LangSmith 자동 태깅(`ls_integration`, `ls_agent_type="subagent"`, `lc_subagent_tool_call_id`), 스트리밍 이벤트(`rubric_evaluation_*`), ACP 서버(`libs/acp`) | **[내장]** JSONL 이벤트 스트림(`--mode json`), RPC(`--mode rpc`), `@earendil-works/pi-telemetry`(벤더 중립 OTel 스타일 계약), `pi-durable` `watchTaskGraph()` | 즉시 쓸 수 있는 대시보드·트레이스 분석은 LangSmith 연동 Deep Agents가 우위; 벤더 락인 없는 자체 관측은 Pi가 유리 |

---

## 4. 소스에서 직접 확인된 구조적 장단점 및 실제 한계

### 4.1 LangChain Deep Agents
- **강점**:
  - 앤트로픽 20편의 난도 높은 하네스 패턴(`SubAgentMiddleware` isolated+fork, `RubricMiddleware`, `SkillsMiddleware` + `include_tools`, `_tool_disclosure.py` 캐시 보존 인라인 공개, `SummarizationMiddleware` 오프로드, `HarnessProfile` ablation, `Harbor`/`LangSmith` eval)이 **이미 프로덕션 코드로 구현**되어 있다.
  - Python(`0.7.53`)과 JS/TS(`1.17.3`) 양쪽 공식 SDK가 있으며, 클라우드 샌드박스 파트너(`Daytona`, `Modal`, `Runloop`, `Vercel`, `OpenShell`, `AgentCore`, `QuickJS`, `LangSmith`) 선택지가 넓다.
- **소스에서 확인된 한계·주의사항**:
  1. **필수 미들웨어 제거 불가**: `FilesystemMiddleware`와 `SubAgentMiddleware`는 `_REQUIRED_MIDDLEWARE`로 보호되어 `excluded_middleware`로 제거하면 `ValueError`가 발생한다(최소 코어 실험 시 제약).
  2. **권한 규칙의 적용 범위 공백**: `FilesystemPermission`은 내장 파일 도구 레벨에서만 작동하며, 백엔드를 직접 호출하는 코드에는 적용되지 않는다.
  3. **Python 3.14 버전 고정 주의**: 코어 `deepagents`는 Python `3.11+`이지만, `deepagents-code`와 `deepagents-evals`는 `requires-python = ">=3.14,<3.15"`로 강하게 고정돼 있다(로컬 환경 버전 확인 필수).
  4. **기능별 비대칭 제약**: `CompiledSubAgent`와 `AsyncSubAgent`는 최상위 `interrupt_on`·`state_schema`를 상속하지 않으며, `AsyncSubAgent`는 현재 LangSmith deployments에 결합돼 있다. `mode="fork"`는 Beta(자체 `skills` 금지, 재귀 위임 차단).
  5. **추상화 깊이**: LangChain + LangGraph + Deep Agents 3계층 위에서 동작하므로, 학습자가 "밑단에서 정확히 어떤 API 페이로드가 나가는지" 보려면 미들웨어 소스를 깊이 추적해야 한다(앤트로픽 1편이 경고한 프레임워크 추상화 트레이드오프).

### 4.2 Pi Agent (`earendil-works/pi`)
- **강점**:
  - **MCP CodeMode의 모범 구현**: `@earendil-works/pi-codemode`(`quickjs-wasi`) + `@earendil-works/pi-mcp`가 기본값으로 연결돼, 앤트로픽 7편의 "MCP 스키마 미선언 + 코드 실행 필터링 + 프롬프트 캐시 보존"을 가장 순수한 형태로 실행·측정할 수 있다.
  - **투명하고 해킹 가능한 최소 코어**: `jiti` 무컴파일 TypeScript 확장과 세밀한 라이프사이클 훅(`tool_call`, `tool_result`, `context_with_system`, `before_provider_request`, `session_before_compact`) 덕분에, 서브에이전트·Plan Mode·Auto Mode 분류기·Evaluator 루프를 **100~200줄의 투명한 코드로 직접 조립**하며 하네스 원리를 체화할 수 있다.
  - **트리 구조 JSONL 세션 & 공급망 보안**: 브랜치/포크·컨텍스트 탐색이 직관적이고, `--ignore-scripts`, `min-release-age=2`, 정확한 버전 핀 등 공급망 보안 규율이 매우 철저하다.
- **소스에서 확인된 한계·주의사항**:
  1. **핵심 오케스트레이션 기능 비내장**: 서브에이전트, Plan Mode, Evaluator 루프, 내장 권한 승인 게이트를 모두 확장으로 직접 구축·유지보수해야 한다.
  2. **`pi-durable`의 Experimental 지위**: 장기 실행의 핵심인 `@earendil-works/pi-durable`은 공식적으로 **Experimental**이며 릴리스 간 예고 없는 API 변경 가능성 및 단일 라이터(single-writer, 크로스-프로세스 락 없음) 제약을 명시한다.
  3. **보안·프로토콜 세부 제약**: 내장 샌드박스 없음; `Project Trust`는 `AGENTS.md`/`CLAUDE.md` 로드나 `sessionDir` 초기 조회를 막지 못함; Gondolin 확장은 호스트 환경변수를 micro-VM에 상속함; `SKILL.md`의 `allowed-tools`는 무시됨; `pi-mcp`는 레거시 SSE·MCP Apps(`ui://`)·`2026-07-28` elicitation/sampling을 미지원.
  4. **런타임 제약**: Node.js `>=22.19.0` 필수(Gondolin 사용 시 `>=23.6` + QEMU). Python AI/데이터 생태계와 직접 결합하려면 RPC/subprocess 브리지가 필요하다.

---

## 5. 증명된 사실 vs 미검증 가설 구분 (`[판단 근거 투명화]`)

| 구분 | 항목 | 근거 또는 2단계 실측 검증 계획 |
|---|---|---|
| **`[증명된 사실]`** | Deep Agents `0.7.53`은 `SubAgentMiddleware`(isolated/fork), `RubricMiddleware`, `SkillsMiddleware`(`include_tools`), `_tool_disclosure.py`(캐시 보존), `SummarizationMiddleware`, `HarnessProfile`을 코어에 내장하고 있다 | `langchain-ai/deepagents` `main` 브랜치 Python 소스 직접 열람 확인 (`2026-12-15`) |
| **`[증명된 사실]`** | Pi Agent `1.10.0`은 `pi-codemode`(`quickjs-wasi`) + `pi-mcp`(기본 `codemode` 노출)를 네이티브 통합하고 있으나, 서브에이전트·Plan Mode·내장 권한 시스템은 의도적으로 제외하고 확장 API로 위임한다 | `earendil-works/pi` `main` 브랜치 `package.json` 및 공식 `docs/*.md` 직접 열람 확인 (`2026-12-15`) |
| **`[미검증 가설]`** | 동일 30+ MCP 도구 워크로드에서 Pi `pi-codemode`와 Deep Agents `langchain-quickjs` 간 실제 토큰 절감률·캐시 히트율·실행 지연 격차가 유의미하게 발생할 것이다 | 2단계 Lab 2에서 동일 테스트 스위트와 동일 LLM으로 직접 측정해 검증 필요 |
| **`[미검증 가설]`** | 강의 학습자가 "하네스 설계 안목"을 키우는 데 있어, Deep Agents의 내장 미들웨어를 교체/ablation하는 방식보다 Pi의 최소 코어 위에서 확장 4종을 직접 짜는 방식이 개념 체화 속도가 더 빠를 수 있다(반면 완성형 멀티에이전트·평가자 구축 시간은 Deep Agents가 더 짧을 것이다) | 실제 강의 파일럿 및 Lab 1~4 구현량·디버깅 복잡도 비교로 확인 필요 |
| **`[미검증 가설]`** | `@earendil-works/pi-durable`이 수 시간 장기 실행·다중 서브에이전트 복구 시나리오에서 LangGraph `checkpointer` 대비 동등한 운영 안정성을 보일지 아직 증명되지 않았다 | `pi-durable` 공식 문서가 `Experimental` 및 API 변경 가능성을 명시; 2단계 채택 시 크래시 복구 테스트로 직접 검증 필요 |

---

## 6. 추천 선택지와 의사결정 근거

단순히 "둘 다 좋다"고 뭉뚱그리지 않고, 본 프로젝트의 목표(**한국어 심층 강의 + 앤트로픽 20편 핵심 패턴의 실제 동작 구축**)에 맞춰 **2가지 명확한 메인 선택지**와 **1가지 실용 절충안**을 제시한다.

### ✅ 선택지 A (1순위 추천 — "20편 전 챕터 실전 커버 & 프로덕션 패턴 속도" 우선): **LangChain Deep Agents (Python)**
- **추천 근거**:
  1. **원문 커버리지 밀도가 가장 높다**: 강의 Module 1~4의 핵심 난제인 **서브에이전트(`isolated`/`fork`) + 적대적 평가자(`RubricMiddleware`) + `SKILL.md` 도구 공개 + 캐시 보존 `defer_loading` + 모델별 하네스 Ablation(`HarnessProfile`) + HITL/권한 + Harbor/LangSmith Eval**이 모두 공식 1급 프리미티브로 매핑된다.
  2. **강의 초점 유지**: 배관 코드(서브에이전트 프로세스 관리, 루브릭 재루프, 요약 오프로드)를 바닥부터 짜느라 시간을 소진하는 대신, **미들웨어 교체·ablation 실험·트랜스크립트/Eval 측정**이라는 본질적인 "안목 훈련"에 집중할 수 있다.
  3. **주의할 보완점**: (a) 추상화 은닉 문제를 막기 위해 Lab마다 실제 전송되는 요청/토큰/캐시 히트를 로깅·해부하는 계측을 반드시 붙이고, (b) `deepagents-code`/`evals`의 Python 3.14 제약에 걸리지 않도록 코어 `deepagents`(Python 3.11+) + `langchain-quickjs` + 자체 경량 eval 러너(`pytest`)로 프로젝트 의존성을 깔끔히 유지한다.

### ✅ 선택지 B (강력한 대안 — "바닥부터 하네스를 해체·조립하는 극대화된 안목 & MCP CodeMode/TS" 우선): **Pi Agent (`@earendil-works/pi-*`, TypeScript)**
- **추천 근거**:
  1. **앤트로픽 1편 + 7편 철학에 가장 충실**: 프레임워크의 숨겨진 추상화를 거부하고(1편), MCP를 기본 `codemode` 코드 실행으로 처리해 토큰을 극적으로 줄이는 구조(7편)가 코어에 그대로 들어 있다.
  2. **"직접 만들어 봐야 안목이 생긴다"에 최적**: 서브에이전트, Plan Mode, `tool_call` 기반 2단계 `reasoning-blind` Auto Mode 분류기, `agent_before_settle` 기반 Evaluator 루프를 각각 100~200줄의 투명한 TypeScript 확장으로 직접 구현하므로, 학습자가 하네스의 모든 나사와 볼트를 완벽히 이해하게 된다.
  3. **주의할 보완점**: `pi-durable`이 Experimental이므로 Phase 2 1차 구축은 안정적인 `@earendil-works/pi-coding-agent` SDK + 트리 JSONL `SessionManager` + `@earendil-works/pi-codemode`/`pi-mcp` + Docker/`sbx` 격리를 메인으로 두고, `pi-durable`·`pi-env`는 심화 확장 모듈로 분리하는 것이 안전하다.

### 💡 선택지 C (강의·구축 시너지 절충안)
- **메인 구축**: **선택지 A(Deep Agents)** 또는 **선택지 B(Pi Agent)** 중 **단 1개**만 선택해 끝까지 일관되게 구축한다(양쪽을 다 만들면 유지보수가 분산되고 양산형 예제로 흐른다).
- **비교 레퍼런스**: 강의 Module 2(MCP CodeMode)와 Module 3(`RubricMiddleware` vs 확장 훅)에서 반대쪽 프레임워크의 핵심 코드 1개 파일만 대조 자료로 인용해 학습자의 비교 안목을 극대화한다.

> **2단계 착수 전 결정 포인트**: 사용자가 **"20편 전 범위 프로덕션 하네스 패턴 신속 구축 + Python/LangSmith 생태계"(선택지 A)**와 **"최소 코어 위 투명한 확장 직접 조립 + 네이티브 MCP CodeMode + TypeScript 생태계"(선택지 B)** 중 어느 축을 메인으로 확정할지 결정하면 즉시 Phase 2 구현에 착수한다.

---

## 7. 실제 구현 시 디렉터리·모듈 구조안 (Phase 2 설계)

### 7.1 선택지 A 확정 시 구조안: LangChain Deep Agents (Python `uv`)
```text
/Users/sungwoon/ai-projects/anthropic-agent-harness-lab/
├── docs/
│   ├── 01-source-analysis.md
│   ├── 02-lecture-curriculum.md
│   └── 03-framework-comparison.md
├── pyproject.toml                       # uv 프로젝트 (Python >=3.11, deepagents, langchain-quickjs, fastmcp, pytest)
├── skills/                              # Lab 1: Agent Skills 표준 (SKILL.md + scripts/ + references/)
│   ├── repo-audit/SKILL.md
│   └── eval-triage/SKILL.md
├── memory/
│   └── AGENTS.md                        # MemoryMiddleware 주입용 프로젝트 규율
├── src/harness_lab/
│   ├── __init__.py
│   ├── config.py                        # 모델·프로파일·백엔드(LocalShell / Sandbox) 설정
│   ├── agents/
│   │   ├── main_agent.py                # create_deep_agent 조립 + HarnessProfile ablation 플래그
│   │   └── subagents.py                 # isolated / fork 서브에이전트(Researcher, Implementer) 정의
│   ├── tools/
│   │   ├── concise_tools.py             # Lab 1: ResponseFormat(concise/detailed) + Poka-yoke 도구
│   │   └── mcp_codemode.py              # Lab 2: fastmcp + langchain-quickjs PTC/CodeMode 연동
│   ├── middleware/
│   │   ├── auto_mode_guard.py           # Lab 4: 2단계 reasoning-blind 분류기 + deny-and-continue 미들웨어
│   │   └── telemetry_probe.py           # 요청 토큰·캐시 히트·트랜스크립트 로거
│   └── harness/
│       ├── long_running.py              # Lab 3: Initializer/Coding 세션 이어달리기(feature_list.json, progress.txt)
│       └── evaluator_rubric.py          # Lab 3: RubricMiddleware 기반 적대적 평가자 설정
├── evals/
│   ├── tasks/                           # Lab 4: 20~50개 양·음성 균형 태스크 + reference solution
│   ├── graders.py                       # Code-based(state_check) + LLM-as-judge(차원 분리)
│   └── runner.py                        # pass@k / pass^k 집계 + 리소스 상한(1x vs 3x) 비교 러너
└── sandbox/
    └── Dockerfile                       # Lab 4: OS/컨테이너 격리 및 비특권 실행 환경
```

### 7.2 선택지 B 확정 시 구조안: Pi Agent (`@earendil-works/pi-*`, TypeScript Node 22.19+)
```text
/Users/sungwoon/ai-projects/anthropic-agent-harness-lab/
├── docs/
│   ├── 01-source-analysis.md
│   ├── 02-lecture-curriculum.md
│   └── 03-framework-comparison.md
├── package.json                         # ESM, Node >=22.19, @earendil-works/pi-{coding-agent,codemode,mcp,telemetry}
├── tsconfig.json
├── .pi/
│   ├── settings.json                    # compaction.modelOverrides, codemode 설정
│   ├── mcp.json                         # Lab 2: 기본 exposure="codemode" MCP 서버 매니페스트
│   └── extensions/
│       ├── 01-concise-tools.ts          # Lab 1: ResponseFormat + Poka-yoke 커스텀 툴
│       ├── 02-subagent-orchestrator.ts  # Lab 3: pi.registerTool + 하위 세션 스폰 + appendUsage
│       ├── 03-plan-and-evaluator.ts     # Lab 3: Plan Mode + agent_before_settle 적대적 Evaluator 루프
│       └── 04-auto-mode-classifier.ts   # Lab 4: tool_call 훅 기반 2단계 reasoning-blind 분류기 + deny-and-continue
├── .agents/skills/                      # Lab 1: Agent Skills 표준 (SKILL.md + scripts/)
│   ├── repo-audit/SKILL.md
│   └── eval-triage/SKILL.md
├── AGENTS.md                            # Pi 자동 로드 컨텍스트 규율
├── src/
│   ├── runner.ts                        # createAgentSession + SessionManager(트리 JSONL) SDK 진입점
│   ├── long-running.ts                  # Lab 3: Initializer/Coding 루프(feature_list.json, progress.txt)
│   └── durable-spike.ts                 # (심화) @earendil-works/pi-durable + @earendil-works/pi-env 분리 실험
├── evals/
│   ├── tasks/                           # Lab 4: 20~50개 양·음성 균형 태스크
│   ├── harness.eval.ts                  # vitest-evals 기반 pass@k / pass^k + codemode vs direct 토큰 비교
│   └── judges.ts                        # state_check + StructuredOutputJudge
└── sandbox/
    ├── Dockerfile                       # Plain Docker 격리 실행
    └── sbx-config.md                    # Docker Sandboxes(sbx) / Gondolin micro-VM 실행 가이드
```
