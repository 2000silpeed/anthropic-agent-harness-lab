# 앤트로픽 공식 엔지니어링 원문 20편 한국어 완역본

> **`@kaigooddev` 로드맵 기준 앤트로픽(Anthropic) 공식 엔지니어링 아티클 20편 · 5개 챕터 전문 완역**  
> 원문 출처 아카이브: https://www.anthropic.com/engineering  
> 원본 로드맵 분석 문서: [`docs/01-source-analysis.md`](../docs/01-source-analysis.md)

이 디렉터리에는 AI 에이전트 설계·도구·하네스·보안·대규모 운영을 다루는 앤트로픽 공식 기술 아티클 20편의 **한국어 100% 전문 완역본**과 각 원문에 수록된 모든 그림·다이어그램·차트(`assets/01/` ~ `assets/20/`)가 함께 보관되어 있습니다. 요약이나 발췌 없이 도입부, 본문 전체, 표, 코드 블록, 그림 캡션, 각주, 감사의 글까지 빠짐없이 번역했습니다.

---

## 전체 목차 (5개 챕터 · 20편)

### Chapter 1. 에이전트 설계 패턴 (01~04편)

워크플로와 자율 에이전트의 아키텍처적 구분, 멀티 에이전트 리서치 협업, 컨텍스트 엔지니어링, 문맥 검색(RAG) 등 에이전트 설계의 토대를 다룹니다.

| 번호 | 한국어 번역본 | 원문 제목 및 URL | 발행일 | 핵심 주제 |
|---:|---|---|---|---|
| 01 | [효과적인 에이전트 구축](./01-building-effective-agents.md) | [Building effective agents](https://www.anthropic.com/research/building-effective-agents) | 2024-12-19 | 워크플로 5대 패턴, 자율 에이전트, ACI 설계 원칙 |
| 02 | [멀티 에이전트 리서치 시스템 구축기](./02-multi-agent-research-system.md) | [How we built our multi-agent research system](https://www.anthropic.com/research/multi-agent-research-system) | 2025-06-13 | 리드 에이전트와 병렬 서브 에이전트 오케스트레이션 |
| 03 | [AI 에이전트를 위한 효과적인 컨텍스트 엔지니어링](./03-effective-context-engineering-for-ai-agents.md) | [Effective context engineering for AI agents](https://www.anthropic.com/research/effective-context-engineering-for-ai-agents) | 2025-09-29 | 컨텍스트 부패(Context Rot), 압축, 구조화된 노트, Just-in-Time 검색 |
| 04 | [문맥 검색 소개](./04-contextual-retrieval.md) | [Introducing Contextual Retrieval](https://www.anthropic.com/research/contextual-retrieval) | 2024-09-19 | 문맥 임베딩 + 문맥 BM25 + 리랭킹을 통한 RAG 실패율 67% 절감 |

---

### Chapter 2. 에이전트 도구 설계 (05~08편)

도구 스키마 최적화부터 1,000개 이상 도구의 동적 검색, MCP 코드 실행을 통한 토큰 98.7% 절감, `SKILL.md` 점진적 공개까지 도구·지식 인터페이스를 다룹니다.

| 번호 | 한국어 번역본 | 원문 제목 및 URL | 발행일 | 핵심 주제 |
|---:|---|---|---|---|
| 05 | [에이전트를 위한 효과적인 도구 작성 — 에이전트와 함께](./05-writing-tools-for-agents.md) | [Writing effective tools for agents — with agents](https://www.anthropic.com/research/writing-tools-for-agents) | 2025-09-11 | 워크플로 단위 통합, 네임스페이싱, 토큰 절감형 도구 설계·평가 루프 |
| 06 | [Claude 개발자 플랫폼의 고급 도구 사용 기능 소개](./06-advanced-tool-use.md) | [Introducing advanced tool use on the Claude Developer Platform](https://www.anthropic.com/research/advanced-tool-use) | 2025-11-24 | Tool Search Tool(`defer_loading`), 프로그래밍 도구 호출(PTC), 사용 예시 |
| 07 | [MCP를 활용한 코드 실행: 더 효율적인 에이전트 구축하기](./07-code-execution-with-mcp.md) | [Code execution with MCP: Building more efficient agents](https://www.anthropic.com/research/code-execution-with-mcp) | 2025-11-04 | 코드 API 기반 MCP 호출로 토큰 15만→2천(98.7%) 절감 및 PII 토큰화 |
| 08 | [에이전트 스킬로 실전 에이전트 역량 강화하기](./08-equipping-agents-for-the-real-world-with-agent-skills.md) | [Equipping agents for the real world with Agent Skills](https://www.anthropic.com/research/equipping-agents-for-the-real-world-with-agent-skills) | 2025-10-16 | `SKILL.md` 3단계 점진적 공개(Progressive Disclosure)와 번들 스크립트 |

---

### Chapter 3. 에이전트 하네스 (09~12편)

단일 컨텍스트 윈도우를 넘어 장시간 작업을 이어가는 하네스, 플래너–빌더–평가자 분리 구조, 두뇌와 실행 환경이 분리된 매니지드 에이전트, 그리고 다층 평가 과학을 다룹니다.

| 번호 | 한국어 번역본 | 원문 제목 및 URL | 발행일 | 핵심 주제 |
|---:|---|---|---|---|
| 09 | [장기 실행 에이전트를 위한 효과적인 하네스](./09-effective-harnesses-for-long-running-agents.md) | [Effective harnesses for long-running agents](https://www.anthropic.com/research/effective-harnesses-for-long-running-agents) | 2025-11-26 | Initializer + Coding 에이전트, `feature_list.json` 기반 다중 세션 이어달리기 |
| 10 | [장기 실행 애플리케이션 개발을 위한 하네스 설계](./10-harness-design-long-running-apps.md) | [Harness design for long-running application development](https://www.anthropic.com/research/harness-design-long-running-apps) | 2026-03-24 | GAN 착안 플래너–생성기–평가자 분리와 모델 진화에 따른 스캐폴딩 제거 |
| 11 | [매니지드 에이전트(Managed Agents) 확장하기: 두뇌와 손의 분리](./11-managed-agents.md) | [Scaling Managed Agents: Decoupling the brain from the hands](https://www.anthropic.com/research/managed-agents) | 2026-04-08 | Session(상태)·Harness(두뇌)·Sandbox(손) 3분리 메타 하네스 아키텍처 |
| 12 | [AI 에이전트 평가(Eval) 제대로 이해하기](./12-demystifying-evals-for-ai-agents.md) | [Demystifying evals for AI agents](https://www.anthropic.com/research/demystifying-evals-for-ai-agents) | 2026-01-09 | 코드·모델·인간 채점기, `pass@k` vs `pass^k`, Zero-to-One 평가 구축 |

---

### Chapter 4. 에이전트 보안 (13~16편)

자율성이 높아질수록 커지는 피해 반경(blast radius)을 OS 샌드박스, 자동 승인 분류기, 제품별 격리 패턴, 기밀 추론 신뢰 가상 머신으로 통제하는 심층 방어 전략을 다룹니다.

| 번호 | 한국어 번역본 | 원문 제목 및 URL | 발행일 | 핵심 주제 |
|---:|---|---|---|---|
| 13 | [권한 프롬프트를 넘어서: Claude Code를 더욱 안전하고 자율적으로 만들기](./13-claude-code-sandboxing.md) | [Beyond permission prompts: making Claude Code more secure and autonomous](https://www.anthropic.com/research/claude-code-sandboxing) | 2025-10-20 | Linux `bubblewrap` / macOS `Seatbelt` 기반 파일시스템·네트워크 이중 격리 |
| 14 | [Claude Code 자동 모드 구축기: 권한 확인을 더 안전하게 생략하는 방법](./14-claude-code-auto-mode.md) | [How we built Claude Code auto mode: a safer way to skip permissions](https://www.anthropic.com/research/claude-code-auto-mode) | 2026-03-25 | 승인 피로 극복을 위한 2단계 추론 배제(reasoning-blind) 분류기 파이프라인 |
| 15 | [제품 전반에서 Claude를 격리하고 통제하는 방법](./15-how-we-contain-claude.md) | [How we contain Claude across products](https://www.anthropic.com/research/how-we-contain-claude) | 2026-05-25 | 임시 컨테이너·HITL 샌드박스·로컬 VM 3대 격리 패턴과 실전 취약점 교훈 |
| 16 | [신뢰 가상 머신을 통한 기밀 추론](./16-confidential-inference-trusted-vms.md) | [Confidential Inference via Trusted Virtual Machines](https://www.anthropic.com/research/confidential-inference-trusted-vms) | 2025-06-18 | 신뢰 로더(Trusted Loader)와 TPM 암호학적 증명 기반 기밀 추론 |

---

### Chapter 5. 대규모 에이전트 운영 (17~20편)

코드 생성이 더 이상 병목이 아닌 시대에 평가 인프라 노이즈, 병렬 에이전트 팀 동기화, 라이브 프로덕션 동등성 검증 루프, 에이전트 규모 소스 제어 시스템 재설계를 다룹니다.

| 번호 | 한국어 번역본 | 원문 제목 및 URL | 발행일 | 핵심 주제 |
|---:|---|---|---|---|
| 17 | [에이전트 코딩 평가에서의 인프라 노이즈 정량화](./17-infrastructure-noise.md) | [Quantifying infrastructure noise in agentic coding evals](https://www.anthropic.com/research/infrastructure-noise) | 2026-02-05 | CPU·RAM·타임아웃 설정이 벤치마크 점수에 미치는 최대 6%p 변동 정량화 |
| 18 | [병렬 Claude 팀으로 C 컴파일러 구축하기](./18-building-c-compiler.md) | [Building a C compiler with a team of parallel Claudes](https://www.anthropic.com/research/building-c-compiler) | 2026-02-05 | 16개 병렬 Claude로 Linux 6.9를 빌드하는 10만 줄 Rust C 컴파일러 개발 |
| 19 | [Messages API를 Rust로 마이그레이션하기](./19-migrating-api-to-rust.md) | [Migrating our Messages API to Rust](https://www.anthropic.com/research/migrating-api-to-rust) | 2026-11-25 | 프로덕션 섀도잉 지문과 내부·외부·메모리 3중 검증 루프로 무중단 Rust 전환 |
| 20 | [Anthropic의 소스 제어 시스템 재설계](./20-redesigning-source-control.md) | [Redesigning source control at Anthropic](https://www.anthropic.com/research/redesigning-source-control) | 2026-10-13 | 일 3만 건 머지를 감당하기 위한 자체 VCS `Scion`과 3계층 체크아웃 아키텍처 |

---

## 권장 학습 순서

목적에 따라 아래 세 가지 경로 중 하나를 선택해 읽는 것을 권장합니다.

1. **표준 정독 트랙 (전체 아키텍처 완주: `01 → 20`)**
   - **Chapter 1(01→04)**에서 워크플로·컨텍스트·검색의 원리를 잡은 뒤, **Chapter 2(05→08)**로 도구·MCP·스킬 효율화를 익히고, **Chapter 3(09→12)**에서 장기 실행 하네스와 평가 과학을 정립합니다. 이어 **Chapter 4(13→16)**의 격리·보안과 **Chapter 5(17→20)**의 대규모 검증·운영 사례로 마무리합니다.
2. **실전 에이전트 하네스 구축 빠른 트랙 (핵심 8편)**
   - `01` (워크플로 vs 에이전트) → `03` (컨텍스트 엔지니어링) → `05` (도구 작성) → `08` (Agent Skills) → `09` (장기 실행 하네스) → `10` (플래너–빌더–평가자) → `11` (두뇌–손 분리) → `12` (에이전트 평가)
   - 이 트랙은 본 저장소의 [`lectures/`](../lectures/) 한국어 강의 및 [`pi-harness/`](../pi-harness/) 단계별 구축 실습과 직접 대응합니다.
3. **프로덕션 보안 · 대규모 검증 트랙 (운영자·아키텍트용 8편)**
   - `12` (평가 과학) → `17` (평가 인프라 노이즈) → `13` (OS 샌드박싱) → `14` (자동 모드 분류기) → `15` (제품별 격리·취약점 교훈) → `18` (병렬 에이전트 팀) → `19` (프로덕션 섀도잉 3중 검증 루프) → `20` (에이전트 규모 소스 제어 `Scion`)

---

## 디렉터리 구조

```text
translations/
├── README.md                                                    # 전체 20편 목차 및 학습 안내 (현재 파일)
├── 01-building-effective-agents.md                              # Ch.1 (1/4)
├── ...
├── 20-redesigning-source-control.md                             # Ch.5 (4/4)
└── assets/
    ├── 01/ ... 16/                                              # 01~16편 원문 시각 자료
    ├── 17/                                                      # 17편 원문 이미지 (2개)
    ├── 18/                                                      # 18편 원문 이미지·영상 썸네일 (2개)
    ├── 19/                                                      # 19편 원문 이미지·다이어그램·차트 (17개)
    └── 20/                                                      # 20편 원문 이미지·아키텍처·차트 (7개)
```
