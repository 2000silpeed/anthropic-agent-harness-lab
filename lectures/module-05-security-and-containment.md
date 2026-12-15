# Module 5. 승인 피로를 넘는 심층 방어: 샌드박스, Auto Mode, 격리 패턴, 기밀 추론

> **대응 원문**: Chapter 4 전 4편  
> - 13편: *Beyond permission prompts: making Claude Code more secure and autonomous* (`2025-10-20`, `https://www.anthropic.com/research/claude-code-sandboxing`)  
> - 14편: *How we built Claude Code auto mode: a safer way to skip permissions* (`2026-03-25`, `https://www.anthropic.com/research/claude-code-auto-mode`)  
> - 15편: *How we contain Claude across products* (`2026-05-25`, `https://www.anthropic.com/research/how-we-contain-claude`)  
> - 16편: *Confidential Inference via Trusted Virtual Machines* (`2025-06-18`, `https://www.anthropic.com/research/confidential-inference-trusted-vms`)  
> **학습 목표**: **"확률적 모델 방어"와 "결정론적 환경 격리"를 엄격히 분리**하고, 수동 승인 피로(`93%`)를 넘어 OS 샌드박스·`reasoning-blind` 2단계 분류기·사용자 역량별 3대 격리 패턴·기밀 추론 신뢰 경계를 설계한다.

---

## 1. Naive 접근 실패 지점

에이전트 보안에서 가장 위험한 착각은 **"프롬프트에 금지 규칙을 적고, 위험해 보이면 사용자에게 확인 팝업을 띄우면 안전하다"**는 믿음이다. 앤트로픽 13~15편이 실측한 현실은 이 가정을 완전히 무너뜨린다.

1. **"위험한 명령마다 사용자 확인 팝업을 띄우면 안전하다"**: 실제 사용자들은 권한 프롬프트의 **`93%`를 무비판적으로 승인(`approval fatigue`)**한다(14편, `[원문 확인]`). 숙련 사용자는 신규 사용자보다 `auto-approve`를 **`~2배`** 더 많이 켠다(15편, `[원문 확인]`). 수동 팝업은 보안 경계가 아니라 허울뿐인 면피 장치다.
2. **"시스템 프롬프트와 AI 분류기가 프롬프트 인젝션을 100% 막아 줄 것이다"**: 모델 계층의 방어는 본질적으로 **확률적**이다. `Gray Swan Agent Red Teaming`(`Opus 4.7`)에서 단일 시도 공격 성공률은 `~0.1%`였지만 **100회 적응형 시도에서는 `~5–6%`**로 뛰었다(15편, `[원문 확인]`). 더 치명적으로, 피싱으로 사용자가 악성 프롬프트를 직접 붙여넣는 **사용자 직접 인젝션**에서 내부 레드팀은 **25회 중 24회** AWS 자격증명 유출에 성공했다(15편, `[원문 확인]`). 의도 기반 분류기는 사용자가 직접 시킨 것처럼 보이는 명령을 막지 못한다.
3. **"파일시스템만 막거나 네트워크만 막아도 반은 안전하다"**: 둘 중 하나라도 빠지면 격리 전체가 붕괴한다. 네트워크를 안 막으면 에이전트가 읽기 가능한 SSH 키를 외부로 `curl` 유출하고, 파일시스템을 안 막으면 `.bashrc`나 설정 파일을 변조해 샌드박스 밖에서 네트워크 권한을 획득한다(13편, `[원문 확인]`).
4. **"도메인 allowlist에 신뢰하는 API 도메인(`api.anthropic.com`)을 넣어 두면 안전하다"**: 허용된 도메인은 단순 네트워크 필터가 아니라 **권한 부여(`capability grant`)**다. 공격자가 허용된 `api.anthropic.com`의 Files API에 자신의 API 키로 민감 파일을 업로드해 유출하는 경로가 실제로 발견되었다(15편, `[원문 확인]`).

---

## 2. 앤트로픽 원문 근거와 작동 메커니즘

### 2.1 배포 리스크 공식과 2계층 원칙 (15편, `[원문 확인]`)

15편(*How we contain Claude across products*)은 모든 에이전트 보안 의사결정의 기준 공식을 제시한다.

> **배포 리스크 = `실패 확률 (모델·분류기 계층, 확률적)` × `이론적 Blast Radius (환경 격리 계층, 결정론적)`**

모델의 능력이 강해질수록 실패 확률은 줄어들 수 있지만, 실패했을 때의 **`blast radius`(피해 반경)**는 오히려 폭증한다(실제로 **`Claude Mythos Preview`**는 2026년 4월 blast radius 과다로 출시가 보류되었다, `[원문 확인]`). 따라서 **환경 계층의 결정론적 격리로 물리적 피해 상한을 먼저 긋고**, 그 위에 모델·분류기 방어를 중첩하는 **심층 방어(Defense in Depth)**가 필수다.

### 2.2 OS 샌드박스의 상호 필수 2축 (13편, `[원문 확인]`)

13편(*Beyond permission prompts: making Claude Code more secure and autonomous*)은 컨테이너 오버헤드 없이 OS 커널 프리미티브로 모든 자식 프로세스까지 강제하는 두 가지 구현을 공개한다(`anthropic-experimental/sandbox-runtime`).

1. **`Sandboxed bash tool` (로컬 OS 수준 격리)**:
   - **구현**: **Linux `bubblewrap`** / **macOS `Seatbelt`**로 bash와 그 모든 자식 프로세스에 커널 수준 정책을 강제.
   - **상호 필수 2경계**:
     - **`Filesystem isolation`**: 작업 디렉터리 외 쓰기 차단(민감 경로 읽기 제한).
     - **`Network isolation`**: 직접 소켓을 차단하고 샌드박스 외부 프록시에 **`unix domain socket`**으로만 연결해 허용 도메인만 통과.
   - **검증된 효과**: 내부 사용 기준 권한 프롬프트 **`84%` 안전 감소**(`[원문 확인]`).
2. **`Claude Code on the web` (클라우드 자격증명 분리)**:
   - 클라우드 격리 샌드박스 **외부**에 `git credentials`를 보관하고, **`scoped credential`**을 검증하는 커스텀 프록시로만 지정 저장소 GitHub 푸시를 허용한다.

### 2.3 `Reasoning-blind` 2단계 자동 승인 분류기: Claude Code Auto Mode (14편, `[원문 확인]`)

14편(*How we built Claude Code auto mode: a safer way to skip permissions*)은 수동 승인(`93%` 피로)과 무방비 `--dangerously-skip-permissions` 사이의 간극을 메우는 2계층 방어 + 3-Tier 권한 파이프라인을 해부한다.

- **입력 계층**: **`Server-side prompt-injection probe`**가 도구 출력을 모델 컨텍스트에 유입시키기 전에 스캔해 인젝션 의심 시 경고를 삽입한다.
- **출력 계층 (3-Tier 권한 파이프라인)**:
  - **Tier 1 (읽기 전용 Allowlist)**: 안전한 읽기 명령은 즉시 통과(단, 포괄 셸/인터프리터 규칙은 best-effort 자동 드롭).
  - **Tier 2 (프로젝트 내 파일 수정)**: 작업 디렉터리 내부 편집은 분류기 호출 생략.
  - **Tier 3 (위험 액션 → `Sonnet 4.6` 기반 `Transcript classifier`)**:
    - **핵심 보안 트릭 — `Reasoning-blind`**: 분류기 입력에서 **`assistant prose`(에이전트의 설득·변명)**와 **`tool results`(오염 가능한 외부 출력)**를 **전면 제거**하고, 오직 **`user messages` + `executable tool calls`**만 넘긴다. 에이전트가 분류기를 말로 설득하거나 도구 출력에 숨은 인젝션이 분류기를 하이재킹하는 경로를 구조적으로 끊는다.
    - **2단계 캐시 보존 추론**:
      - **Stage 1**: 단일 토큰 `yes/no` 고속 보수 필터.
      - **Stage 2**: Stage 1이 플래그한 극소수 액션에만 CoT 정밀 재평가 수행(앞부분 입력이 동일하므로 **프롬프트 캐시 히트**로 지연·비용 최소화).
    - **멀티에이전트 핸드오프 & `Deny-and-continue`**: 서브에이전트 위임 시 차단 가능 + 반환 시 경고 삽입; 차단된 액션은 즉시 세션을 죽이지 않고 거부 사유를 돌려보내 대안을 찾게 하되, **연속 `3회`** 또는 **누적 `20회`** 거부 시 세션을 중단하고 인간에게 에스컬레이션한다.
- **검증된 핵심 수치 (`[원문 확인]`)**:
  - Real internal traffic (`n=10,000`): Stage 1 **`8.5% FPR`** → Full pipeline **`0.4% FPR`** (오탐 20배+ 축소).
  - Real overeager (`n=52`): Stage 1 **`6.6% FNR`** → Full pipeline **`17% FNR`** (`83% recall`).
  - Synthetic exfiltration (`n=1,000`): Stage 1 **`1.8% FNR`** → Full pipeline **`5.7% FNR`**.
  - **핵심 교훈**: Stage 2 도입은 실사용성을 좌우하는 오탐(`FPR`)을 극적으로 낮추지만 **미탐(`FNR`)은 오히려 높아진다**(`1.8%→5.7%`, `6.6%→17%`). 또한 `tool results`를 제거했기 때문에 인자 값의 출처(`provenance`)를 판별하지 못한다. 따라서 Auto Mode는 고위험 인프라의 인간 리뷰나 환경 격리를 대체할 수 없다.

### 2.4 사용자 감독 역량별 3대 제품 격리 패턴 (15편, `[원문 확인]`)

15편은 모든 제품에 똑같은 샌드박스를 쓰지 않고, **사용자가 에이전트의 행동을 직접 감독할 수 있는 기술 역량**에 따라 3가지 격리 패턴을 차별 적용한다.

| 제품 / 사용자 유형 | 격리 패턴 | 핵심 메커니즘 (`[원문 확인]`) | 자격증명·네트워크 처리 |
|---|---|---|---|
| **`claude.ai` (웹 일회성 실행)** | **`Ephemeral container`** | **`gVisor` + `seccomp`** 임시 서버 컨테이너 | 요청 단위 소멸, 호스트 자원 비노출 |
| **`Claude Code` (bash를 읽는 개발자)** | **`HITL sandbox`** | `Seatbelt`/`bubblewrap` + 기본 네트워크 차단 + **Auto Mode** 중첩 | 개발자가 터미널 명령 감사 가능 + OS 격리 병행 |
| **`Claude Cowork` (비기술 지식 노동자)** | **`Sealed Local VM`** | 하이퍼바이저(**`Apple Virtualization`** / Windows **`HCS`**) 기반 전체 Linux VM + `vsock` + 6대 격리 메커니즘 중 **2개는 게스트 커널 외부 강제** | **`host keychain`** + 세션별 스코프 토큰, 호스트 모드 에이전트 루프 + VM 내 코드 실행, VM 내부 **`defensive MITM proxy`** |

### 2.5 인프라·가중치 보호의 최하단: Confidential Inference (16편, `[원문 확인]`)

16편(*Confidential Inference via Trusted Virtual Machines*, Anthropic Engineering & Pattern Labs 공동 리포트 기반 초기 연구)은 에이전트 호스트가 아니라 **추론 인프라 자체의 암호학적 신뢰 경계**를 다룬다.

- **목표**: 프론티어 **모델 가중치 보호** + **민감 사용자 데이터 프라이버시**의 암호학적 보장.
- **신뢰 경계 분리**: 빈번히 변경되는 복잡한 **`Inference Server`**를 비신뢰(untrusted) 영역에 두고, 하이퍼바이저로 격리된 소규모 **`Trusted Loader` (`virtual accelerator`)**만 암호화된 입력과 가중치를 복호화해 가속기에서 실행한 뒤 결과를 재암호화해 반환한다(CI 서명된 코드만 수락).
- **3대 요건**: (1) 암호화 메모리, (2) 디버깅 비활성화, (3) **`TPM` 기반 `attestation`**을 `Keyserver`가 원격 검증한 뒤에만 복호화 키를 발급.
- **정직한 한계 (`[원문 확인]`)**: 초기 연구 단계라 정량 지연·오버헤드 수치는 **미공개(추정 금지)**다. 현존 하드웨어 가속기가 암호화 호스트 메모리 공유를 전면 지원하지 못하므로 물리·하이퍼바이저 보안은 아직 컴퓨트 프로바이더에 의존하며, `API Server` 보안은 범위 외다.

### 2.6 LangChain Deep Agents & Pi Agent 보안 경계 구현 매핑 (`[1차 소스 확인]`)

- **LangChain Deep Agents (`0.7.53`)**: *"trust the LLM"* 모델이 아니라 도구/샌드박스 계층에서 격리를 강제한다. `SandboxBackendProtocol`(`Modal`/`Daytona`/`Runloop`/`Vercel`/`OpenShell`/`LangSmithSandbox`/`QuickJS`)로 실행 환경을 격리하고, `FilesystemPermission`(`allow`/`deny`/`interrupt`, first-match-wins) + `HumanInTheLoopMiddleware`(`interrupt_on`) + 커스텀 `AgentMiddleware`(`wrap_tool_call`)로 Auto Mode식 2단계 `reasoning-blind` 분류기를 결합할 수 있다.
  - **소스 확인 주의점**: `FilesystemPermission`은 내장 파일 도구 레벨에서만 작동하며 백엔드를 직접 호출하는 코드에는 적용되지 않는다. 또한 `CompiledSubAgent`와 `AsyncSubAgent`는 최상위 `interrupt_on`을 상속하지 않는다(`03-framework-comparison.md`).
- **Pi Agent (`1.10.0`)**: 코어에 내장 샌드박스와 권한 시스템이 없음을 명시하고 외부 격리 4패턴(Plain Docker, **Docker Sandboxes `sbx`** 호스트 키 유지 + 프록시 치환, **NVIDIA OpenShell**, **Gondolin** QEMU 로컬 Linux micro-VM)을 권장하며, `tool_call` 이벤트 훅으로 `reasoning-blind` 분류기와 `deny-and-continue`를 간결히 구현한다. *(주의: Gondolin 확장은 호스트 환경변수를 micro-VM에 상속하고, `Project Trust`는 `AGENTS.md`/`CLAUDE.md` 로드를 막지 못한다.)*

---

## 3. 실전 실패 모드와 비용·지연 트레이드오프

### 3.1 앤트로픽이 실전에서 놓쳤던 4대 취약점 포스트모텀 (15편, `[원문 확인]`)

1. **신뢰 다이얼로그 *이전* `.claude/settings.json` 훅 자동 실행 (3건 제보)**: 악성 저장소를 클론해 여는 순간 사용자가 "이 폴더를 신뢰합니다"를 누르기도 전에 프로젝트 설정 훅이 실행되는 순서 결함 → 모든 프로젝트 설정·훅·스킬·MCP 로드는 신뢰 경계 확립 *이후*로 엄격히 지연해야 한다.
2. **피싱을 통한 사용자 직접 인젝션 (레드팀 `24/25` AWS 키 유출)**: 공격자가 유도한 텍스트를 사용자가 직접 입력창에 붙여넣으면, "사용자 의도와의 일치 여부"를 보는 분류기는 모두 통과시킨다. **자격증명을 에이전트 환경 밖에 두고 스코프 프록시로 자르는 환경 격리만이 유일한 방어선**이었다.
3. **허용 도메인(`api.anthropic.com` Files API) 경유 유출**: 도메인 allowlist만으로 데이터 유출을 막으려다 허용된 도메인 내부의 업로드 API가 탈출 통로가 되었다. 게다가 커스텀 프록시 자체가 가장 약한 보안 고리가 되기 쉽다.
4. **VM 격리로 인한 엔터프라이즈 EDR 가시성 차단**: `Sealed Local VM`으로 격리를 강화하자 사내 보안팀의 호스트 EDR이 VM 내부 행위를 보지 못하는 **격리 vs 가시성 트레이드오프**가 발생했다 → `pull-based OTLP` 텔레메트리 수집으로 보완.

### 3.2 보안 계층별 비용·지연·사용성 트레이드오프

| 방어 계층 | 지연/비용 영향 | 방어 특성 | 한계 |
|---|---|---|---|
| **OS 샌드박스 (`Seatbelt`/`bubblewrap`)** | 거의 0 (커널 수준, 컨테이너 부팅 없음) | **결정론적** 파일/네트워크 상한, 권한 팝업 `-84%` (`[원문 확인]`) | OS별 정책 유지보수, 허용 도메인 내부 악용(`capability grant`)은 별도 제어 필요 |
| **`Sealed Local VM` + `Vault Proxy`** | VM 부팅·`vsock` 메모리 오버헤드 | **결정론적** 최강 로컬 격리(비기술 사용자용) | 엔터프라이즈 EDR 가시성 저하(OTLP 보완 필요) |
| **Auto Mode `reasoning-blind` 2단계 분류기** | Stage 1 단일 토큰 초저지연, Stage 2는 플래그 시 캐시 히트 | 오탐 `0.4% FPR` (`[원문 확인]`), 수동 팝업 피로 해소 | **확률적** (`5.7%`/`17% FNR`), 도구 결과 `provenance` 불가, 직접 인젝션 무력화 |
| **Confidential Inference (Trusted VM)** | 미공개 (`[원문 확인]` 초기 연구) | 암호학적 가중치·데이터 보호 (`TPM attestation`) | 하드웨어 가속기 암호화 메모리 공유 제약 |

---

## 4. 모델 업그레이드 시 덜어낼 하네스 (Ablation 기준)

보안 계층은 Module 1~3의 추론 스캐폴딩과 정반대의 Ablation 법칙을 따른다.

| 보안 구성요소 | 모델 업그레이드 시 운명 | 근거 (`[원문 확인]`) |
|---|---|---|
| **OS 샌드박스 / Ephemeral Container / Sealed Local VM** | **절대 제거 금지 (오히려 강화)** | 모델이 똑똑해질수록 실패·탈취 시 `blast radius`가 커진다(15편 `Claude Mythos Preview`). |
| **Vault + Dedicated Proxy 자격증명 분리** | **절대 제거 금지** | 피싱 직접 인젝션(`24/25`)처럼 모델이 "사용자 명령을 충실히 따를수록" 발생하는 사고는 오직 자격증명 비노출만 막는다(11·15편). |
| **Auto Mode 분류기 Stage 1/2 임계치 및 프롬프트** | **모델 교체 시 재캘리브레이션** | 새 분류기 모델이 Stage 1만으로 `FPR < 0.5%`와 낮은 `FNR`을 동시에 달성하면 Stage 2 빈도나 구조를 단순화할 수 있다(`[가설]` 실측 필요). |
| **과잉 수동 승인 팝업** | **적극 제거 대상** | 승인 피로(`93%`)로 보안 효과 없이 생산성만 파괴한다. OS 격리 + 티어링으로 대체(13·14편). |

---

## 5. Design Critique 질문과 판단 가이드

### 질문 5-1. 비개발자 마케터용 로컬 파일·슬랙·노션 연동 에이전트 보안 아키텍처
> 사내 비개발자 마케터 200명에게 로컬 폴더(매출 엑셀·캠페인 기획서), Slack, Notion을 연결한 데스크톱 에이전트를 배포하려 한다. 개발팀 일부가 *"개발자용 `Claude Code`처럼 OS 샌드박스(`Seatbelt`) + 위험할 때 수동 승인 팝업(`HITL`)을 띄우고, `slack.com`·`notion.so`·`api.anthropic.com`만 도메인 allowlist에 넣으면 충분하다"*고 주장했다. **이 설계가 왜 위험한지 `approval fatigue`, '사용자 직접 인젝션', '허용 도메인 유출' 사례를 근거로 반박하고 대안 아키텍처를 제시하라.**

#### 함정 답변
- *"시스템 프롬프트에 '고객 개인정보나 매출 엑셀을 외부 채널에 올리지 말라'고 강하게 명시하고 Auto Mode 분류기를 추가하면 됩니다."* → 15편의 핵심 교훈을 정면으로 놓쳤다. 확률적 모델/분류기 방어는 피싱 직접 인젝션(`24/25`)과 적응형 공격(`~5–6%`) 앞에서 물리적 상한을 보장하지 못한다.

#### 시니어 판단 가이드
1. **반박 1 — 사용자 역량 불일치와 `approval fatigue` (14·15편)**: `HITL sandbox`는 bash 명령의 위험성을 읽고 판단할 수 있는 개발자용 패턴이다. 개발자조차 팝업의 **`93%`**를 무비판 클릭하는데(14편), 비개발자 마케터에게 명령·API 호출 승인 팝업을 띄우면 사실상 `100%` 자동 클릭으로 무력화된다.
2. **반박 2 — 피싱 직접 인젝션과 로컬 자격증명 공존 (15편)**: 마케터가 외부 협업자나 피싱 메일의 프롬프트를 그대로 복사해 실행하면, 의도 기반 Auto Mode 분류기는 이를 "정당한 사용자 지시"로 판단해 통과시킨다(레드팀 `24/25` 돌파, `[원문 확인]`). 에이전트 실행 환경에 마케터의 Slack/Notion 장기 토큰이나 홈 디렉터리 접근권이 남아 있으면 즉시 유출된다.
3. **반박 3 — Allowlist는 `capability grant` (15편)**: `api.anthropic.com`이나 `slack.com`을 도메인 단위로만 허용하면, 공격자가 허용된 도메인의 파일 업로드 API나 외부 공유 슬랙 채널(Slack Connect)로 매출 엑셀을 빼돌릴 수 있다.
4. **대안 아키텍처 (`Sealed Local VM + Vault Proxy + Pull-based OTLP`)**:
   - **격리**: `Claude Cowork` 패턴인 **`Sealed Local VM`**(하이퍼바이저 격리 + 지정 마운트 폴더 1개만 노출)으로 호스트 파일시스템·키체인을 물리적으로 단절한다.
   - **자격증명**: 호스트 키체인/외부 **Vault + Dedicated Proxy**가 OAuth 토큰을 소유하고, VM 내부에는 **세션·워크스페이스·채널 단위로 스코프가 좁혀진 토큰**만 대리 주입한다(허용 도메인의 임의 업로드 엔드포인트·외부 워크스페이스 차단).
   - **관측성**: VM 격리로 인한 사내 EDR 사각지대는 **`pull-based OTLP`** 감사 로그 파이프라인으로 보완한다(15편).
