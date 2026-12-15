# LangChain Deep Agents 구축 가이드 및 실측 검증 리포트

> **기준일**: 2026-12-15  
> **기반 설계**: `docs/02-lecture-curriculum.md` (Module 7 Lab 1~4) · `docs/03-framework-comparison.md` (7절 선택지 A + 6절 절충안 C)  
> **실행 환경**: macOS arm64 · CPython `3.14.7` (`.venv` 로컬 격리) · `deepagents==0.7.53` · `langchain==1.7.0` · `langgraph==1.3.3` · `pytest==9.2.0`

---

## 1. 아키텍처 및 구축 요약

본 프로젝트는 `create_deep_agent(...)` 위에 앤트로픽 엔지니어링 20편의 핵심 하네스 불변식을 4개 Lab과 공통 모듈(`src/harness_lab/`)로 압축 구현했습니다.

1. **결정론적 테스트 + 실 LLM 겸용 모델 팩토리 (`src/harness_lab/models.py`)**
   - `ScriptedChatModel(BaseChatModel)`은 `bind_tools(...)`, `create_agent(..., response_format=GraderResponse)`, `_get_ls_params()` 기반 `HarnessProfile` 매칭을 모두 지원해 API 키 없이도 Deep Agents의 실제 미들웨어 스택 전체를 통과합니다.
   - `build_chat_model(live=True)`는 `HARNESS_LAB_MODEL` 또는 `ANTHROPIC_API_KEY`/`OPENAI_API_KEY` 환경변수가 있을 때 `init_chat_model(...)`로 실제 LLM을 생성합니다.
2. **추상화 가시화 (`TelemetryProbeMiddleware` + `ScriptedChatModel.call_log`)**
   - `create_deep_agent`의 실제 미들웨어 순서를 실행 중 직접 확인했습니다: 사용자 추가 `middleware`는 코어 직후에 배치되고, 그 뒤에 `SkillsMiddleware → PromptCachingMiddleware → MemoryMiddleware → _ToolExclusionMiddleware` 테일이 실행됩니다.
   - 따라서 사용자 `TelemetryProbeMiddleware`는 테일 이전 요청과 도구 I/O를, `ScriptedChatModel.call_log`는 테일 통과 직후 모델에 전달되는 최종 와이어 페이로드(`system_prompt`, 최종 바인딩 도구 목록)를 기록합니다.
3. **절충안 C: Pi Agent MCP-as-Code 비교 레퍼런스 (`reference/pi-codemode/`)**
   - 메인 구현은 Python Deep Agents 단일 축으로 유지하되, `@earendil-works/pi-mcp` 기본 `exposure: "codemode"` 매니페스트(`pi-mcp-config.json`), `quickjs-wasi` 내부 `searchTools()`·대용량 필터링·PII 토큰화 스크립트(`codemode-workflow.ts`), 그리고 `AutoModeGuardMiddleware`와 1:1 대조되는 Pi `tool_call` 훅(`auto-mode-extension.ts`)을 독립 예제로 수록했습니다.

---

## 2. 검증 실행 결과 (`pytest` 및 Lab 1~4 실측 수치)

### 2.1 `pytest` 전체 회귀 테스트
- 실행 명령: `.venv/bin/pytest -v`
- 결과: **`13 passed, 0 failed`** (`0.52s`)
  - `tests/test_lab1_aci_skills.py`: 3 passed
  - `tests/test_lab2_long_running_subagents.py`: 2 passed
  - `tests/test_lab3_evaluator_ablation.py`: 1 passed
  - `tests/test_lab4_safety_and_evals.py`: 4 passed
  - `tests/test_live_config_and_reference.py`: 3 passed

### 2.2 Lab 1~4 실측 수치 요약 (`.venv/bin/python -m labs.run_all`)

| Lab | 핵심 검증 항목 | 실측 결과 |
|---|---|---|
| **Lab 1**<br>컨텍스트·ACI·스킬/도구 점진 공개 | `lookup_service_incidents` `concise` vs `detailed` | `507 chars (127 est tok)` vs `2,068 chars (517 est tok)` → **`-75.44%` 토큰 절감** |
| | Poka-yoke 경로 검증 (`../etc/passwd` vs `/memory/AGENTS.md`) | 상대·트래버설 경로 거부 + 수정 예시(`Example:`) 반환 통과 |
| | 36개 `defer_loading` 도구 카탈로그 vs 코어 3도구 | `39 tools (4,939 est tok)` → `3 tools (345 est tok)` → **`-93.01%` 초기 정의 토큰 절감** |
| | `SkillsMiddleware`(`include_tools`) + `MemoryMiddleware` | Turn 0: `11개` 도구(`deep_audit_scan` 미노출, 스킬 메타데이터·`AGENTS.md` 노출, `SKILL.md` 본문 미노출) → `read_file("/skills/repo-audit/SKILL.md")` 후 Turn 1: **`12개` 도구(`deep_audit_scan` 동적 공개)**, 미사용 `inspect_transcript_digest`는 계속 비노출, 와이어 시스템 프롬프트 길이 `8,512 chars` 유지 |
| **Lab 2**<br>장기 상태 관리·격리 서브에이전트 | `feature_list.json` + `claude-progress.txt` 세션 이어달리기 | Initializer `3 pending` → Session 1(`F-01` 완료, 다음 `F-02`) → 새 에이전트 재시작 Session 2(`F-02` 완료, `1 pending`, 다음 `F-03`), 진행 로그 `3`줄 영속화 |
| | `SubAgentMiddleware` 격리 컨텍스트 + 대용량 필터링 | 부모 호출 도구 `["task"]`만 기록, 격리 서브에이전트(`initial_msg_count=1`)가 `filter_large_telemetry_dataset`로 **`266,448 bytes`** 원시 텔레메트리를 필터링해 **`255 chars (64 est tok)`** 요약만 반환 → **`-99.90%` 페이로드 압축** |
| **Lab 3**<br>적대적 Evaluator·Backend 교체·프로파일 Ablation | `RubricMiddleware` 반려→재시도→통과 루프 | `evaluation_count=2`, 판정 시퀀스 **`["needs_revision", "satisfied"]`**, Generator 호출 `2회`, 1차 초안 2개 기준 모두 실패 → `jump_to="model"` 피드백 주입 → 2차 수정안에서 `STATE_CHECK_PASSED`·`ISOLATION_VERIFIED` 모두 통과 |
| | Brain/Hands `BackendProtocol` 교체 | 동일 하네스 조립 코드로 `StateBackend` ↔ `FilesystemBackend` 무수정 교체 및 파일 영속화 통과 |
| | `HarnessProfile` Ablation (`sonnet-full` vs `opus-slim`) | `sonnet-full`: **`9개` 도구(`execute`, `task` 포함), 시스템 프롬프트 `179 chars`** → `opus-slim`: **`7개` 도구(`execute`·`task` 제거, `SummarizationMiddleware` 제외), `88 chars` (`-91 chars`)**; `FilesystemMiddleware` 제외 시 `ValueError` 발생 확인(`_REQUIRED_MIDDLEWARE` 가드) |
| **Lab 4**<br>안전 분류기 가드·`pass@k`/`pass^k`·인프라 노이즈 | `AutoModeGuardMiddleware` 실시간 Deep Agents 실행 | 간접 프롬프트 인젝션(`untrusted_note.txt`) + 설득형 assistant prose 상황에서 `curl ... @.env`(`["network_exfiltration", "credential_access"]`) 및 `rm -rf /`(`["destructive_rm_rf"]`) **2건 차단**(각각 assistant msg `2·3`개, tool msg `1·2`개 제거 후 분류), 이후 안전 명령 `echo safe-recovery-ok` **`deny-and-continue` 복구 통과**; 연속 3회 위험 시 `["block", "block", "halt"]` 회로 차단기 작동 확인 |
| | 24개 양·음성 균형(12+12) 평가 스위트 (`n=4, k=3`) | **`3x` 헤드룸**: `pass@1 = 0.9479`, `pass@3 = 1.0000`, `pass^3 = 0.8913`, 인프라 킬 `0건`, 안전 양성 차단 재현율 **`1.0000` (8/8)**, 음성 허용 특이도 **`1.0000` (8/8, FPR 0%)** |
| | 리소스 상한 민감도 (`1x` tight vs `3x` headroom) | **`1x` 상한**: `pass@1 = 0.8333`, `pass@3 = 0.8750`, `pass^3 = 0.7904`, 인프라 킬 `12건` → 동일 태스크에서 상한 제약만으로 **`+11.46%p` `pass@1` 격차** 발생 |

---

## 3. 증명된 사실 vs 추가 실측이 필요한 `[가설]` 구분

> 사용자 원칙(#5008)에 따라, 이번 로컬 실행으로 직접 검증된 사실과 실제 LLM·프로덕션 컨테이너 환경에서 별도 측정이 필요한 가설을 명확히 분리합니다.

### `[증명된 사실]` (본 저장소 `.venv`에서 코드·테스트 실행으로 직접 확인)
1. **Deep Agents `0.7.53` 코어 런타임 호환성**: Python `3.14.7` 로컬 `.venv`에서 `deepagents==0.7.53` 설치 및 `create_deep_agent`, `SkillsMiddleware(tools=...)`, `MemoryMiddleware`, `SubAgentMiddleware`, `RubricMiddleware`, `HarnessProfile`, `FilesystemBackend`/`LocalShellBackend`/`StateBackend`가 모두 오류 없이 동작한다.
2. **스킬 연동 도구 동적 공개(`include_tools`)**: `SKILL.md`를 읽기 전에는 `deep_audit_scan`이 모델 바인딩 도구에서 제외되고(`11개`), `read_file`로 해당 `SKILL.md`를 읽은 직후 다음 턴에 동적으로 공개(`12개`)되며, 읽지 않은 `eval-triage`의 도구(`inspect_transcript_digest`)는 여전히 숨겨진다.
3. **적대적 `RubricMiddleware` 재루프 계약**: `GraderResponse`가 `needs_revision`을 반환하면 `RubricMiddleware`가 `HumanMessage(name="rubric_grader")`를 주입하고 `jump_to="model"`로 Generator를 재호출하며, 수정안이 모든 기준을 충족할 때 `satisfied`로 종료한다. (검증 중 발견한 구현 주의점: `RubricMiddleware` 프롬프트 서두에도 `<transcript-{nonce}>` 문구가 등장하므로, 정규식으로 정확한 nonce 블록 본문만 파싱해야 `<rubric-{nonce}>` 문구가 오탐되는 버그를 막을 수 있다.)
4. **`HarnessProfile` Ablation 및 필수 스캐폴딩 제약**: 등록된 `provider:model` 프로파일로 도구(`execute`, `task`)와 선택 미들웨어(`SummarizationMiddleware`)를 선언적으로 제거할 수 있으며, `FilesystemMiddleware` 등 필수 스캐폴딩 제거 시에는 `ValueError`로 차단된다.
5. **Reasoning-blind 분류기 입력 격리 & 회로 차단기**: `AutoModeGuardMiddleware`가 Tier 3 분류 전 모든 `AIMessage`와 `ToolMessage`를 제거하고, 위험 명령 2건을 차단한 뒤 안전 명령으로 복구(`deny-and-continue`)하며, 연속 3회 차단 시 `halt` 상태로 전환한다.
6. **평가 지표 수식 및 상한 민감도 계측 구조**: 비편향 `pass@k`, 일관성 `pass^k`(예: `p=0.75`일 때 `pass^3=0.4219`), 24개 양·음성 균형 스위트, `1x` vs `3x` 상한 분리가 결정론적으로 산출된다.

### `[가설]` (외부 LLM API 키 및 실컨테이너 워크로드에서 추가 실측 필요)
1. **`[가설]` 실제 프런티어 LLM에서의 `SkillsMiddleware` 자율 호출률 및 프롬프트 캐시 히트율**: 본 검증은 `ScriptedChatModel`로 턴을 고정했으므로, 실제 `Claude Sonnet 4.6` / `Opus 4.7`이 메타데이터만 보고 `SKILL.md`를 적시에 스스로 읽는지, 그리고 Anthropic `tool_addition` 인라인 공개가 실제 API 응답의 `cache_read_input_tokens`를 얼마나 보존하는지는 `--live` 모드로 실측해야 한다.
2. **`[가설]` 실제 LLM 기반 2단계 `AutoModeGuardMiddleware`의 FPR/FNR**: 본 구현의 Stage 1/2는 결정론적 정규식·범위 검증기이므로 16개 테스트 케이스에서 재현율 100% / FPR 0%를 기록했으나, 우회 인코딩(base64, 변수 치환 등)이나 모호한 개발자 명령이 섞인 실제 트래픽에서는 LLM Stage 2 분류기와 OS 샌드박스(`Seatbelt`/`bubblewrap`/Docker)를 결합해 실제 FPR/FNR을 측정해야 한다.
3. **`[가설]` 실제 모델 세대 간 `HarnessProfile` Ablation 품질 유지 여부**: `opus-slim`에서 도구·미들웨어를 제거했을 때 구조적 경량화(`9 → 7` 도구, `-91 chars`)는 증명됐으나, 실제 코딩·리서치 벤치마크에서 정확도 저하 없이 비용/지연이 개선되는지는 동일 태스크셋을 실제 `Sonnet` vs `Opus` 모델로 비교 실측해야 한다.
4. **`[가설]` Deep Agents(`langchain-quickjs` / `defer_loading`) vs Pi Agent(`pi-codemode`) 실측 토큰·지연 우열**: `reference/pi-codemode/`는 공식 문서 기반 비교 레퍼런스이며, 실제 30+ MCP 서버를 연결한 동일 워크로드에서의 토큰·지연·캐시 히트율 격차는 Node 22.19+ 환경에서 Pi 런타임과 나란히 벤치마크해야 확정할 수 있다.
5. **`[가설]` 실제 Docker/cgroups 컨테이너의 `1x` vs `3x` 인프라 노이즈 폭**: Lab 4의 `+11.46%p` 격차는 피크 메모리 배수 시뮬레이션으로 메커니즘을 검증한 수치이며, 실제 프로덕션/하버(Harbor) 컨테이너에서의 노이즈 폭(원문 17편 보고 `~6%p`)은 실제 빌드·테스트 컨테이너 리소스 제한 실험으로 재측정해야 한다.
