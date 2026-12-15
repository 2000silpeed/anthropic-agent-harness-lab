# Module 2. Agent-Computer Interface(ACI): 도구, 동적 검색, MCP 코드 실행, 스킬

> **대응 원문**: Chapter 2 전 4편 + 1편 Appendix 2(ACI)  
> - 1편 Appendix 2: *Building effective agents — Agent-Computer Interface* (`2024-12-19`, `https://www.anthropic.com/research/building-effective-agents`)  
> - 5편: *Writing effective tools for agents — with agents* (`2025-09-11`, `https://www.anthropic.com/research/writing-tools-for-agents`)  
> - 6편: *Introducing advanced tool use on the Claude Developer Platform* (`2025-11-24`, `https://www.anthropic.com/research/advanced-tool-use`)  
> - 7편: *Code execution with MCP: Building more efficient agents* (`2025-11-04`, `https://www.anthropic.com/research/code-execution-with-mcp`)  
> - 8편: *Equipping agents for the real world with Agent Skills* (`2025-10-16` / `2025-12-18` 오픈 표준, `https://www.anthropic.com/research/equipping-agents-for-the-real-world-with-agent-skills`)  
> **학습 목표**: 에이전트 도구를 REST API 래퍼가 아닌 **ACI(계약)**로 재설계하고, 도구 규모와 데이터 크기에 따라 **`Tool Search`(`defer_loading`) · `PTC` · `MCP-as-Code` · `SKILL.md`**를 전략적으로 조합하며, **LangChain Deep Agents**와 **Pi Agent**의 MCP-as-Code 구현 철학을 코드 수준으로 대조한다.

---

## 1. Naive 접근 실패 지점

현장에서 MCP 서버와 API 도구를 붙일 때 가장 흔히 터지는 3가지 순진한(Naive) 실패다.

1. **"기존 사내 REST API 엔드포인트 100개를 그대로 MCP 도구 100개로 감싸서 넘기자"**:
   - **정의 폭증**: MCP 서버 5개(58개 도구: GitHub 26K, Slack 21K, Sentry 3K, Grafana 3K, Splunk 2K)만 연결해도 사용자가 첫 마디를 꺼내기도 전에 **`~55K 토큰`**이 사라진다. Jira(`~17K`) 등 몇 개만 더 붙으면 `100K+`를 넘고, 앤트로픽 내부에서는 최대 **`134K 토큰`**까지 선행 소비되는 사례가 관측되었다(6편, `[원문 확인]`).
   - **선택 모호성**: `list_users`, `list_channels`, `get_user_by_uuid`처럼 잘게 쪼개진 도구가 50개 넘으면 모델이 비슷한 도구를 헷갈려 오호출한다(5편, `[원문 확인]`).
2. **"도구 실행 결과를 필터링 없이 통째로 모델 컨텍스트에 돌려주자"**:
   - 2시간짜리 영업 회의록을 Google Drive에서 읽어 Salesforce에 넣을 때, 원문을 직접 도구 결과로 반환하고 다시 도구 인자로 복사하면 **추가 `50,000 토큰`**이 컨텍스트를 두 번 통과하며 복사 오류까지 발생한다(7편, `[원문 확인]`). 10,000행 스프레드시트에서 5행만 필요한데 10,000행 전체를 컨텍스트에 밀어 넣는 것도 같은 재앙이다(7편, `[원문 확인]`).
3. **"도메인 지식·규칙·스크립트 안내를 전부 시스템 프롬프트에 박아 넣자"**:
   - 작업 유형이 20개만 넘어가도 시스템 프롬프트가 수만 토큰으로 비대해지고, 현재 작업과 무관한 PDF 처리 규칙이나 SQL 가이드가 `Context Rot`을 가속한다(3·8편, `[원문 확인]`).

---

## 2. 앤트로픽 원문 근거와 작동 메커니즘

### 2.1 ACI와 도구 설계 5원칙 (1편 Appendix 2 + 5편, `[원문 확인]`)

앤트로픽 5편(*Writing effective tools for agents — with agents*)은 도구를 **"결정론적 시스템 ↔ 비결정론적 에이전트 간의 계약"**으로 정의한다. HCI(인간-컴퓨터 상호작용)에 투자하는 만큼 **ACI(Agent-Computer Interface)**에 투자해야 한다(1편 Appendix 2).

1. **워크플로우 단위 도구 통합(Consolidation)**: `list_users` + `list_events` + `create_event`를 따로 주지 말고 **`schedule_event`**, **`search_contacts`**, **`get_customer_context`**처럼 에이전트의 실제 과업 단위로 묶어 불필요한 중간 탐색 턴을 제거한다.
2. **명확한 Namespacing**: 서비스별(`asana_search`, `jira_search`) 또는 리소스별(`asana_projects_search`)로 경계를 나누되, `prefix` vs `suffix` 우열은 감이 아니라 **모델별 평가**로 확정한다.
3. **고신호 의미 반환 + `ResponseFormat`**: 무의미한 UUID/해시 대신 사람이 읽는 이름·0-indexed ID를 반환하고, 호출자가 상세도를 고를 수 있는 **`ResponseFormat` (`detailed` vs `concise`)** 파라미터를 제공한다.
   - Slack 스레드 응답 실측: `detailed` **`206 tokens`** vs `concise` **`72 tokens`** (약 **⅓ 절감**, `[원문 확인]`).
4. **페이지네이션·필터·절단 + Actionable 에러**: Claude Code의 기본 도구 응답 절단 상한은 **`25,000 tokens`**다(`[원문 확인]`). 스택 트레이스 대신 *"다음 호출에서 어떤 필터나 페이지 파라미터를 쓰면 되는지"* 구체적인 교정 힌트를 에러 메시지에 담는다.
5. **Poka-yoke(실수 원천 차단) & 신입 온보딩 수준 설명**:
   - 1편 Appendix 2의 대표 사례: 에이전트가 디렉터리를 이동한 뒤 상대 경로를 자주 틀리자 아예 파라미터를 **항상 절대 경로(`absolute filepaths`)만 받도록** 강제해 오류를 원천 봉쇄했다(`[원문 확인]`). JSON 안에 코드를 이스케이프해 넣게 하거나 diff 줄 수를 모델이 미리 세게 만드는 포맷 오버헤드도 제거한다.
   - 도구 설명의 정밀화만으로 `Claude Sonnet 3.5`의 `SWE-bench Verified` SOTA 달성 및 웹 검색 쿼리에 `'2025'`가 자동 부착되던 버그를 해소했다(5편, `[원문 확인]`).
   - **3단계 에이전트 협업 개선 루프**: `llms.txt` 기반 Claude Code 프로토타이핑(로컬 MCP / `DXT`) → 현실적 다중 호출 평가 하네스(`interleaved thinking`, held-out test set) → 평가의 **raw transcripts**를 Claude Code에 통째로 붙여넣어 다수 도구 구현과 설명을 일괄 리팩터링한다. *(투명성 고지: 5편 Slack/Asana 비교 이미지 차트의 내부 % 수치는 HTML 텍스트에 없어 추정하지 않음.)*

### 2.2 대규모 도구 확장 3단 레버: Strategic Layering (6편, `[원문 확인]`)

6편(*Introducing advanced tool use on the Claude Developer Platform*, `betas=["advanced-tool-use-2025-11-20"]`)은 도구가 수십~수천 개로 늘어날 때 **병목의 종류에 맞춰 정확히 1개씩 쌓는 3단 레버**를 제시한다.

| 레버 | 해결하는 병목 | 작동 메커니즘 | 원문 검증 수치 (`[원문 확인]`) | 권장 도입 기준 |
|---|---|---|---|---|
| **1. Tool Search Tool (`defer_loading: true`)** | **도구 정의 토큰 폭증** 및 오선택 | 핵심 3~5개 도구만 상시 로드하고 나머지는 `"defer_loading": true`로 숨김. 내장 `tool_search_tool_regex_20251119`/BM25 또는 커스텀 임베딩 검색으로 필요 시점에만 정의를 확장. 초기 시스템 프롬프트가 고정되므로 **Prompt Caching 보존**. | 50+ MCP 도구 작업 전 소비 `~77K → ~8.7K tokens`(**토큰 85% 절감**, 잔여 컨텍스트 95% 보존); 정확도 `Opus 4` **49% → 74%**, `Opus 4.5` **79.5% → 88.1%** | 도구 정의 **`>10K tokens`** 또는 **`10+ tools`** |
| **2. Programmatic Tool Calling (PTC)** | **중간 데이터 폭증** 및 다단계 추론 왕복 | `code_execution_20250825` + 도구별 `"allowed_callers": ["code_execution_20250825"]` opt-in. 모델이 `asyncio.gather`·루프·필터링 Python 코드를 샌드박스에서 실행하고 중간 결과는 컨텍스트 밖에서 처리해 최종 `stdout`만 모델에 전달(`Claude for Excel` 적용). | 2,000+ 경비 항목 처리 시 컨텍스트 **`200KB → 1KB`**, **19+ inference passes** 제거; 복합 리서치 토큰 `43,588 → 27,297`(**37% 절감**); 정확도 내부 검색 `25.6% → 28.5%`, `GIA` `46.5% → 51.2%` | 대용량 필터링/집계 또는 **`3+` 의존 호출** |
| **3. Tool Use Examples (`input_examples`)** | **복잡 파라미터 포맷·상관관계 오류** | 도구 스키마에 1~5개의 구체적 `"input_examples"` 배열 추가(JSON Schema가 못 담는 날짜 포맷, ID 규약, 파라미터 간 의존 관계 명시). | 복잡 파라미터 정확도 **`72% → 90%`** | 중첩 객체·조건부 필수 파라미터 도구 |

### 2.3 MCP-as-Code Execution: 150,000 → 2,000 토큰의 구조 (7편, `[원문 확인]`)

7편(*Code execution with MCP: Building more efficient agents*)은 MCP 도구를 JSON 선언 목록으로 모델에 던지는 대신 **파일시스템 위의 타입드 코드 API 트리**로 뒤집는다.

1. **파일 트리 기반 점진적 공개**: 연결된 MCP 서버를 `./servers/google-drive/getDocument.ts`, `./servers/salesforce/updateRecord.ts` 같은 코드 파일로 노출한다. 모델은 디렉터리 탐색(또는 `search_tools` + `detail level`)으로 지금 필요한 2개 파일만 읽어 시그니처를 파악한다 → 온디맨드 코드 API 로드만으로 **`150,000 → 2,000 tokens` (`-98.7%`)** 절감(`[원문 확인]`).
2. **실행 환경 내 제어 흐름 & 필터링**: 10,000행 시트에서 필터링해 **5행만** 컨텍스트에 출력하고, `5000ms` 간격 Slack 폴링 같은 `while` 루프를 코드 실행 환경에서 끝내 모델 추론 왕복을 제거한다(`[원문 확인]`).
3. **PII 자동 토큰화/역토큰화 (프라이버시 경계)**: MCP 클라이언트 레이어가 도구 응답의 이메일·전화번호를 `[EMAIL_1]`, `[PHONE_1]`로 마스킹해 모델에 원문을 숨기고, 다음 MCP 호출 시 클라이언트가 역토큰화해 Google Sheets → Salesforce로 직접 전달한다. 민감 데이터가 모델 추론 서버를 통과하지 않는다(`[원문 확인]`).
4. **상태 영속성 & 자가 스킬화**: 중간 결과를 `./workspace/leads.csv`로 남기고, 검증된 재사용 코드를 `./skills/*.ts` + `SKILL.md`로 승격한다.

### 2.4 Agent Skills (`SKILL.md`): 3단계 점진적 공개 (8편, `[원문 확인]`)

8편(*Equipping agents for the real world with Agent Skills*, `agentskills.io` 오픈 표준)은 절차적 지식을 폴더 단위(`SKILL.md` + `reference.md`/`forms.md` + `scripts/`)로 패키징한다.

- **Level 1 (시작 시 상시 로드)**: 설치된 모든 스킬의 YAML frontmatter(`name`, `description`) 메타데이터만 시스템 프롬프트에 넣는다.
- **Level 2 (작업 일치 시 로드)**: 요청과 일치할 때만 에이전트가 파일 읽기/Bash로 `SKILL.md` 본문을 읽는다.
- **Level 3+ (필요 시 세부 로드·실행)**: `reference.md`나 `scripts/extract_pdf_fields.py`처럼 번들된 하위 문서·결정론적 스크립트만 필요 시점에 읽거나 실행한다 → 번들 가능한 지식 규모가 **사실상 무제한(`effectively unbounded`)**이 되며, PDF 파싱·정렬 같은 결정론적 연산을 LLM 토큰 생성 대신 스크립트로 대체해 신뢰성과 비용을 동시에 잡는다(`[원문 확인]`).

### 2.5 프레임워크 집중 비교: MCP-as-Code & 도구 공개 — LangChain Deep Agents vs Pi Agent (`[1차 소스 확인]`)

`03-framework-comparison.md`의 1차 소스 검증에서 가장 극명하게 갈리는 영역이 바로 **MCP-as-Code**다. 두 프레임워크가 앤트로픽 6·7·8편을 어떻게 구현하는지 코드로 나란히 대조해 보자.

| 비교 항목 | LangChain Deep Agents (`0.7.53`, Python) | Pi Agent (`1.10.0`, TypeScript) |
|---|---|---|
| **MCP-as-Code 지위** | **[확장/파트너]** `langchain-quickjs` (`libs/partners/quickjs`, REPL/PTC/FS shim) + `fastmcp`/`langchain[mcp]`를 명시적으로 배선(`deepagents[quickjs]` extra) | **[네이티브 1급 기본값]** `@earendil-works/pi-codemode`(`quickjs-wasi`, 256MB VM) + `@earendil-works/pi-mcp`의 **기본 노출 모드가 `exposure: "codemode"`** |
| **동적 도구 검색 & 캐시 보존** | `_tool_disclosure.py` (`ToolDisclosure`, `DEFER_LOADING`): Anthropic `tool_addition` / OpenAI `additional_tools` 인라인 블록 삽입으로 캐시 프리픽스 보존 + 루트 `oneOf`/`anyOf`/`allOf` 스키마 사전 차단 | `builtin:tool_search` (`exposure: "deferred"`) 또는 `codemode` 내 BM25 `searchTools()`/`api()` — 아예 선언 목록 자체를 비워 캐시 보존 |
| **스킬 연동 도구 공개 (`SKILL.md`)** | `SkillsMiddleware`가 `metadata.include_tools` + `SkillToolResolver`로 **스킬을 읽을 때만 연동 도구를 동적 공개** (`pinned_skills` 지원) | `.agents/skills/` 자동 탐색 + `/skill:name` 호출 지원 *(단, `allowed-tools`는 파싱 후 무시)* |

#### (A) LangChain Deep Agents (메인 실습 프레임워크, Python) — `defer_loading` + `SkillsMiddleware` + `langchain-quickjs` 조합 패턴
```python
# LangChain Deep Agents: 스킬 연동 도구 동적 공개 + QuickJS PTC/CodeMode 결합 패턴
from deepagents import create_deep_agent
from langchain_core.tools import tool

# 1) ResponseFormat + Poka-yoke가 적용된 고신호 도구 (5편)
@tool
def search_tickets(
    query: str,
    response_format: str = "concise",  # "concise" | "detailed"
    limit: int = 10,
) -> str:
    """사내 티켓을 검색한다. 대량 탐색 시 response_format='concise'를 기본 사용하라."""
    # ... 구현부에서 concise(제목·상태·ID) vs detailed(본문·댓글 포함) 분기
    return f"[concise] matched={limit} for query={query}"

# 2) SKILL.md frontmatter에 metadata.include_tools를 선언하면
#    SkillsMiddleware + _tool_disclosure.py가 스킬 읽기 시점에 연동 도구를 캐시 보존 인라인 블록으로 공개
# 3) 대용량 MCP 결과 필터링은 langchain-quickjs REPL 도구와 fastmcp 클라이언트를 연결해 실행 환경에서 필터링
agent = create_deep_agent(
    model="anthropic:claude-sonnet-4-6",
    tools=[search_tickets],  # + QuickJS 실행 도구(deepagents[quickjs]) 연결
    skills=["./skills/"],    # Level 1 메타데이터만 시작 시 로드
)
```

#### (B) Pi Agent (비교 레퍼런스, TypeScript) — 네이티브 `@earendil-works/pi-codemode` + `@earendil-works/pi-mcp`
```json
// .pi/mcp.json — Pi Agent는 MCP 서버의 기본 노출이 exposure: "codemode"
{
  "mcpServers": {
    "github": { "command": "npx", "args": ["-y", "@modelcontextprotocol/server-github"] },
    "slack":  { "command": "npx", "args": ["-y", "@modelcontextprotocol/server-slack"] }
  }
}
```
```ts
// Pi 에이전트가 QuickJS-WASI 샌드박스(256MB VM) 내부에서 직접 실행하는 코드 예시
// 모델 시스템 프롬프트에는 1줄 네임스페이스 요약만 들어가고 58개 스키마는 선언되지 않는다.
const defs = await searchTools("github pull request review");   // BM25 온디맨드 검색
const schema = await api("github.listPullRequests");            // 필요한 1개 시그니처만 조회

// 20KB 초과 대용량 결과도 모델 컨텍스트를 거치지 않고 스크립트 메모리에 원본 전달
const prs = await tools.github.listPullRequests({ owner: "acme", repo: "core", state: "open" });
const stale = prs.filter((p) => p.ageDays > 14).slice(0, 5).map((p) => ({ id: p.number, title: p.title }));

// 모델 컨텍스트로 돌아가는 것은 필터링된 5건 JSON뿐이며, 중간 상태는 브랜치별 영속 store() 가능
await store("stale_prs", stale);
return stale;
```

> **`[가설]` (2단계 실측 검증 대상)**: 동일 30+ MCP 도구 워크로드에서 Pi `pi-codemode`(`quickjs-wasi`)와 Deep Agents `langchain-quickjs` + `_tool_disclosure` 간 실제 토큰 절감률·프롬프트 캐시 히트율·실행 지연 격차가 유의미하게 발생할 것이다(`03-framework-comparison.md` §5). 이는 Module 7 Lab 2에서 동일 테스트 스위트와 동일 LLM으로 직접 실측해야 확정할 수 있다.

---

## 3. 실전 실패 모드와 비용·지연 트레이드오프

### 3.1 원문 포스트모텀 및 실전 실패 모드 (`[원문 확인]`)
1. **소규모 도구에 `Tool Search` 오남용 (6편)**: 도구가 10개 미만(`~2K` 토큰)인데 `defer_loading`을 켜면 절감되는 토큰은 미미하고 매번 도구 검색 왕복 지연만 추가된다.
2. **PTC에 비멱등(Non-idempotent) 도구나 스키마 미문서화 도구 연결 (6편)**: 코드 실행 환경이 반환 JSON 구조를 추측하다 파싱 실패로 재시도 루프를 돌리면, 결제·삭제 같은 비멱등 API가 중복 실행되는 대형 사고가 난다. PTC는 반환 스키마가 명확하고 읽기/멱등성이 보장된 도구에만 opt-in해야 한다.
3. **CoT 자기 보고만 믿고 raw transcript를 안 봄 (5편)**: 모델의 사고 과정 요약만 읽으면 도구의 미세한 파라미터 오용이나 무의미한 재호출이 감춰진다. 반드시 raw transcript를 직접 확인해야 한다.
4. **`SKILL.md`에 모든 참조 문서를 한 파일에 몰아넣기 (8편)**: Level 2로 읽히는 `SKILL.md` 자체가 15,000토큰짜리 거대 문서면 점진적 공개가 무력화된다. 세부 규격은 `reference.md` 등 Level 3 파일로 반드시 쪼개야 한다.
5. **악성 스킬 공급망 침해 (8편)**: `SKILL.md`는 단순 문서가 아니라 에이전트에게 명령·스크립트 실행·외부 네트워크 호출을 지시할 수 있는 **실행 가능한 권한 패키지**다. 신뢰 출처 외 스킬은 코드 의존성과 네트워크 지시를 전수 감사하기 전까지 절대 설치하면 안 된다.

### 3.2 비용·지연·운영 트레이드오프

| 방식 | 토큰 절감 | 지연 변화 | 숨은 운영 비용 |
|---|---|---|---|
| **`direct` 전량 로드** | 없음 (`55K~134K` 폭증 위험) | 최저(추가 검색 없음) | 도구 10개 이하일 때만 합리적 |
| **`Tool Search` (`defer_loading`)** | `-85%` (`[원문 확인]`) | 검색 1턴 추가 | 프롬프트 캐시 보존 필수(인라인 공개 방식 사용) |
| **`PTC` / `MCP-as-Code`** | `-37%` ~ `-98.7%` (`[원문 확인]`) | 다단계 호출 시 대폭 단축(19+ 패스 제거) | **코드 실행 샌드박스·리소스 제한·모니터링 운영 오버헤드** 신규 발생(7편, `[원문 확인]`) |
| **Pi `pi-mcp` vs Deep Agents `fastmcp`** | `[가설]` 실측 필요 | `[가설]` 실측 필요 | Pi `pi-mcp`는 레거시 SSE·MCP Apps(`ui://`)·`2026-07-28` elicitation/sampling 미지원(`03-framework-comparison.md`) |

---

## 4. 모델 업그레이드 시 덜어낼 하네스 (Ablation 기준)

| 도구/스킬 계층 요소 | 모델 업그레이드 시 운명 | 판단 기준 |
|---|---|---|
| **과다한 `input_examples` (5개+)** | **축소/제거 검토** | 새 모델이 JSON Schema만으로 복잡 파라미터 정확도 `>95%`를 넘기면 예시를 1~2개로 줄이거나 제거해 정의 토큰을 회수한다. |
| **지나치게 상세한 도구 사용 절차 프롬프트** | **축소 검토** | 모델의 도구 조합 추론력이 오르면 과잉 지시가 오히려 유효 대안 경로를 막는다(5편). |
| **도구 통합(ACI)·Poka-yoke·`ResponseFormat`** | **영구 유지** | 모델이 아무리 똑똑해져도 10,000행 원문을 컨텍스트에 넣는 물리적 토큰 비용과 상대 경로 실수 위험을 구조적으로 차단하는 이득은 사라지지 않는다. |
| **`MCP-as-Code` PII 토큰화 및 `SKILL.md` 감사** | **영구 불변식** | 프라이버시와 공급망 보안은 모델 지능이 아니라 실행 경계의 결정론적 속성이므로 절대 제거하지 않는다. |

---

## 5. Design Critique 질문과 판단 가이드

### 질문 2-1. 도구 80개(Jira, Slack, GitHub, 사내 DB) 운영 에이전트 설계
> 사내 DevOps 에이전트에 Jira(22개), Slack(18개), GitHub(25개), 사내 읽기/쓰기 DB(15개) 등 **총 80개 도구**를 연결해야 한다. (1) 어떤 3~5개만 `direct` 상시 로드로 남기고 나머지를 `defer_loading` vs `MCP-as-Code`로 어떻게 배치할 것인가? (2) 프롬프트 캐시 히트율을 깨뜨리지 않으려면 도구 공개 시점을 어떻게 설계해야 하는가? (3) 사내 DB 쓰기 도구(`execute_mutation_sql`)를 PTC/CodeMode에 허용해도 되는가?

#### 함정 선택지
- *"80개를 전부 `MCP-as-Code`에 넣으면 98.7% 절감되니 DB 쓰기 도구도 같이 넣자."* → 비멱등 쓰기 도구를 모델이 생성한 스크립트 루프 안에 넣으면 파싱 오류·재시도 한 번에 DB가 오염된다.
- *"매 턴마다 검색된 도구 목록으로 시스템 프롬프트의 `tools` 배열을 갈아끼우자."* → 시스템 프롬프트/도구 선언 프리픽스가 턴마다 바뀌어 **Prompt Caching이 매 턴 깨지며** 비용이 오히려 폭증한다.

#### 시니어 판단 가이드
1. **3-Tier 도구 배치**:
   - **상시 `direct` (3~5개)**: 거의 모든 요청에서 쓰이는 핵심 진입 도구(예: `search_tools`, `run_codemode_script`, `get_incident_context` 통합 도구, `read_skill`).
   - **`MCP-as-Code` / `PTC` 대상**: GitHub PR 목록, Slack 스레드 대량 조회, Jira 이슈 필터링, 읽기 전용 DB 쿼리처럼 **대용량 JSON을 반환하고 다단계 필터링/조인이 필요한 읽기·멱등 도구** → 10,000행 중 5행만 컨텍스트에 반환(7편).
   - **`defer_loading` + 명시적 승인 게이트 대상**: Jira 상태 변경, Slack 공지 발송, `execute_mutation_sql` 같은 **상태 변경·비멱등 도구**는 코드 루프(`PTC`)에서 제외하고, 필요할 때만 개별 도구 호출로 노출해 결정론적 파라미터 검증과 권한 게이트를 통과시킨다(6·14편).
2. **프롬프트 캐시 보존 설계**:
   - 초기 `system` + 상시 `tools` 프리픽스는 세션 내내 **바이트 단위로 불변**이어야 한다.
   - 도구 정의 확장은 기존 선언 배열을 변조하는 대신, Deep Agents `_tool_disclosure.py`의 **인라인 `tool_addition` 블록** 방식이나 Pi `pi-codemode`의 **선언 배열 고정 + 샌드박스 내 `api()` 조회** 방식으로 처리해야 앞단 캐시 프리픽스가 유지된다(`[1차 소스 확인]`).
3. **사전 통합(ACI) 체크**: 80개를 그대로 숨기기 전에 먼저 5편 원칙으로 중복 `list_*` 엔드포인트를 통합해 30~40개 수준의 고신호 워크플로 도구로 다이어트하는 것이 1순위다.
