# Stage 1: ACI, `SKILL.md` 점진적 공개 & 네이티브 QuickJS `codemode`

> **실행 코드**: [`pi-harness/src/extensions/aci-tools.ts`](../../pi-harness/src/extensions/aci-tools.ts) · [`pi-harness/src/stages/stage1-aci-skills-codemode.ts`](../../pi-harness/src/stages/stage1-aci-skills-codemode.ts)  
> **스킬 자산**: [`pi-harness/.agents/skills/repo-audit/SKILL.md`](../../pi-harness/.agents/skills/repo-audit/SKILL.md) · [`pi-harness/AGENTS.md`](../../pi-harness/AGENTS.md)  
> **검증 테스트**: [`pi-harness/tests/stage1-aci-codemode.test.ts`](../../pi-harness/tests/stage1-aci-codemode.test.ts)  
> **대응 앤트로픽 원문**: 1편(Appendix 2 ACI), 5편(*Writing effective tools*), 6편(*Advanced tool use*), 7편(*Code execution with MCP*), 8편(*Agent Skills*)  
> **실행 명령**: `cd pi-harness && npm run stage:1`

---

## 1. Naive 실패 지점: Stage 0의 컨텍스트 폭발 3중고

Stage 0에서 확인했듯, 에이전트에 외부 서비스(GitHub·Slack·Sentry·Jira 등 36개 도구)와 운영 지식(감사 체크리스트·평가 트리아지 절차)을 그대로 붙이면 3가지 방향에서 컨텍스트가 동시에 폭발한다.

1. **도구 응답의 과잉 장황함**: 인시던트 목록만 필요한데 전체 스택트레이스와 UUID가 매번 쏟아진다(원문 5편: Slack 스레드 `detailed` 206 tok vs `concise` 72 tok).
2. **도구 정의의 선행 폭발**: 36개 MCP 도구를 `direct`로 선언하자 요청을 읽기도 전에 **`5,722 est tok`**(42도구)이 프롬프트 앞에 고정 소모되었다(원문 6·7편: 5개 MCP 서버 `55K~134K tok`).
3. **중간 원시 데이터의 이중 통과 & PII 노출**: Sentry에서 1,200건(`322,787 bytes`) 원시 텔레메트리를 그대로 모델 컨텍스트에 넣으면 `~80,697` 토큰이 소비되고, 온콜 담당자 이메일(`oncall-1@corp.internal` 등)이 추론 서버에 원문 그대로 전달된다(원문 7편).

---

## 2. 바닥부터 깎아 붙이기: Pi에서 3개 레이어를 조립하는 법

### 2.1 ACI (`concise`/`detailed` + Poka-yoke) 확장 (`aci-tools.ts`)
Pi에서는 `pi.registerTool(...)`과 `typebox` 스키마로 도구를 등록한다. 핵심은 API를 그대로 래핑하지 않고 **비결정론적 에이전트가 실수하기 어렵게(Poka-yoke) 계약을 다시 설계**하는 것이다.

- **`lookup_service_incidents`**: `response_format: "concise" | "detailed"`를 제공하되 기본값을 `"concise"`로 두고, description에 *"~3x fewer tokens"*라는 선택 기준을 명시한다.
- **`read_project_artifact_safe`**: 상대 경로·`..` 트래버설을 즉시 거부하고 스택트레이스 대신 `PathError: ... Example: "/AGENTS.md"`처럼 **다음 턴에 모델이 즉시 고쳐 호출할 수 있는 행동 가능한(actionable) 에러**를 반환한다(원문 1편 Appendix 2, 5편).

### 2.2 `SKILL.md` 3단계 점진적 공개 + `AGENTS.md`
Pi의 `DefaultResourceLoader`는 `agentskills.io` 오픈 표준을 네이티브로 구현한다. `noSkills: false`, `noContextFiles: false`, `additionalSkillPaths: [skillsDir]`만 켜면 다음 3단계가 자동으로 작동한다.
- **Level 1 (시작 시)**: `.agents/skills/*/SKILL.md`의 YAML frontmatter(`name`, `description`, 경로)만 시스템 프롬프트에 주입된다.
- **Level 2 (필요 시)**: 작업이 일치할 때 모델이 내장 `read` 도구로 해당 `SKILL.md` 본문(`## Step-by-Step Workflow`)을 온디맨드로 읽는다.
- **Level 3+ (예외 진단 시)**: 본문 안에 연결된 `references/checklist.md`는 이상 징후가 있을 때만 추가로 읽는다.

### 2.3 네이티브 QuickJS WASM `codemode` (`createCodemodeExtension`)
Pi Agent가 다른 프레임워크 대비 가장 빛나는 지점이다. [`aci-tools.ts`](../../pi-harness/src/extensions/aci-tools.ts)에서 36개 MCP 도구를 등록할 때 단 한 줄만 바꾼다.

```ts
pi.registerTool(defineTool({
  name: `mcp__${svc.service}__${item.action}`,
  exposure: "codemode", // <-- direct 대신 codemode! LLM 도구 선언에서 완전 제외
  namespace: { name: `mcp__${svc.service}`, aliases: [svc.service], description: svc.description },
  ...
}));
```

그리고 세션에 Pi 내장 `createCodemodeExtension({ mode: "on", models: false })`를 붙이고 `tools`에 `"codemode"`만 추가한다. 그러면:
1. LLM에는 36개 MCP 스키마 대신 **단일 `codemode` 도구**와 네임스페이스 1줄 요약만 노출된다.
2. 모델이 작성한 JavaScript가 **실제 `quickjs-wasi` WebAssembly 샌드박스** 안에서 실행되며, `searchTools("sentry latency events")`로 필요한 도구를 찾고 `tools.mcp__sentry__query_events(...)`를 호출해 322KB 원시 데이터를 **VM 내부 메모리에서만** 필터링한다.
3. 필터링 과정에서 온콜 이메일을 `[EMAIL_1]`~`[EMAIL_3]`으로 토큰화(PII 마스킹)하고, 결과를 `store("checkout_high_latency_digest", digest)`로 Pi 세션 브랜치(`codemode-store` 커스텀 엔트리)에 저장한 뒤 **472바이트짜리 요약 JSON만** 모델에 돌려준다.

---

## 3. 실측 결과 (`[실측 사실]`)

`cd pi-harness && npm run stage:1` 실행으로 측정한 값이다.

| 계측 항목 | 기준선 (`Direct` / `Detailed` / Raw) | Stage 1 적용 후 | 실측 개선율 |
|---|---|---|---|
| **ACI 응답 포맷** (`lookup_service_incidents`) | `detailed`: `2,000 chars` (`500 est tok`) | `concise`: `442 chars` (`111 est tok`) | **`-77.80%`** |
| **Poka-yoke 경로 검증** | `../etc/passwd` 입력 | `PathError:` + `Example:` 반환 거부, `/AGENTS.md` 통과 | **오용 사전 차단** |
| **`SKILL.md` 점진적 공개** | Turn 0 시스템 프롬프트 `19,353 chars` | `repo-audit`/`eval-triage` 메타데이터·`AGENTS.md` 노출, Level 2 본문·Level 3 체크리스트 **미노출**, 필요 시 `read`로 로드 | **초기 프리픽스 해시 전 턴 불변** |
| **선행 도구 스키마 토큰** (36 MCP + 기본/ACI) | `direct`: **42도구, `5,722 est tok`** | `codemode`: **7도구, `1,289 est tok`** | **`-77.47%`** |
| **대용량 원시 텔레메트리 처리** (`quickjs-wasi`) | 원시 JSON **`322,787 bytes`** | QuickJS 필터링 후 stdout **`472 chars`** (이상치 5건, PII `3종` 마스킹, `codemode-store` 영속화) | **`-99.85%`** |

> **실측에서 드러난 손익분기점 통찰 (`[실측 사실]`)**: `direct` 4도구(`680 est tok`)와 `codemode` 7도구(`1,289 est tok`)를 대조하면 `codemode` 도구 자체의 스크립트 명세와 ACI 2도구가 약 `609 est tok`의 **고정 오버헤드**를 가진다. 따라서:
> - 외부 도구가 **5~8개 이하**이고 대용량 필터링이 없다면 `codemode`는 오히려 손해다.
> - 외부 도구가 **30~100개 이상**이거나 원시 응답이 **20KB 이상**일 때 `codemode`의 고정비는 순식간에 상쇄되고(36개에서 `-77.47%`, 150K 규모에서 원문 7편 `-98.7%`에 수렴) 대용량 필터링(`-99.85%`)까지 한 번에 해결한다.

---

## 4. Deep Agents와의 1:1 트레이드오프 비평 (Design Critique)

| 비교 항목 | Pi Agent Stage 1 (`pi-harness`) | LangChain Deep Agents Lab 1 (`src/harness_lab`) | 판정 |
|---|---|---|---|
| **MCP-as-Code 실행** | `@earendil-works/pi-codemode` (`quickjs-wasi`)가 코어 생태계에 기본 통합. `exposure: "codemode"` 선언만으로 실제 WASM 실행 + `searchTools()` + `store()` 동작 | 코어 `deepagents`에는 미포함(`langchain-quickjs` 파트너 별도 조합 필요). Lab 1은 `search_deferred_tools` 메타 검색으로 `39 → 3도구 (-93.01%)` 측정 | **Pi 압승** — 원문 7편의 "코드 실행 + 중간 결과 필터링 + PII 마스킹"이 가장 순수하게 작동 |
| **`SKILL.md` 연동 도구 동적 공개** | `SKILL.md` 메타데이터·본문 점진 공개는 완벽하나, **`allowed-tools` 필드는 파싱 후 무시**(`[원문 확인]`) — 스킬을 읽었다고 전용 도구가 자동 활성화되지는 않음 | `SkillsMiddleware`가 `metadata.include_tools`를 읽어 Turn 0 `11도구` → `SKILL.md` 읽은 뒤 Turn 1 **`12도구`(`deep_audit_scan` 동적 공개)**, 프롬프트 캐시 보존(`[실측 사실]`) | **Deep Agents 우위** — "스킬을 읽어야만 위험/전문 도구를 해금"하는 보안·정확도 패턴에서 한 수 위 |
| **시스템 프롬프트 무게** | `codemode` 활성화 시 기본 가이드+스킬+네임스페이스 포함 `19,353 chars` | Lab 1 와이어 시스템 프롬프트 `8,512 chars` | 소규모 도구셋에서는 Deep Agents의 경량 `defer_loading`이, 대규모 MCP·대용량 데이터 파이프라인에서는 Pi `codemode`가 유리 |

---

## 5. 언제 이 장치를 빼야 하는가 (Ablation 기준)

- **`codemode`를 빼야 할 때**: 연결된 도구가 10개 미만이고 모든 도구 응답이 2KB 이하인 단순 CRUD 봇. 이때 `codemode`는 ~600 토큰 고정 오버헤드와 JS 문법 오류 재시도 위험만 늘린다.
- **`SKILL.md` 점진적 공개를 빼야 할 때**: 팀 전체 절차 문서가 200줄 미만으로 정적 `AGENTS.md` 한 파일에 다 들어갈 때(원문 4편의 `<200K tokens` 전체 주입 + Prompt Caching 원칙의 축소판).

---

## 6. 증명된 사실 vs `[가설]` 구분

- **`[실측 사실]`**: Pi `1.10.0`의 실제 `quickjs-wasi` VM이 `createCodemodeExtension()` 안에서 `searchTools()`, `tools.mcp__sentry__query_events()`, PII 이메일 3종 토큰화, `store()` 브랜치 영속화를 오류 없이 수행했으며, 선행 스키마 `-77.47%`·원시 페이로드 `-99.85%` 절감과 Turn 0~2 초기 시스템 프리픽스 해시 불변을 기록했다.
- **`[가설]`**: 실제 `--live` LLM(`Claude Sonnet 4.6` / `Opus 4.6`)이 `codemode`용 JavaScript를 1회 시도에 오류 없이 작성하는 비율(JS 문법/스키마 파싱 성공률)과, `pi-codemode` vs Deep Agents `langchain-quickjs`의 실제 API `cache_read_input_tokens`·종단 지연(latency) 우열은 동일 36도구 워크로드를 실 LLM으로 벤치마크해 검증해야 한다.
