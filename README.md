# Anthropic Agent Harness Lab

`@kaigooddev` 로드맵 기반 **앤트로픽(Anthropic) 엔지니어링 아티클 20편 전체 한국어 완역본(원문 시각 자료 포함)**, **한국어 심층 강의(Module 0~7 + Pi-from-Scratch 5단계)**, 그리고 이를 실제로 실행·계측·검증하는 **두 개의 실습 트랙(`LangChain Deep Agents` Python + `Pi Agent` TypeScript)**을 통합한 저장소입니다.

---

## 저장소 4대 구성

| 구성 | 경로 | 설명 |
|---|---|---|
| **1. 앤트로픽 원문 20편 완역본** | [`translations/README.md`](./translations/README.md) | 5개 챕터 20편(`01`~`20`) 전문 완역 + 원문 그림·다이어그램·영상(`translations/assets/01`~`20`) |
| **2. 에이전트 하네스 심층 강의** | [`lectures/INDEX.md`](./lectures/INDEX.md) | Module 0~7 커리큘럼(이론·실전 실패 모드·Ablation 기준·Design Critique) |
| **3. Deep Agents 실습 (Lab 1~4)** | [`src/harness_lab/`](./src/harness_lab/) · [`labs/run_all.py`](./labs/run_all.py) | `deepagents` (`0.7.53`) Python 기반 완제품 미들웨어 하네스 구축 및 `pytest` 13건 검증 |
| **4. Pi Agent 5단계 구축 & 강의** | [`pi-harness/README.md`](./pi-harness/README.md) · [`lectures/pi-from-scratch/INDEX.md`](./lectures/pi-from-scratch/INDEX.md) | `@earendil-works/pi-coding-agent` (`1.10.0`) + `quickjs-wasi` 최소 코어(`Stage 0`→`Stage 4`) 바닥부터 구축 + Vitest 6파일 9건 검증 |

- **설계 문서·리포트**: [`docs/01-source-analysis.md`](./docs/01-source-analysis.md), [`docs/02-lecture-curriculum.md`](./docs/02-lecture-curriculum.md), [`docs/03-framework-comparison.md`](./docs/03-framework-comparison.md), [`docs/04-build-and-verification.md`](./docs/04-build-and-verification.md)
- **비교 레퍼런스(절충안 C)**: [`reference/pi-codemode/`](./reference/pi-codemode/)

---

## 전체 디렉터리 구조

```text
anthropic-agent-harness-lab/
├── translations/                        # 1. 앤트로픽 원문 20편 그림 포함 한국어 완역본
│   ├── README.md                        # 5개 챕터·20편 전체 목차 및 학습 트랙
│   ├── 01-building-effective-agents.md ... 20-redesigning-source-control.md
│   └── assets/01/ ... 20/               # 원문 그림·차트·다이어그램·영상
├── lectures/                            # 2. 한국어 심층 강의
│   ├── INDEX.md                         # Module 0 ~ 7 전체 목차
│   ├── module-00-orientation.md ... module-07-capstone-labs.md
│   └── pi-from-scratch/                 # Pi Agent 5단계 바닥부터 구축 강의
│       ├── INDEX.md                     # Stage 0 ~ 4 로드맵 및 실측 요약
│       └── stage-00-bare-core.md ... stage-04-safety-and-evals.md
├── docs/                                # 분석·커리큘럼·프레임워크 비교·실측 리포트
├── src/harness_lab/                     # 3. LangChain Deep Agents (Python) 구현체
│   ├── config.py, models.py             # ScriptedChatModel + build_chat_model(live/scripted)
│   ├── tools/                           # concise_tools.py, codemode_tools.py
│   ├── middleware/                      # telemetry_probe.py, auto_mode_guard.py
│   ├── harness/                         # builder.py, profiles.py, long_running.py, evaluator.py
│   └── evals/                           # metrics.py, tasks.py(24개), graders.py, runner.py
├── labs/                                # Deep Agents Lab 1~4 실행기
├── tests/                               # Deep Agents pytest 회귀 스위트 (13개 테스트)
├── memory/ & skills/                    # Deep Agents MemoryMiddleware & SKILL.md
├── reference/pi-codemode/               # Pi Agent MCP-as-Code & tool_call 훅 비교 레퍼런스
└── pi-harness/                          # 4. Pi Agent 최소 코어 5단계 구축 (TypeScript)
    ├── .agents/skills/ & AGENTS.md      # Pi Agent Skills 점진적 공개 & 프로젝트 규율
    ├── src/core/                        # runtime.ts, telemetry.ts, tokens.ts
    ├── src/extensions/                  # aci-tools, long-running-relay, isolated-subagent, adversarial-evaluator, model-ablation, auto-mode-gate
    ├── src/evals/                       # tasks.ts(24개), metrics.ts, runner.ts
    ├── src/stages/ & src/run-all.ts     # stage0 ~ stage4 & 통합 실행기
    └── tests/                           # Vitest 회귀 스위트 (6파일 9건)
```

---

## 빠른 시작: 트랙 1 — LangChain Deep Agents (Python)

외부 API 키 없이 `ScriptedChatModel`로 결정론적 검증이 가능하며, `--live` 플래그와 API 키를 주면 실제 LLM으로 실행됩니다.

```bash
cd /Users/sungwoon/ai-projects/anthropic-agent-harness-lab

# 1. 로컬 격리 가상환경 생성 및 설치 (전역 설치 없음)
uv venv .venv --python 3.14
uv pip install --python .venv/bin/python deepagents pytest pydantic
uv pip install --python .venv/bin/python --no-deps -e .

# 2. 전체 pytest 검증 실행 (13개 테스트)
.venv/bin/pytest -v

# 3. Lab 1~4 개별 또는 통합 실행 (오프라인 결정론적 모드)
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

---

## 빠른 시작: 트랙 2 — Pi Agent 최소 코어 5단계 구축 (TypeScript)

`@earendil-works/pi-coding-agent` (`1.10.0`)와 `@earendil-works/pi-codemode` (`quickjs-wasi`) 위에서 빈 코어(`Stage 0`)부터 단계별로 하네스를 깎아 붙이는 트랙입니다. 기본 실행은 오프라인 결정론적 `fauxProvider`를 사용하며, `--live` 플래그로 실제 LLM 호출 전환이 가능합니다.

```bash
cd /Users/sungwoon/ai-projects/anthropic-agent-harness-lab/pi-harness

# 1. 의존성 설치
npm install

# 2. 타입체크 & 전체 테스트 실행 (Vitest 6파일 9건)
npm run typecheck
npm test

# 3. Stage 0 ~ Stage 4 개별 또는 통합 실행
npm run stage:0
npm run stage:1
npm run stage:2
npm run stage:3
npm run stage:4
npm run run:all

# 4. 실제 LLM으로 실행하기 (--live)
ANTHROPIC_API_KEY="sk-ant-..." npm run stage:1 -- --live --model anthropic/claude-sonnet-4-6
```

---

## 검증 범위 및 사실/가설 구분

- **오프라인 결정론적 검증 (`[실측 사실]`)**: Deep Agents `pytest` 13건 및 `pi-harness` `vitest` 6파일 9건·`npm run run:all`은 모두 오프라인 `ScriptedChatModel` / `fauxProvider`로 실제 실행·검증되었습니다.
- **미실측 영역 (`[가설]`)**: 오프라인 환경에서 수행하지 않은 실 LLM(`--live`) 장기 호출 품질 및 실 Docker 컨테이너 메모리 상한(`1x` vs `3x`) 실측은 각 강의 및 [`docs/04-build-and-verification.md`](./docs/04-build-and-verification.md), [`lectures/pi-from-scratch/INDEX.md`](./lectures/pi-from-scratch/INDEX.md)에 `[가설]`로 분리 표기되어 있습니다.
