# Module 3. 장기 실행 하네스: 세션 이어달리기, 적대적 평가자, Brain–Hands 분리

> **대응 원문**: Chapter 3 핵심 3편 (+ 2편 장기 실행 연결)  
> - 9편: *Effective harnesses for long-running agents* (`2025-11-26`, `https://www.anthropic.com/research/effective-harnesses-for-long-running-agents`)  
> - 10편: *Harness design for long-running application development* (`2026-03-24`, `https://www.anthropic.com/research/harness-design-long-running-apps`)  
> - 11편: *Scaling Managed Agents: Decoupling the brain from the hands* (`2026-04-08`, `https://www.anthropic.com/research/managed-agents`)  
> **학습 목표**: 단일 컨텍스트 윈도우를 넘어 수 시간~수 일 동작하는 **외부 아티팩트 이어달리기**, 자가 평가 편향을 깨는 **GAN식 적대적 `Evaluator` 분리**, 장애·지연을 근본 해결하는 **`Session`/`Harness`/`Sandbox` 3분리 메타-하네스**를 설계하고, **LangChain Deep Agents(완제품 미들웨어)**와 **Pi Agent(최소 코어 + 확장 훅)**의 구조적 차이를 코드로 대조한다.

---

## 1. Naive 접근 실패 지점

단일 세션에서 5~10분 잘 돌아가는 코딩 에이전트를 4시간짜리 풀스택 앱 개발이나 장기 리팩터링에 투입하면, 거의 예외 없이 아래 4가지 방식으로 붕괴한다.

1. **`One-shotting` (한 번에 다 하려다 컨텍스트 고갈)**: 에이전트가 전체 앱을 한 세션 안에 끝내려다 컨텍스트 윈도우 중간에 숨이 끊기며, 반쯤 구현되고 문서화되지 않은 깨진 코드를 남긴다. 다음 세션 에이전트는 무엇이 끝났는지 추측하느라 토큰을 탕진한다(9편, `[원문 확인]`).
2. **`Premature victory` & `Lenient self-evaluation` (조기 완료 선언과 관대한 자가 채점)**: 이미 일부 기능이 구현된 저장소를 본 후속 세션이 "다 된 것 같다"고 조기 종료하거나(9편), 자기가 짠 코드의 UI가 깨지고 버튼이 안 눌리는데도 "대체로 잘 동작한다"고 스스로 합격 판정을 내린다(10편, `[원문 확인]`).
3. **단일 컨테이너 결합 (`Pet` 아키텍처)**: 세션 상태, 에이전트 두뇌 루프, 코드 실행 샌드박스를 컨테이너 1개에 통째로 묶어 놓으면 (a) 컨테이너 장애 = 세션 영구 유실, (b) 디버깅 시 내부 접근 차단, (c) VPC 연동 경직, (d) 비신뢰 코드와 OAuth 자격증명 공존, (e) 컨테이너 부팅 완료까지 첫 토큰(`TTFT`) 지연 폭증이 한꺼번에 터진다(11편, `[원문 확인]`).
4. **낡은 스캐폴딩의 화석화**: `Sonnet 4.5`의 `context anxiety`를 달래기 위해 넣은 강제 리셋·세분화 스프린트를 차세대 모델(`Opus 4.5`/`Opus 4.6`)에서도 검증 없이 유지해 속도와 응집도를 깎아 먹는다(10편, `[원문 확인]`).

---

## 2. 앤트로픽 원문 근거와 작동 메커니즘

### 2.1 세션 간 기억 전달의 공학: `Initializer + Coding` 2단계 하네스 (9편, `[원문 확인]`)

9편(*Effective harnesses for long-running agents*)은 `compaction`만으로는 다중 세션 장기 작업을 안정화할 수 없음을 확인하고, 매 세션이 **교대 근무 엔지니어처럼 깨끗하게 인수인계**하도록 만드는 2단계 하네스를 제시한다.

- **핵심 구조 디테일 (9편 각주 1, `[원문 확인]`)**: `Initializer agent`와 `Coding agent`는 **시스템 프롬프트·도구·하네스가 완전히 동일하며, 오직 초기 사용자 프롬프트만 다르다.**
- **1단계 — `Initializer agent` (프로젝트 최초 1회 실행)**:
  1. **`feature_list.json`**: **200개 이상**의 구체적 E2E 기능 항목을 전부 `"passes": false` 상태로 생성한다. Markdown이 아니라 **JSON**을 채택한 이유는 모델이 임의로 항목을 삭제하거나 문구를 슬쩍 고치는 변조 위험이 JSON에서 훨씬 낮기 때문이다(`[원문 확인]`).
  2. **`init.sh`**: 개발 서버 기동 및 기본 스모크 테스트 스크립트.
  3. **`claude-progress.txt`**: 세션 간 서술형 진행 로그.
  4. **초기 `git commit`**: 깨끗한 기준선(baseline) 확보.
- **2단계 — `Coding agent` (이후 매 세션 강제 루틴)**:
  1. `pwd`로 작업 경로 확인 → `claude-progress.txt`, `feature_list.json`, `git log --oneline -20` 조회로 현재 상태 파악.
  2. `init.sh` 실행 후 **기존 핵심 기능 스모크 테스트**를 먼저 돌려 깨진 상태를 즉시 복구(회귀 누적 차단).
  3. 미완료 기능 중 **정확히 1개만** 선택해 구현.
  4. **`Puppeteer MCP`**로 실제 브라우저를 띄워 클릭·렌더링·흐름을 **사람 사용자처럼 E2E 검증**한 뒤에만 `"passes": true`로 갱신.
  5. 깨끗한 `git commit`과 `claude-progress.txt` 업데이트로 다음 세션에 인수인계.

### 2.2 GAN식 적대적 분리와 Ablation: `Planner–Generator–Evaluator` (10편, `[원문 확인]`)

9편이 기능 체크리스트 준수에 집중했다면, 10편(*Harness design for long-running application development*)은 **자기 산출물에 관대한 편향**과 **주관적 품질(디자인·완성도)** 문제를 정면 돌파한다.

- **핵심 메커니즘 — GAN 착안 분리**: 생성하는 뇌(`Generator`)와 채점하는 눈(`Evaluator`)을 별도 에이전트로 분리한다.
  - **프론트엔드 루프**: `Generator` ↔ `Playwright MCP` 기반 `Evaluator`(4대 기준: **`Design quality`**, **`Originality`**에 높은 비중 + `Craft` + `Functionality`; 5~15회 반복, 최대 4시간).
  - **풀스택 V1 (`Opus 4.5`)**:
    1. **`Planner`**: 사용자의 1~4문장 프롬프트를 고수준 제품 스펙으로 확장(세부 구현은 과잉 명세하지 않음).
    2. **`Sprint contract` 합의**: 매 스프린트 코드 작성 전에 `Generator`와 `Evaluator`가 완료 기준을 문서로 먼저 합의해 고수준 스펙과 테스트 간극을 메운다(예: 2D 레트로 게임 메이커 Sprint 3 단일 계약에 27개 검증 기준).
    3. **`Generator` ↔ `Evaluator`**: React/Vite/FastAPI/SQLite·Postgres 앱을 `sprints` 단위로 구현하고, 평가자가 실제 브라우저 클릭·API·DB 상태를 검증해 `hard threshold` 미달 시 구체적 결함 목록과 함께 반려한다. 에이전트 간 통신은 파일 기반으로 이뤄진다.
- **검증된 핵심 수치 (`[원문 확인]`)**:
  - **V1 2D 레트로 게임 메이커 (`Opus 4.5`)**:
    - `Solo` (단독 실행): **`20분 / $9`** — 껍데기만 있고 **실제 플레이 불가**.
    - `Full harness` (16기능·10스프린트): **`6시간 / $200`** — **실제 플레이 가능** (비용 **20배+**).
  - **V2 브라우저 DAW (`Opus 4.6`, Ablation 단순화 후)**:
    - `Planner` (`4.7m / $0.46`) + 3회 Build/QA 라운드(Build 1 단독 **`2시간 7분 / $71.08`**) = 총 **`3시간 50분 / $124.70`**.
  - **모델 세대별 스캐폴딩 진화**: `Sonnet 4.5`의 `context anxiety` 때문에 필요했던 `context resets`를 `Opus 4.5`에서 제거하고 자동 `compaction`으로 전환했으며, `Opus 4.6`에서는 `Sprint construct` 자체를 폐지하고 `Planner` + 연속 `Build` 라운드 + 종료 시 `Single-pass QA`로 단순화했다.

### 2.3 메타-하네스: Brain–Hands–Session 3분리 (11편, `[원문 확인]`)

11편(*Scaling Managed Agents: Decoupling the brain from the hands*)은 장기 에이전트를 대규모 서비스로 운영할 때 **단일 컨테이너(`pet`)를 3개의 가상화 인터페이스로 해체**하는 아키텍처를 제시한다.

| 가상화 계층 | 역할 및 속성 | 핵심 인터페이스 (`[원문 확인]`) | 해결하는 문제 |
|---|---|---|---|
| **`Session` (상태)** | 컨텍스트 윈도우 **외부**의 내구성 append-only 이벤트 로그 | `emitEvent`, `getSession`, `getEvents` (위치 슬라이싱) | 비가역적 `compaction`/`trimming`에 의한 원본 정보 영구 손실 방지; 컨테이너 장애와 상태 생명주기 분리 |
| **`Harness` ("Brain", 무상태 `cattle`)** | 추론 루프 실행기. 장애 시 버리고 즉시 재생성 | `wake(sessionId)` + 프롬프트 캐시 히트를 극대화하는 이벤트 변환 | 장애 시 무손실 즉시 재개; 모델/하네스 업그레이드 무중단 전환 |
| **`Sandbox` & Tools ("Hands", 교체 가능 `cattle`)** | 컨테이너·MCP·VPC·외부 도구를 통합하는 실행 경계 | `execute(name, input) → string` + `provision({resources})` (지연 생성) | 필요할 때만 컨테이너 기동(**`p50 TTFT` ~60% 감소**, **`p95 TTFT` 90% 이상 감소**); `Many brains, many hands` 및 brain 간 hand 이관 가능 |

- **자격증명 격리 2패턴 (`[원문 확인]`)**:
  1. **Git 토큰**: 샌드박스 초기화 시 로컬 git remote에만 스코프 배선.
  2. **커스텀 MCP OAuth 토큰**: 외부 **Vault + Dedicated Proxy**에 보관해 **하네스(Brain)도 샌드박스(Hands)도 토큰을 단 한 번도 보지 못하게** 격리한다.

### 2.4 프레임워크 집중 비교: 완제품 미들웨어(Deep Agents) vs 최소 코어+확장 훅(Pi Agent) (`[1차 소스 확인]`)

`03-framework-comparison.md`가 보여 주는 두 프레임워크의 가장 본질적인 철학 차이는 Module 3에서 드러난다.

| 비교 축 | LangChain Deep Agents (`0.7.53`, Python) | Pi Agent (`1.10.0`, TypeScript) |
|---|---|---|
| **철학** | **완제품 17단계 미들웨어 스택**: `Filesystem` → `SubAgent` → `Summarization` → `Skills` → `PromptCaching` → `Memory` → `HITL` + **`RubricMiddleware`** 자동 조립 | **최소 코어 + 확장 조합**: 단일 루프 + 트리 JSONL `SessionManager` + `jiti` 무컴파일 TS 확장. **서브에이전트·Plan Mode·Evaluator·승인 게이트는 의도적 비내장** |
| **적대적 Evaluator (10편)** | **[내장] `RubricMiddleware`**: `after_agent`에서 별도 Grader 서브에이전트 자동 호출 → `satisfied`/`needs_revision`/`failed` 판정 → `jump_to="model"` 재루프(`max_iterations=3`) | **[직접 구축]**: `agent_before_settle` 또는 `turn_end` 훅에서 별도 평가 세션/모델을 호출하고 `followUp()`/`steer()`로 피드백 주입(100~200줄 투명 코드) |
| **Brain–Hands–Session 분리 (11편)** | LangGraph `checkpointer`/`store`(Session) + 그래프(Brain) + `SandboxBackendProtocol`(Hands: `LocalShell`/`Modal`/`Daytona`/`Runloop`/`Vercel`/`OpenShell`/`LangSmithSandbox`) | `SessionManager` 트리 JSONL 또는 `@earendil-works/pi-durable`*(Experimental, 원자적 `commit(tx)`, `sleepUntil`, `defineSignal`)* + `@earendil-works/pi-env`(Rust 데몬 + SSH/릴레이 `RemoteExecutionEnv`) |
| **소스 확인 제약** | `FilesystemMiddleware`·`SubAgentMiddleware`는 `_REQUIRED_MIDDLEWARE`라 제거 시 `ValueError`; `CompiledSubAgent`/`AsyncSubAgent`는 `interrupt_on`·`state_schema` 미상속 | `pi-durable`은 공식 **Experimental**(API 변동 가능, single-writer 크로스-프로세스 락 없음); 오케스트레이션 확장을 직접 유지보수해야 함 |

#### (A) LangChain Deep Agents (메인 실습, Python) — `RubricMiddleware` + `SandboxBackendProtocol`
```python
from deepagents import create_deep_agent
from deepagents.middleware.rubric import RubricMiddleware
from deepagents.backends import LocalShellBackend  # 운영 시 Modal/Daytona 등 SandboxBackendProtocol로 교체
from langgraph.checkpoint.sqlite import SqliteSaver

# 10편 적대적 평가자: 종료 직전 별도 Grader 서브에이전트가 루브릭 채점 후 미달 시 jump_to="model" 재루프
evaluator_rubric = RubricMiddleware(
    rubric=[
        "feature_list.json에서 이번 세션 대상 기능 1건만 구현하고 기존 기능을 깨뜨리지 않았는가",
        "실제 테스트/E2E 실행 출력으로 통과를 입증했는가(추측 완료 금지)",
        "변경 사항이 깨끗한 git commit과 progress 로그에 기록되었는가",
    ],
    max_iterations=3,
)

# 11편 Brain-Hands-Session 분리: backend만 교체하면 하네스(Brain) 로직은 무수정
agent = create_deep_agent(
    model="anthropic:claude-sonnet-4-6",
    middleware=[evaluator_rubric],
    checkpointer=SqliteSaver.from_conn_string("./state/sessions.db"),  # Session 영속성
    backend=LocalShellBackend(root_dir="./workspace"),                  # Hands 추상화
)
```

#### (B) Pi Agent (비교 레퍼런스, TypeScript) — 최소 코어 위 `agent_before_settle` Evaluator 확장
```ts
// .pi/extensions/03-evaluator-gate.ts — 숨겨진 미들웨어 없이 라이프사이클 훅 1개로 적대적 평가자 조립
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

export default function (pi: ExtensionAPI) {
  let revisionCount = 0;
  const MAX_REVISIONS = 3;

  // 에이전트가 "완료"하고 멈추려는 직전(agent_before_settle)에 가로채어 별도 평가 수행
  pi.on("agent_before_settle", async (ctx) => {
    if (revisionCount >= MAX_REVISIONS) return;

    // 1) 결정론적 스모크 테스트 실행 (9편 init.sh 패턴)
    const testRun = await pi.exec("bash", ["./init.sh"]);
    if (testRun.exitCode !== 0) {
      revisionCount += 1;
      await ctx.followUp(
        `[Evaluator 반려 #${revisionCount}] init.sh 실패(exit=${testRun.exitCode}).\n` +
        `오류 요약:\n${testRun.stderr.slice(0, 1500)}\n수정 후 다시 검증하라.`
      );
      return;
    }

    // 2) 별도 컨텍스트(또는 경량 평가 호출)로 주관적/기능 기준 적대적 판정 (10편)
    const verdict = await ctx.evaluateWithSeparateGrader("feature_list.json 기준 E2E 충족 여부");
    if (verdict.status === "needs_revision") {
      revisionCount += 1;
      await ctx.followUp(`[Evaluator 반려 #${revisionCount}] ${verdict.feedback}`);
    }
  });
}
```

> **안목 비교 요약**: Deep Agents는 `RubricMiddleware`·`checkpointer`·`SandboxBackendProtocol`로 프로덕션 패턴을 빠르게 조립하고 `HarnessProfile`로 모델별 ablation을 선언 관리하기 좋다. 반면 Pi Agent는 미들웨어 17층의 추상화를 걷어내고 `agent_before_settle` 훅 30줄로 **"평가자가 언제 개입해 루프를 되돌리는가"**를 투명하게 해부할 수 있다. `[가설]`: 실전 팀이 둘 중 하나를 고를 때는 "프로덕션 기능 구축 속도(Deep Agents)" vs "코어 투명성과 직접 제어(Pi Agent)"의 우선순위로 결정해야 한다(`03-framework-comparison.md` §5).

---

## 3. 실전 실패 모드와 비용·지연 트레이드오프

### 3.1 원문 포스트모텀 부검 (`[원문 확인]`)
1. **Out-of-the-box QA 평가자의 관대함 (10편)**: 별도 `Evaluator` 에이전트를 붙였다고 끝이 아니다. 기본 모델을 튜닝 없이 투입하면 명백한 버그를 발견하고도 "경미한 결함이므로 통과"라며 스스로 합리화했다. 반드시 로그·트랜스크립트를 보며 채점 프롬프트와 `hard threshold`를 반복 튜닝해야 한다.
2. **시각·모달리티 사각지대 (9·10편)**: `Puppeteer MCP`는 브라우저 네이티브 `alert` 모달을 보지 못했고(9편), 브라우저 DAW 구축에서 `Evaluator`는 **소리를 들을 수 없어** 오디오 출력 품질을 DOM/코드로만 간접 추론해야 했다(10편).
3. **모델 신뢰 경계 안쪽 작업에 평가자 남용 (10편)**: `Evaluator` 루프는 비용을 최대 `20배+`(`$9 → $200`) 끌어올린다. 모델이 단독으로도 안정적으로 해내는 단순 CRUD에 풀 하네스를 얹으면 순수 낭비다.
4. **`Many hands` 라우팅 인지 부하 (11편)**: 단일 컨테이너의 직접 syscall 단순성을 버리고 여러 원격 샌드박스(`Many hands`)를 붙이면, 어느 환경에서 어떤 명령을 실행해야 하는지 모델의 라우팅 인지 부하가 증가한다.

### 3.2 비용·지연 트레이드오프 정리

| 설계 선택 | 비용 영향 | 지연 영향 | 도입 정당화 조건 |
|---|---|---|---|
| **2단계 `Initializer/Coding` (9편)** | 초기화 1회 추가, 이후 점진적 | 매 세션 스모크 테스트 시간 추가 | 단일 컨텍스트로 끝나지 않는 다중 세션·다중 기능 프로젝트 |
| **`Planner–Generator–Evaluator` (10편)** | 단독 대비 `10~20×` (`$9 → $200` / `$124.70`, `[원문 확인]`) | 수십 분 → 수 시간 (`3h50m ~ 6h`) | 작업이 **모델 단독 신뢰 경계 바깥**에 있고, 결함 있는 결과물보다 고비용 완성품이 가치가 클 때 |
| **Brain–Hands–Session 3분리 (11편)** | 영속 이벤트 로그 + 프록시 인프라 운영비 | **`p50 TTFT -60%`, `p95 TTFT -90%+`** (`[원문 확인]`) | 다중 사용자·장기 세션·장애 복구·자격증명 격리가 필수인 프로덕션 서비스 |

---

## 4. 모델 업그레이드 시 덜어낼 하네스 (Ablation 기준)

10편의 실측 사례(`Sonnet 4.5 → Opus 4.5 → Opus 4.6`)가 교과서적인 Ablation 로드맵을 제공한다(`[원문 확인]`).

| 하네스 부품 | `Sonnet 4.5` | `Opus 4.5` | `Opus 4.6` | 다음 세대 모델에서 검증할 Ablation 질문 |
|---|---|---|---|---|
| **강제 `Context Reset`** | 필수 (`context anxiety` 대응) | **제거** (자동 `compaction`으로 대체) | 불필요 | 장시간 세션에서 후반 조기 포기 현상이 재발하는가? |
| **`Sprint` 강제 분할** | 필수 | 필수 (10스프린트) | **제거** (연속 `Build` 2h7m 유지) | `Sprint contract` 없이도 멀티 파일 정합성과 기능 완결성이 유지되는가? |
| **`Planner` 에이전트** | 필수 | 필수 | **유지** (`under-scoping` 방지) | 짧은 프롬프트를 바로 줬을 때 모델이 요구사항을 축소(`under-scoping`)하는가? |
| **매 스프린트 반복 `Evaluator`** | 필수 | 필수 (스프린트마다 QA) | **축소** (빌드 말 `Single-pass QA`) | 단독 빌드 결과에서 치명적 결함 비율이 허용치 이하로 내려왔는가? |
| **`Session`/`Brain`/`Hands` 분리 & Vault 프록시** | 영구 불변식 | 영구 불변식 | 영구 불변식 | **제거 금지** — 모델 지능과 무관한 장애 복구·보안·TTFT 인프라 계약 |

> **LangChain Deep Agents 실무 적용**: `deepagents`의 `profiles/harness/`(`_anthropic_opus_4_7.py`, `_anthropic_sonnet_4_6.py` 등)는 `extra_middleware`·`excluded_middleware`·`excluded_tools`로 모델 세대별 스캐폴딩 on/off를 선언적으로 관리한다(`[1차 소스 확인]`). 단, `_REQUIRED_MIDDLEWARE`(`FilesystemMiddleware`, `SubAgentMiddleware`)는 제외 불가이므로 구조 자체를 더 단순화할 때는 그래프 레벨에서 조립해야 한다.

---

## 5. Design Critique 질문과 판단 가이드

### 질문 3-1. `Opus 4.5`용 10-스프린트 하네스를 최신 모델로 업그레이드할 때의 Ablation 실험 설계
> 당신의 팀은 `Opus 4.5` 기준으로 구축한 `Planner + 10-Sprint Generator + 매 스프린트 Playwright Evaluator + 강제 Context Reset` 하네스를 운영 중이다(앱 1개당 평균 `$180`, 5시간). 최신 프론티어 모델이 출시되어 하네스를 단순화하려 한다. **어떤 순서로 ablation 실험을 설계할 것이며, 각 단계에서 "제거 확정"을 내릴 정량 지표는 무엇인가?**

#### 함정 선택지
- *"최신 모델이니 `Planner`, `Sprint`, `Evaluator`를 한꺼번에 다 끄고 단일 프롬프트로 테스트하자."* → 실패했을 때 3개 중 어느 요소가 여전히 `load-bearing`인지 알 수 없고(10편 위반), 운 좋게 1개 데모가 통과해도 분산(`pass^3`) 붕괴를 놓친다.
- *"안전하게 하네스를 그대로 두고 모델 이름만 바꾸자."* → 불필요한 10-스프린트 왕복과 컨텍스트 리셋이 새 모델의 긴 일관성 추론을 쪼개 비용만 2배 이상 낭비한다.

#### 시니어 판단 가이드
1. **1단계 기준선 고정**: 동일 대표 태스크 `5~10개`(모두 모델 단독 경계 부근)와 동일 인프라에서 새 모델 + 기존 풀 하네스의 **(a) E2E 기능 통과율, (b) 디자인/완성도 루브릭 점수, (c) 비용($), (d) 소요 시간**을 기록한다.
2. **한 번에 하나씩 제거 순서 (가장 마찰이 큰 스캐폴딩부터)**:
   - **실험 A — `Context Reset` 제거** → 자동 `compaction`으로 대체. 후반부 조기 포기(`context anxiety`)나 기능 누락 증가 없으면 제거 확정.
   - **실험 B — `Sprint` 분할 제거** → 연속 `Build` 라운드 + 종료 시 `Single-pass QA`로 축소(`Opus 4.6` 패턴). 기능 통과율과 루브릭 점수가 기준선 대비 통계적으로 유의미하게 떨어지지 않고 비용·시간이 감소하면 제거 확정.
   - **실험 C — `Planner` 제거 여부 검증** → 짧은 프롬프트에서 기능 범위 축소(`under-scoping`)가 발생하면 `Planner`는 여전히 `load-bearing`이므로 유지 확정(10편에서 `Planner`는 `$0.46`으로 극도로 저렴하면서 레버리지가 큼).
   - **실험 D — `Evaluator` 조건부화** → 작업 난이도별로 분리해, 단순 작업에서는 제거하고 복합 UI/풀스택 작업에서만 최종 1회 QA로 유지한다.
3. **절대 건드리지 않는 불변식**: `feature_list.json`/외부 `Session` 로그, 실제 브라우저/테스트 오라클 실행, `Vault + Proxy` 자격증명 격리는 ablation 대상에서 제외한다.
