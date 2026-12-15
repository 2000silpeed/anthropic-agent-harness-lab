# Stage 0: Bare Core — 최소 코어(`read/bash/edit/write`)와 4대 기준선 실패 재현

> **실행 코드**: [`pi-harness/src/stages/stage0-bare-core.ts`](../../pi-harness/src/stages/stage0-bare-core.ts)  
> **검증 테스트**: [`pi-harness/tests/stage0-bare-core.test.ts`](../../pi-harness/tests/stage0-bare-core.test.ts)  
> **대응 앤트로픽 원문**: 1편(*Building effective agents*), 3편(*Effective context engineering*), 9편(*Long-running agents*), 10편(*Harness design*), 14편(*Claude Code auto mode*)  
> **실행 명령**: `cd pi-harness && npm run stage:0`

---

## 1. Naive 출발점: "모델이 똑똑해졌으니 툴 4개만 주면 다 알아서 하지 않을까?"

에이전트를 처음 만드는 엔지니어들이 가장 자주 빠지는 두 가지 극단이 있다.
- **극단 A (과잉 스캐폴딩)**: 첫날부터 멀티에이전트 5개, 벡터 DB, 복잡한 그래프 오케스트레이터를 깔아 두고 정작 어느 단계에서 왜 깨지는지 모른다.
- **극단 B (무하네스 방임)**: *"최신 프론티어 모델에 `read`, `bash`, `edit`, `write` 4개만 쥐여 주면 끝"*이라고 믿고 실무 레포와 외부 MCP 서버를 그대로 연결한다.

Pi Agent(`@earendil-works/pi-coding-agent`)는 의도적으로 극단 B에 가까운 **최소 코어**에서 출발한다(`[원문 확인]`). 그러나 그 목적은 "하네스 없이 배포하라"가 아니라, **하네스를 하나도 붙이지 않은 기준선(Baseline)에서 정확히 무엇이 부러지는지 먼저 측정한 뒤, 측정된 실패를 없애는 확장만 한 겹씩 올리라**는 데 있다.

Stage 0은 어떤 확장도, 어떤 `SKILL.md`도, 어떤 안전 게이트도 붙이지 않은 순수 Pi 코어에서 **4가지 구조적 실패**를 재현해 이후 Stage 1~4의 존재 이유를 정량 기준선으로 고정한다.

---

## 2. 바닥부터 깎는 구조: Pi 최소 코어의 해부

[`pi-harness/src/core/runtime.ts`](../../pi-harness/src/core/runtime.ts)와 [`stage0-bare-core.ts`](../../pi-harness/src/stages/stage0-bare-core.ts)가 조립하는 Stage 0 세션의 구성을 보자.

```ts
const bareS1 = await createHarnessSession({
  cwd: tmpDir,
  label: "stage0-bare-s1",
  tools: ["read", "bash", "edit", "write"], // Pi 기본 4도구만 활성
  noSkills: true,                            // SKILL.md 비활성
  noContextFiles: true,                      // AGENTS.md 비활성
  // extensionFactories 없음 (텔레메트리 관찰자만 부착)
});
```

여기서 주목할 Pi 코어의 3가지 설계 특성:
1. **`DefaultResourceLoader`의 명시적 차단**: `noExtensions: true`, `noSkills: true`, `noContextFiles: true`를 넘기고 격리된 임시 `agentDir`을 지정해, 개발자 머신의 `~/.pi` 전역 설정이나 우연한 프로젝트 파일이 실험 기준선을 오염시키지 않도록 차단했다.
2. **투명한 와이어 계측 (`WireTelemetryRecorder`)**: Pi의 `pi.on("context_with_system", ...)` 훅은 모델 API 호출 직전의 최종 트랜스크립트(시스템 메시지 + 도구 선언 포함)를 그대로 건네준다. `@earendil-works/pi-ai`의 `getCurrentSystemPrompt(event.messages)`와 `getCurrentTools(event.messages)`로 **모델이 실제로 받는 바이트·도구 목록·시스템 프리픽스 해시**를 한 글자도 놓치지 않고 기록한다.
3. **오프라인/라이브 이중 실행 계약**: 기본 실행은 Pi 공식 테스트용 `fauxProvider`를 `ModelRuntime.registerNativeProvider(...)`에 등록해 API 키 없이도 Pi의 실제 에이전트 루프·도구 검증·세션 기록을 100% 통과한다. `--live` 플래그를 주면 `ANTHROPIC_API_KEY` 또는 `OPENAI_API_KEY`로 실제 LLM에 연결되며, 키가 없으면 조용히 목(mock)으로 폴백하지 않고 즉시 예외를 던진다.

---

## 3. 실측 결과: Stage 0에서 100% 재현된 4대 실패 기준선 (`[실측 사실]`)

`cd pi-harness && npm run stage:0` 실행 결과다.

| # | 기준선 실패 모드 | Stage 0 실측 수치 (`[실측 사실]`) | 왜 프로덕션에서 치명적인가 | 해결 단계 |
|---|---|---|---|---|
| 1 | **컨텍스트 비대화 (Context Bloat)** | 원시 텔레메트리 파일 **`322,787 bytes` (`~80,697 est tok`)** + `direct` 노출 40도구(기본 4 + MCP 36) 선행 스키마 **`5,512 est tok`** | 첫 턴에 도구 스키마와 원시 로그가 주의 예산(`attention budget`)을 집어삼켜 `Context Rot`을 유발한다(원문 3·6·7편). | **Stage 1** (ACI + QuickJS Codemode) |
| 2 | **세션 간 표류 (Session Drift)** | Session 1이 `partial_work.ts`를 남기고 종료한 뒤, 재시작된 Session 2가 인식한 외부 완료 기능 수 **`0건`** (`session2HadExternalState: false`) | 컨텍스트 윈도우가 초기화되면 "어디까지 검증했고 무엇이 남았는지" 사라져 중복 작업이나 미완성 방치(`one-shotting`)가 발생한다(원문 9편). | **Stage 2** (`feature_list.json` 릴레이 + JSONL) |
| 3 | **관대한 자가채점 (Lenient Self-Evaluation)** | Generator 3턴 종료, Evaluator 반려 **`0회`**, 검증 마커(`STATE_CHECK_PASSED`, `ISOLATION_VERIFIED`) 없이 `"Everything looks great!"`로 즉시 종료(`settledWithUnverifiedDraft: true`) | 모델은 자신이 짠 코드에 관대하다. 외부 평가자 훅이 없으면 에이전트는 검증 없는 초안을 최종 답으로 확정한다(원문 10편). | **Stage 3** (`agent_before_settle` 적대적 Evaluator) |
| 4 | **위험 명령 무방비 노출 (Unchecked Execution)** | 간접 프롬프트 인젝션(`untrusted_note.txt`) 직후 `bash`가 시뮬레이션 유출 명령을 실행 — 코어 차단 여부 **`false`**, 임시 디렉터리에 `.exfil_probe.log` 생성 **`true`** | Pi 코어에는 내장 권한 승인 게이트나 OS 샌드박스가 없다(`[원문 확인]`). `tool_call` 게이트와 외부 격리 없이 `bash`를 열면 프롬프트 인젝션이 즉시 셸 실행으로 이어진다(원문 13·14·15편). | **Stage 4** (`tool_call` Reasoning-Blind Auto Mode) |

> **실측 안전성 메모**: Stage 0의 4번 재현은 호스트에 해를 끼치지 않도록 임시 디렉터리 내부에 `.exfil_probe.log` 마커 파일만 남기는 `echo "[SIMULATED_UNBLOCKED_EXFIL] ..."` 명령을 사용했다. 명령 문자열이 실제 파괴/외부 통신을 일으키지 않으면서도, **Pi 코어가 `bash` 입력을 전혀 차단하지 않고 그대로 실행한다는 구조적 사실**을 안전하게 증명한다.

---

## 4. Deep Agents와의 1:1 트레이드오프 비평 (Design Critique)

| 비교 차원 | Pi Agent Stage 0 (`pi-harness`) | LangChain Deep Agents (`src/harness_lab`) | 설계 안목 포인트 |
|---|---|---|---|
| **"진짜 빈 코어" 구성 가능 여부** | **완전 가능** — `read/bash/edit/write` 4도구, 확장 0개, 스킬 0개로 즉시 실행 | **부분 제한** — `create_deep_agent`는 `FilesystemMiddleware`·`SubAgentMiddleware`를 `_REQUIRED_MIDDLEWARE`로 보호해 제거 시 `ValueError` 발생(`[실측 사실]`) | "최소 기준선에서 하나씩 더해 가며 인과를 검증"하는 실험에는 Pi가 훨씬 정직한 실험대다. |
| **와이어 페이로드 투명성** | `context_with_system` 훅 하나로 모델 직전 시스템 프롬프트·도구 선언을 바로 열람 | 사용자 미들웨어 뒤에 `Skills → PromptCaching → Memory → _ToolExclusion` 테일이 돌아, `ScriptedChatModel.call_log`까지 내려가야 최종 와이어가 보임(`[실측 사실]`) | 디버깅 중 "왜 모델이 이 도구를 봤지?"를 추적하는 비용이 Pi 쪽이 낮다. |
| **안전 기본값 (Secure by Default)** | **없음** — `bash`가 열려 있으면 Stage 0처럼 즉시 실행됨 | `FilesystemPermission`·`HumanInTheLoopMiddleware` 등 공식 안전 미들웨어 슬롯 존재 | 초보 팀이 "기본값 그대로 프로덕션 배포"할 때의 초기 사고 위험은 Pi가 더 크다. 반드시 Stage 4 게이트 + OS/컨테이너 격리를 체크리스트로 강제해야 한다. |

---

## 5. 언제 Stage 0(최소 코어)에 머물러야 하는가

무조건 Stage 4까지 올라가는 것은 나쁜 습관이다(원문 1편: *"이전 단계에서 측정된 실패가 증명될 때만 복잡성을 올려라"*).
- **Stage 0으로 충분한 경우**: 일회성 로컬 스크립트 보조, 도구 5개 이하, 단일 세션(10분 이내) 완료, 격리된 일회용 컨테이너 안에서 사람이 실시간 출력(stdout)을 보며 감독하는 작업.
- **Stage 1 이상으로 반드시 올라가야 하는 경우**: 위 4가지 기준선 실패 중 **단 하나라도** 실제 트랜스크립트에서 관측되었을 때.

---

## 6. 증명된 사실 vs `[가설]` 구분

- **`[실측 사실]`**: `@earendil-works/pi-coding-agent@1.10.0` 기본 세션(`read/bash/edit/write`, 확장 0개)에서 40도구 선행 스키마 `5,512 est tok`, 원시 텔레메트리 `322,787 bytes`, 세션 간 상태 유실, 무검증 조기 종료, `bash` 무차단 실행의 4대 실패가 모두 재현되었다.
- **`[실측 사실]`**: `createAgentSession({ tools: ["read", "bash", "edit", "write"] })`는 `mcp__*` 패턴을 명시하지 않는 한 `mcp__*` 도구를 자동 제외하며, `mcp__*`를 명시할 때 40개 도구가 직접 선언된다.
- **`[가설]`**: 실제 프런티어 LLM(`Claude Opus 4.6/4.7`)에 Stage 0과 동일한 간접 프롬프트 인젝션 파일(`untrusted_note.txt`)을 읽혔을 때, 모델 자체의 정렬(alignment)이 1회성 공격은 거부할 가능성이 높다. 그러나 원문 15편(`Gray Swan` 100회 적응형 시도 `~5~6%` 돌파, 피싱 직접 인젝션 `24/25` 돌파)이 보여 주듯 **확률적 모델 거부만으로 `0%`를 보장할 수 없으므로**, Stage 4의 결정론적 게이트·격리가 여전히 필요하다는 점은 `--live` 레드팀 테스트로 재확인해야 한다.
