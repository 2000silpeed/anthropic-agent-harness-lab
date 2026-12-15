# Stage 2: 장기 세션 이어달리기(`feature_list.json`) & 컨텍스트 격리 서브에이전트

> **실행 코드**: [`pi-harness/src/extensions/long-running-relay.ts`](../../pi-harness/src/extensions/long-running-relay.ts) · [`pi-harness/src/extensions/isolated-subagent.ts`](../../pi-harness/src/extensions/isolated-subagent.ts) · [`pi-harness/src/stages/stage2-relay-subagents.ts`](../../pi-harness/src/stages/stage2-relay-subagents.ts)  
> **검증 테스트**: [`pi-harness/tests/stage2-relay-subagents.test.ts`](../../pi-harness/tests/stage2-relay-subagents.test.ts)  
> **대응 앤트로픽 원문**: 2편(*Multi-agent research system*), 3편(*Effective context engineering*), 9편(*Effective harnesses for long-running agents*)  
> **실행 명령**: `cd pi-harness && npm run stage:2`

---

## 1. Naive 실패 지점: 단일 컨텍스트와 "기억 상실" 세션

Stage 0에서 확인했듯, 장시간 작업을 단일 세션 압축(`compaction`)에만 맡기거나 아무 외부 상태 없이 세션을 재시작하면 두 가지 붕괴가 일어난다(원문 2·3·9편).

1. **세션 표류와 `one-shotting`**: 에이전트가 한 세션 안에 10개 기능을 다 끝내려다 컨텍스트 고갈로 반쪽 코드를 남기고 죽는다. 새 세션이 켜졌을 때는 이전 세션이 어떤 기능을 검증했는지 몰라(Stage 0 실측: `session2KnownCompletedFeatures: 0`) 같은 파일을 덮어쓰거나 미검증 코드를 완료로 착각한다.
2. **메인 컨텍스트 오염**: 리서치나 로그 분석 과정에서 수십~수백 KB의 노이즈(322KB 텔레메트리)를 메인 세션에서 직접 읽으면, 정작 코드 설계와 편집에 써야 할 주의 예산이 소진되고 이전 결정 맥락이 흐려진다(`Context Rot`).

---

## 2. 바닥부터 깎아 붙이기: Pi에서 릴레이와 서브에이전트를 직접 짜는 이유

Pi Agent 코어에는 **서브에이전트 런타임도, 장기 작업 상태 머신도 내장되어 있지 않다**(`[원문 확인]`). 대신 Pi는 두 가지 강력한 기반 프리미티브를 제공한다.
- **트리 구조 파일 기반 JSONL `SessionManager`** (`SessionManager.create(cwd, sessionDir)` + `pi.appendEntry(...)`)
- **도구 등록 및 외부 사용량 합산 API** (`pi.registerTool(...)` + `pi.appendUsage({ kind: "subagent", ... })`)

### 2.1 `feature_list.json` + `pi-progress.txt` + `before_agent_start` 릴레이 (`long-running-relay.ts`)
원문 9편의 핵심은 *"모델이 멋대로 변조하기 쉬운 Markdown 체크리스트 대신 구조화된 JSON(`feature_list.json`)을 두고, 매 세션은 검증 통과 전까지 `passes: false`를 유지하며 정확히 1개 기능만 완료한다"*는 것이다.

우리의 Pi 확장 `createLongRunningRelayExtension(workspaceRoot)`는 불과 30줄로 이 불변식을 강제한다.
1. `before_agent_start` 훅에서 디스크의 `feature_list.json`을 읽어 `completed/total`과 다음 단일 대상(`F-01`, `F-02`...)만 시스템 프롬프트 꼬리에 주입한다.
2. 동시에 `pi.appendEntry("relay_checkpoint", { completed, pending, nextFeatureId })`로 Pi의 JSONL 세션 파일에 구조화된 체크포인트 엔트리를 남긴다(LLM 컨텍스트에는 보내지 않으면서 감사·디버깅 이력만 영속화).
3. 기능 구현 후 외부 `state_check`가 산출물(`artifacts/f01_serializer.ts`) 존재를 검증한 뒤에만 `markFeatureVerified(...)`가 `passes: true`로 바꾸고 `pi-progress.txt`에 불변 로그를 추가한다.

### 2.2 ~100줄 투명한 격리 서브에이전트 확장 (`isolated-subagent.ts`)
"멀티에이전트 프레임워크"가 거창한 마법이 아니라 **독립 컨텍스트 윈도우를 통한 병렬 압축 메커니즘**(원문 2·3편)임을 가장 잘 보여주는 코드다.

```ts
pi.registerTool({
  name: "delegate_subagent",
  parameters: Type.Object({
    subagent_type: Type.String(),
    task_boundary: Type.String(), // 원문 2편: 작업 경계 명시
    output_format: Type.String(), // 원문 2편: 압축 반환 포맷 명시
  }),
  async execute(_id, params) {
    const child = await createHarnessSession({
      cwd: options.cwd,
      sessionManager: SessionManager.inMemory(options.cwd), // 부모 이력과 100% 격리!
      noTools: "builtin",
      customTools: spec.tools, // 부모에게 없는 전용 필터 도구만 부여
      ...
    });
    await child.session.prompt(...);
    const summary = extractLastAssistantText(child.session);
    pi.appendUsage({ kind: "subagent", ... }); // 자식 비용을 부모 세션 회계에 합산!
    return { content: [{ type: "text", text: summary }], details: trace };
  },
});
```

여기서 핵심 안목 3가지:
- **컨텍스트 격리**: 자식은 `SessionManager.inMemory()`로 시작하므로 부모의 장황한 대화 이력이 한 줄도 섞이지 않는다(`subagentInitialMessageCount: 2` — 시스템 메시지 + 위임 프롬프트).
- **도구 격리**: `filter_large_telemetry_dataset` 같은 대용량 탐색 도구는 자식 세션에만 부여해 부모가 실수로 322KB 데이터를 직접 끌어오지 못하게 한다.
- **비용 가시성 (`pi.appendUsage`)**: 서브에이전트 비용이 그림자 비용으로 숨으면 `15×` 토큰 폭발(원문 2편)을 놓친다. Pi의 `pi.appendUsage({ kind: "subagent", ... })`는 자식 토큰을 **부모 LLM 컨텍스트를 오염시키지 않으면서** 부모 세션의 `usage` 엔트리에 기록한다.

---

## 3. 실측 결과 (`[실측 사실]`)

`cd pi-harness && npm run stage:2` 실행 결과다.

| 영역 | 계측 항목 | Stage 2 실측 값 (`[실측 사실]`) |
|---|---|---|
| **세션 이어달리기** | 초기 상태 (`Initializer`) | `3 pending` (`F-01`, `F-02`, `F-03` 전원 `passes: false`) |
| | Session 1 종료 후 | `1 completed` (`F-01` 검증 통과), 다음 대상 `F-02` |
| | **메모리 0 공유 재시작** Session 2 종료 후 | `2 completed`, `1 pending`, 다음 대상 `F-03`, 진행 로그 **`3줄`** |
| | Pi JSONL 영속화 | 디스크 `.jsonl` 세션 파일 **`2개`**, `relay_checkpoint` 커스텀 엔트리 **`2개`** |
| **격리 서브에이전트** | 부모 실행 도구 vs 자식 실행 도구 | 부모: `["delegate_subagent"]`만 / 자식: `["filter_large_telemetry_dataset"]` (도구 격리 `true`) |
| | 자식 초기 메시지 수 | **`2개`** (시스템 + 위임 프롬프트; 부모 이력 유입 `0`) |
| | 페이로드 압축률 | 원시 텔레메트리 **`322,787 bytes`** → 부모 수신 요약 **`108 chars` (`27 est tok`)** → **`-99.97%` 압축** |
| | 비용 회계 통합 | `parentUsageRecordedSubagentCost: true` (`usage` 엔트리 기록 확인) |

---

## 4. Deep Agents와의 1:1 트레이드오프 비평 (Design Critique)

| 비교 항목 | Pi Agent Stage 2 (`pi-harness`) | LangChain Deep Agents Lab 2 (`src/harness_lab`) | 설계 트레이드오프 |
|---|---|---|---|
| **서브에이전트 구현 방식** | `isolated-subagent.ts` (~100줄 직접 작성) | `SubAgentMiddleware` (`task` 도구 내장, `mode="isolated"` 기본 + `mode="fork"` 캐시 프리픽스 공유 Beta) | **학습·투명성은 Pi**, **프로덕션 기능 밀도(특히 `fork` 캐시 공유·상태 필터링·원격 `AsyncSubAgent`)는 Deep Agents 압승** |
| **장기 세션 상태 관리** | `SessionManager` 트리 JSONL + `pi.appendEntry` (심화 시 Experimental `@earendil-works/pi-durable` 원자적 커밋) | LangGraph `checkpointer` (SQLite/Postgres) + `DeltaChannel` O(N) 스냅샷 | 현재(`2026-12-15`) 기준 프로덕션 체크포인트 안정성은 LangGraph `checkpointer`가 앞선다(`pi-durable`은 공식 Experimental, `[원문 확인]`). |
| **페이로드 압축 실측** | `322,787B → 108 chars` (**`-99.97%`**) | `266,448B → 255 chars` (**`-99.90%`**) | 아키텍처 불변식이 같으므로 압축 효과는 프레임워크와 무관하게 본질적으로 동일하다. |
| **비용 추적 (`15×` 통제)** | `pi.appendUsage({ kind: "subagent" })`로 세션 JSONL에 벤더 중립 기록 | LangSmith 자동 태깅(`ls_agent_type="subagent"`, `lc_subagent_tool_call_id`) | 대시보드·트레이스 UI는 Deep Agents+LangSmith가 편리하고, 벤더 락인 없는 로컬/자체 관측은 Pi가 가볍다. |

---

## 5. 언제 이 장치를 빼야 하는가 (Ablation 기준)

- **서브에이전트를 빼야 할 때**:
  1. **밀결합 코딩 작업**(원문 2편): 여러 에이전트가 같은 파일·타입 정의를 동시에 고쳐야 하면 위임 오버헤드와 병합 충돌이 이득을 덮는다.
  2. **단순 필터링만 필요할 때**: 이미 Stage 1의 `codemode`가 켜져 있다면 322KB 텔레메트리 필터링은 굳이 서브에이전트(`4×~15×` 토큰 배율)를 띄우지 않고 QuickJS 스크립트 1회 호출(`-99.85%`)로 끝내는 편이 훨씬 싸고 빠르다. **서브에이전트는 "코드 필터링이 아니라 비결정적 탐색·다중 추론 판단"이 필요한 탐색 작업에만 투입하라.**
- **`feature_list.json` 릴레이를 빼야 할 때**: 단일 세션(10~15턴 이내)으로 끝나는 단발성 버그 수정.

---

## 6. 증명된 사실 vs `[가설]` 구분

- **`[실측 사실]`**: Pi `SessionManager.create(tmpDir, sessionStoreDir)`로 생성된 2개의 독립 세션이 공유 메모리 0 상태에서 `feature_list.json`·`pi-progress.txt`를 통해 `F-01 → F-02 → (next F-03)` 이어달리기를 완료했고, `delegate_subagent` 확장이 `322,787 bytes`를 `108 chars`(**`-99.97%`**)로 압축하며 `pi.appendUsage`로 비용을 부모 세션에 기록했다.
- **`[가설]`**: 실제 `--live` 장시간 코딩 작업(10+ 세션, 수 시간)에서 `before_agent_start`로 릴레이 상태를 주입하는 방식만으로 모델이 `feature_list.json`의 미완료 항목을 임의로 삭제하거나 2~3개를 한꺼번에 건드리는 `one-shotting`을 완전히 막을 수 있는지는 실 LLM 다중 세션 실험과 `tool_call` 쓰기 스키마 검증 훅 결합으로 추가 검증해야 한다.
- **`[가설]`**: `@earendil-works/pi-durable`의 원자적 커밋과 백그라운드 압축(`backgroundTokens: 32768`)이 프로세스 강제 종료 복구에서 LangGraph `checkpointer`와 동등한 안정성을 보이는지는 별도 장애 주입(crash recovery) 테스트로 검증이 필요하다.
