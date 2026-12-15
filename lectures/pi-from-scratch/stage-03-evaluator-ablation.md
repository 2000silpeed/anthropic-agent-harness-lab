# Stage 3: `agent_before_settle` 적대적 Evaluator, Brain–Hands 교체 & 모델별 Ablation

> **실행 코드**: [`pi-harness/src/extensions/adversarial-evaluator.ts`](../../pi-harness/src/extensions/adversarial-evaluator.ts) · [`pi-harness/src/extensions/model-ablation.ts`](../../pi-harness/src/extensions/model-ablation.ts) · [`pi-harness/src/stages/stage3-evaluator-ablation.ts`](../../pi-harness/src/stages/stage3-evaluator-ablation.ts)  
> **검증 테스트**: [`pi-harness/tests/stage3-evaluator-ablation.test.ts`](../../pi-harness/tests/stage3-evaluator-ablation.test.ts)  
> **대응 앤트로픽 원문**: 10편(*Harness design for long-running application development*), 11편(*Scaling Managed Agents: Decoupling the brain from the hands*)  
> **실행 명령**: `cd pi-harness && npm run stage:3`

---

## 1. Naive 실패 지점: 관대한 자가채점, 결합된 실행 손, 낡은 스캐폴딩 방치

Stage 0~2만으로는 장기 작업의 품질과 수명을 지킬 수 없는 3가지 구조적 병목이 남는다.

1. **관대한 자가 평가 (`Lenient Self-Evaluation`, 원문 10편)**: 코드를 짠 동일 세션(Generator)에게 "잘 됐는지 확인해 봐"라고 물으면, 모델은 자기 산출물의 결함을 합리화하고 조기 완료를 선언한다(Stage 0 실측: 검증 증거 없이 1차 초안에서 종료).
2. **뇌와 손의 결합 (`Pet Container`, 원문 11편)**: 에이전트 루프(Brain)가 로컬 셸 구현(Hands)에 하드코딩되어 있으면, 개발자 노트북에서 테스트한 하네스를 원격 샌드박스나 임시 컨테이너로 옮길 때 에이전트 로직 전체를 뜯어고쳐야 한다.
3. **모델 세대 교체 후 낡은 스캐폴딩 누적 (원문 10편)**: *"하네스의 모든 구성요소는 모델이 스스로 못 하는 것에 대한 가정을 인코딩한다."* `Sonnet 4.5`에서 필수였던 `context reset`은 `Opus 4.5`에서 군더더기가 됐고, `Opus 4.5`의 `Sprint` 분해는 `Opus 4.6`에서 제거되었다(`[원문 확인]`). 모델이 강해졌는데 옛 스캐폴딩을 그대로 두면 지연·비용만 2~20배 낭비된다.

---

## 2. 바닥부터 깎아 붙이기: Pi의 3가지 정밀 레버

### 2.1 `agent_before_settle` 기반 적대적 Evaluator 루프 (`adversarial-evaluator.ts`)
Deep Agents에는 `RubricMiddleware`가 내장되어 있지만 Pi에는 없다. 대신 Pi는 에이전트가 최종 종료(settle)하기 **직전 경계**를 가로채는 `agent_before_settle` 훅을 제공한다.

```ts
pi.on("agent_before_settle", async (event) => {
  if (event.outcome !== "completed" || round >= maxIterations) return undefined;
  // 1. Generator의 최종 후보 텍스트만 추출
  // 2. 완전히 격리된 별도 Evaluator AgentSession 스폰 (적대적 QA 프롬프트)
  // 3. 판정 결과를 세션에 기록: pi.appendEntry("adversarial_evaluator_verdict", verdict)
  if (verdict.result === "satisfied") return undefined;

  // 4. 반려 시 custom_message 피드백 주입 + continue: true 로 Generator 강제 재실행!
  return {
    entries: [{
      type: "custom_message",
      customType: "adversarial_evaluator_feedback",
      content: `[Adversarial Evaluator Rejection — Round ${round}/${maxIterations}]\n${verdict.feedback}`,
      display: true,
      details: verdict,
    }],
    continue: true,
  };
});
```

**구현 시 잡아야 할 결정적 버그 포인트(실전 교훈)**:
Evaluator 프롬프트 본문 안에 루브릭 설명(`must include STATE_CHECK_PASSED`)과 후보 제출물(`<candidate_submission>...</candidate_submission>`)이 함께 들어간다. 만약 파서가 전체 트랜스크립트 문자열에서 마커를 찾으면 **루브릭 설명 문구 자체에 거짓 일치**해 불량 초안을 통과시키는 치명적 버그가 생긴다(Deep Agents Lab 3에서도 동일 함정 발견, `docs/04-build-and-verification.md`). 반드시 `<candidate_submission>` 경계 안쪽만 추출해 채점해야 한다.

### 2.2 Brain–Hands 실행 경계 교체 (`BashOperations`)
Pi의 `createBashToolDefinition(cwd, { operations })`는 셸 실행 인터페이스 `BashOperations`를 주입받는다. Stage 3에서는 동일한 하네스 조립 코드로:
- 로컬 실행: 기본 `createLocalBashOperations()`
- 원격/샌드박스 실행: `createRemoteSandboxBashOperations("pi-env-remote-sandbox")`
를 도구 정의 1개 교체만으로 전환한다. 실 프로덕션에서는 이 경계에 `@earendil-works/pi-env` Rust 데몬이나 Docker/`sbx`/Gondolin micro-VM을 끼워 넣는다(원문 11편).

### 2.3 모델 등급별 스캐폴딩 Ablation (`model-ablation.ts`)
Stage 3는 3가지 프로파일을 선언적으로 대조한다.
- **`sonnet-full`** (중급 모델용): 4개 코딩 도구 + `delegate_subagent` + 3라운드 적대적 Evaluator + `long-running-relay` + 4단계 절차적 가드레일 프롬프트.
- **`opus-slim`** (프런티어 모델용): `bash`·`delegate_subagent` 제거, 릴레이 프롬프트 주입 제거, Evaluator를 `maxIterations: 1` 단일 패스 QA로 축소, 시스템 프롬프트 압축(원문 10편 `Opus 4.6` V2 단순화 반영).
- **`bare-minimal`** (극한 Ablation 검증): `read` 1도구 + 확장 `0개` — Pi 코어가 어떤 강제 미들웨어도 요구하지 않음을 증명.

---

## 3. 실측 결과 (`[실측 사실]`)

`cd pi-harness && npm run stage:3` 실행 결과다.

### 3.1 적대적 Evaluator 반려→재시도→통과 루프
- 평가 횟수: **`2회`**, 판정 시퀀스: **`["needs_revision", "satisfied"]`**
- Generator 턴 수: **`2턴`** (Draft 0에서 2개 기준 `STATE_CHECK_PASSED`·`ISOLATION_VERIFIED` 모두 실패 → `agent_before_settle`가 `continue: true`로 반려 피드백 주입 → Draft 1에서 전 기준 통과)
- 세션 영속화: `adversarial_evaluator_verdict` 커스텀 엔트리 **`2건`** 기록

### 3.2 Brain–Hands 실행 교체
- Local `bash` 통과(`true`) ↔ Remote Sandbox `BashOperations` 통과(`true`, `["echo hands-remote-ok"]` 캡처, 하네스 코드 변경 `0줄`)

### 3.3 모델 등급별 Ablation 비교표 (`[실측 사실]`)

| 프로파일 | 대상 모델 등급 | 선언 도구 수 (토큰) | 제거된 도구 | 시스템 프롬프트 길이 | 활성 하네스 확장 | Evaluator 최대 라운드 |
|---|---|---|---|---|---|---|
| **`sonnet-full`** | Sonnet 4.5/4.6 | **5도구 (`828 est tok`)** (`read, bash, edit, write, delegate_subagent`) | — | **`648 chars`** | **3개** (`relay`, `subagent`, `evaluator`) | **3회** |
| **`opus-slim`** | Opus 4.6/4.7 | **3도구 (`551 est tok`)** (`read, edit, write`) | `bash`, `delegate_subagent` | **`329 chars`** (`-319 chars`) | **1개** (`evaluator`만) | **1회** (단일 패스 QA) |
| **`bare-minimal`** | 극한 Ablation 검증 | **1도구 (`164 est tok`)** (`read`) | 전부 제거 | **`321 chars`** | **0개** | **0회** (`ValueError` 없음!) |

---

## 4. Deep Agents와의 1:1 트레이드오프 비평 (Design Critique)

| 비교 항목 | Pi Agent Stage 3 (`pi-harness`) | LangChain Deep Agents Lab 3 (`src/harness_lab`) | 판정 |
|---|---|---|---|
| **적대적 Evaluator 루프** | `agent_before_settle` 훅으로 ~120줄 직접 작성 (구조화 JSON 파싱, 라운드 관리, 커스텀 엔트리 영속화까지 직접 소유) | **`RubricMiddleware` 코어 내장** (`GraderResponse` 구조화 출력, 누락 기준 커버리지 검증, `jump_to="model"` 자동 재루프) | **Deep Agents 압승** — 적대적 평가 루프를 프로덕션에 바로 올린다면 `RubricMiddleware`가 완성도·유지보수 면에서 훨씬 유리 |
| **Ablation 자유도** | `bare-minimal`(1도구, 확장 0개)까지 **잠금 없이 완전 제거 가능** (`bareMinimalZeroRequiredMiddlewareLockIn: true`) | `HarnessProfile`로 선택 미들웨어·도구 제거는 우아하나, `FilesystemMiddleware`·`SubAgentMiddleware` 제거 시 `_REQUIRED_MIDDLEWARE` **`ValueError`** 발생(`[실측 사실]`) | **Pi 우위** — 진정한 "한 번에 하나씩 전부 떼어 보기" Ablation 실험은 Pi에서만 끝까지 가능 |
| **Brain–Hands 교체** | `BashOperations` 교체 + `@earendil-works/pi-env` Rust 데몬/SSH 경량 원격 | `SandboxBackendProtocol` (`State` ↔ `Filesystem` ↔ `LocalShell` ↔ `Modal`/`Daytona`/`Runloop`/`Vercel`) | 클라우드 매니지드 샌드박스 생태계는 Deep Agents가 넓고, SSH/자체 호스트 경량 실행 분리는 Pi가 간결 |

---

## 5. 언제 이 장치를 빼야 하는가 (Ablation 기준)

- **적대적 Evaluator 루프를 빼야 할 때** (원문 10편):
  1. 작업이 현재 모델 단독의 신뢰 경계 **안쪽**에 있을 때 — 쉬운 작업에 Evaluator를 돌리면 품질 이득 없이 비용·지연만 2~20배 오른다(원문 10편: `Solo $9` vs `Full harness $200`).
  2. 결정론적 단위 테스트(`pytest`/`vitest` + 타입체크)만으로 정답이 100% 판정될 때 — LLM Evaluator 대신 저렴한 **코드 기반 채점기**로 대체하라(원문 12편).
- **다중 라운드 Evaluator를 단일 패스로 줄여야 할 때**: 프런티어 모델 업그레이드 후 1차 빌드 통과율이 급등하고 2~3차 반복의 한계 효용이 사라질 때(`Opus 4.6` 사례).

---

## 6. 증명된 사실 vs `[가설]` 구분

- **`[실측 사실]`**: Pi `agent_before_settle` 훅이 `needs_revision` 판정 시 `custom_message`를 주입하고 `continue: true`로 Generator를 강제 재호출해 2턴 만에 `satisfied`에 도달했으며, `BashOperations` 교체와 `sonnet-full → opus-slim → bare-minimal` 무제약 Ablation이 모두 오류 없이 동작했다.
- **`[가설]`**: 실제 `--live` 프런티어 모델(`Opus 4.6/4.7`)에서 `opus-slim` 프로파일(3도구, 단일 패스 QA)이 `sonnet-full` 대비 실제 코딩/설계 벤치마크 정확도를 유지하면서 비용·지연을 유의미하게 낮추는지는 동일 태스크셋을 실 모델 2종으로 A/B 실행해 검증해야 한다.
- **`[가설]`**: Out-of-the-box `--live` LLM을 Evaluator로 넣었을 때 튜닝 없이도 불량 초안을 실제로 엄격히 반려하는지는 별도 캘리브레이션이 필요하다(원문 10편은 튜닝 없는 LLM QA가 결함을 합리화하고 통과시키는 경향을 경고한다).
