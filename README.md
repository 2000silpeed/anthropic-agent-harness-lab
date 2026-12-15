# Anthropic Agent Harness Lab (`LangChain Deep Agents` 구현체)

앤트로픽 엔지니어링 20편(`docs/01-source-analysis.md`)과 한국어 강의 커리큘럼(`docs/02-lecture-curriculum.md` Module 7 Lab 1~4), 그리고 프레임워크 비교안(`docs/03-framework-comparison.md` 7절 **선택지 A + 절충안 C**)을 **실제로 실행·검증 가능한 `deepagents` (Python) 프로젝트**로 구축한 실습 저장소입니다.

- **메인 구현**: LangChain Deep Agents (`deepagents==0.7.53`, `langchain==1.7.0`, `langgraph==1.3.3`)
- **비교 레퍼런스(절충안 C)**: Pi Agent (`@earendil-works/pi-codemode`, `@earendil-works/pi-mcp`) MCP-as-Code 패턴 및 `tool_call` 훅 대조 코드 (`reference/pi-codemode/`)
- **실행 모드 2종**:
  1. **기본(오프라인 결정론적 검증)**: 외부 API 키 없이 `ScriptedChatModel`로 하네스 개입·스킬/도구 점진 공개·서브에이전트 격리·루브릭 반려/재시도·프로파일 ablation·`tool_call` 안전 차단·`pass@k`/`pass^k`를 100% 실제 실행·검증합니다.
  2. **실제 LLM 모드 (`--live`)**: 환경변수(`ANTHROPIC_API_KEY` 또는 `OPENAI_API_KEY`, 선택적 `HARNESS_LAB_MODEL`)를 주면 동일한 Deep Agents 그래프가 실제 LLM으로 실행됩니다.

---

## 프로젝트 구조

```text
anthropic-agent-harness-lab/
├── docs/
│   ├── 01-source-analysis.md            # 원문 20편 분석 (읽기 전용)
│   ├── 02-lecture-curriculum.md         # 7모듈 커리큘럼 & Lab 1~4 계약 (읽기 전용)
│   ├── 03-framework-comparison.md       # Deep Agents vs Pi Agent 비교안 (읽기 전용)
│   └── 04-build-and-verification.md     # 구축 가이드·실측 검증 수치·[사실 vs 가설] 리포트
├── pyproject.toml                       # 로컬 .venv 의존성 및 pytest 설정
├── memory/
│   └── AGENTS.md                        # MemoryMiddleware 주입용 영구 프로젝트 규율
├── skills/                              # Agent Skills 3단계 점진적 공개 (Level 1/2/3)
│   ├── repo-audit/                      # SKILL.md(include_tools: deep_audit_scan) + references/ + scripts/
│   └── eval-triage/                     # SKILL.md(include_tools: inspect_transcript_digest) + references/ + scripts/
├── src/harness_lab/
│   ├── config.py                        # 경로·백엔드·환경변수 설정
│   ├── models.py                        # ScriptedChatModel + build_chat_model(live/scripted)
│   ├── tools/
│   │   ├── concise_tools.py             # ResponseFormat(concise/detailed), Poka-yoke, 스킬 연동 도구
│   │   └── codemode_tools.py            # 36개 defer_loading 카탈로그 + >200KB 대용량 코드 필터링
│   ├── middleware/
│   │   ├── telemetry_probe.py           # 모델 호출·도구 노출·프리픽스 해시 계측 미들웨어
│   │   └── auto_mode_guard.py           # 3-Tier + 2단계 reasoning-blind tool_call 안전 분류기 + 회로 차단기
│   ├── harness/
│   │   ├── builder.py                   # create_deep_agent 조립기 + BackendProtocol 교체
│   │   ├── profiles.py                  # HarnessProfile 등록(sonnet-full vs opus-slim) + 필수 스캐폴딩 가드 검증
│   │   ├── long_running.py              # Initializer/Coding 세션 이어달리기(feature_list.json, claude-progress.txt)
│   │   └── evaluator.py                 # RubricMiddleware 적대적 Grader 팩토리
│   └── evals/
│       ├── metrics.py                   # 비편향 pass@k 및 일관성 pass^k 수식
│       ├── tasks.py                     # 24개 양·음성 균형(12+12) 평가 태스크
│       ├── graders.py                   # outcome state_check + 차원 분리 채점기(unknown 탈출구)
│       └── runner.py                    # 트라이얼 격리 러너 + 1x vs 3x 리소스 상한 노이즈 비교
├── labs/
│   ├── lab1_context_aci_skills.py       # Lab 1: 컨텍스트·ACI·도구/스킬 점진 공개
│   ├── lab2_long_running_subagents.py   # Lab 2: feature_list 상태 관리·격리 서브에이전트
│   ├── lab3_evaluator_ablation.py       # Lab 3: 적대적 Evaluator 루프·Backend 교체·HarnessProfile ablation
│   ├── lab4_safety_and_evals.py         # Lab 4: reasoning-blind 안전 분류기·pass@k/pass^k·1x vs 3x 노이즈
│   └── run_all.py                       # Lab 1~4 통합 실행기
├── reference/
│   └── pi-codemode/                     # 절충안 C: Pi Agent MCP-as-Code & tool_call 훅 비교 레퍼런스
└── tests/                               # pytest 전체 회귀 스위트 (13개 테스트)
```

---

## 빠른 시작 (로컬 격리 `.venv`)

```bash
cd /Users/sungwoon/ai-projects/anthropic-agent-harness-lab

# 1. 로컬 격리 가상환경 생성 및 설치 (전역 설치 없음)
uv venv .venv --python 3.14
uv pip install --python .venv/bin/python deepagents pytest pydantic
uv pip install --python .venv/bin/python --no-deps -e .

# 2. 전체 pytest 검증 실행
.venv/bin/pytest -v

# 3. Lab 1~4 개별 또는 통합 실행 (API 키 없이 결정론적 실행)
.venv/bin/python -m labs.lab1_context_aci_skills
.venv/bin/python -m labs.lab2_long_running_subagents
.venv/bin/python -m labs.lab3_evaluator_ablation
.venv/bin/python -m labs.lab4_safety_and_evals
.venv/bin/python -m labs.run_all
```

### 실제 LLM으로 실행하기 (`--live`)

```bash
# Anthropic 예시
export ANTHROPIC_API_KEY="sk-ant-..."
export HARNESS_LAB_MODEL="anthropic:claude-sonnet-4-6"   # 생략 시 ANTHROPIC_API_KEY 기준 자동 선택
.venv/bin/python -m labs.lab1_context_aci_skills --live

# OpenAI 예시
export OPENAI_API_KEY="sk-..."
export HARNESS_LAB_MODEL="openai:gpt-5.4"
.venv/bin/python -m labs.lab3_evaluator_ablation --live --model openai:gpt-5.4
```

상세한 아키텍처 설명, 실측 수치, 그리고 **[증명된 사실] vs [가설]** 구분은 `docs/04-build-and-verification.md`를 참고하세요.
