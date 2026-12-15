# Pi Agent MCP-as-Code 비교 레퍼런스 (`절충안 C`)

> **목적**: `docs/03-framework-comparison.md` 6절 **선택지 C(강의·구축 시너지 절충안)**에 따라, 본 프로젝트의 메인 구현은 **LangChain Deep Agents (Python)**로 일관되게 구축하되, Pi Agent(`earendil-works/pi` `1.10.0`)의 결정적 강점인 **네이티브 MCP-as-Code(`@earendil-works/pi-codemode` + `@earendil-works/pi-mcp`)**와 **`tool_call` 훅 기반 안전 분류기**를 독립 비교 예제로 수록한다.

## 왜 이 디렉터리를 별도로 두는가

앤트로픽 7편(*Code execution with MCP*)은 MCP 서버 5개 이상을 직접 선언할 때 발생하는 `150K → 2K` 토큰(`-98.7%`) 절감과 중간 결과 필터링·PII 토큰화 패턴을 핵심 아키텍처로 제시한다.

| 비교 축 | 본 프로젝트 메인: LangChain Deep Agents (`0.7.53`) | 비교 레퍼런스: Pi Agent (`1.10.0`) |
|---|---|---|
| **MCP 도구 노출 기본값** | `SkillsMiddleware`(`include_tools`) + `_tool_disclosure.py`(`defer_loading`) 또는 파트너 `langchain-quickjs` 별도 조합 | `@earendil-works/pi-mcp`의 **기본 `exposure: "codemode"`** + `@earendil-works/pi-codemode`(`quickjs-wasi` 256MB VM) |
| **프롬프트 캐시 프리픽스 보존** | Anthropic `tool_addition` / OpenAI `additional_tools` 인라인 블록 삽입 | 도구 선언 목록 자체를 `codemode` 단일 도구로 고정하고 내부에서 `searchTools()` / `api()` 호출 |
| **대용량 결과(>20KB) 처리** | Lab 2의 `filter_large_telemetry_dataset`처럼 코드 실행 도구/서브에이전트에서 필터링 | `pi-mcp`가 20KB 초과 결과도 `codemode` 스크립트에는 원본 그대로 전달하고, 스크립트가 필터링한 소형 `stdout`만 모델에 반환 |
| **안전 분류기 훅** | `AgentMiddleware.wrap_tool_call` (`src/harness_lab/middleware/auto_mode_guard.py`) | `pi.on("tool_call", ...)`에서 `{ block: true, reason }` 반환 (`auto-mode-extension.ts`) |
| **주의·트레이드오프** | 추상화 깊이(LangChain+LangGraph+DeepAgents), `FilesystemMiddleware`/`SubAgentMiddleware` 제거 불가 | Node `>=22.19.0` 요구, 서브에이전트/Rubric 평가자/권한 승인 비내장, `pi-durable` Experimental |

## 파일 구성
- `pi-mcp-config.json`: `@earendil-works/pi-mcp`의 기본 `exposure: "codemode"` 서버 매니페스트 예제
- `codemode-workflow.ts`: `quickjs-wasi` 샌드박스 안에서 `searchTools()` + `api()` + 대용량 필터링 + PII 토큰화 + `store()`를 조합하는 코드 실행 워크플로 예제
- `auto-mode-extension.ts`: Deep Agents `AutoModeGuardMiddleware`와 1:1 대조되는 Pi `ExtensionAPI` `tool_call` 훅 예제

> **검증 범위 명시**: 본 디렉터리의 `.ts`/`.json` 파일은 `@earendil-works/pi-*` (`1.10.0`) 공식 문서(`docs/codemode.md`, `docs/mcp.md`, `docs/extensions.md`)를 근거로 작성한 **독립 비교 레퍼런스 코드**이며, 본 Python `.venv`에서 Node/Pi 런타임 실행은 수행하지 않는다. 동일 30+ MCP 워크로드에서 Deep Agents(`langchain-quickjs`)와 Pi(`pi-codemode`)의 실측 토큰·지연 차이는 `docs/04-build-and-verification.md`의 `[가설]` 항목으로 분리 기록한다.
