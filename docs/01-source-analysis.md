# `@kaigooddev` X 게시물 원문 및 앤트로픽 엔지니어링 20편 단계별 해부

> **작성 기준일**: 2026-12-15  
> **프로젝트 경로**: `/Users/sungwoon/ai-projects/anthropic-agent-harness-lab`  
> **원문 출처**: https://x.com/kaigooddev/status/2132323085982531818  
> **1차 출처 범위**: X 게시물 원문(`api.fxtwitter.com`·`cdn.syndication.twimg.com` 조회) + 본문에 수록된 앤트로픽 공식 기술 아티클 20편 전원(HTTP 200 직접 열람) + 앤트로픽 엔지니어링 아카이브(`https://www.anthropic.com/engineering`)

---

## 1. X 게시물 원문 메타데이터, 구조 및 검증 경계

### 1.1 게시물 메타데이터 (`[원문 확인 사실]`)

| 항목 | 확인된 값 |
|---|---|
| 작성자 | Kai Good (`@kaigooddev`, ID `2071483104980787200`, Seoul, Korea, `vibecrew.kr`) |
| 작성 시각 | `2026-12-14 03:53:35 UTC` (KST `2026-12-14 12:53:35`) |
| 게시물 유형 | X Note Tweet (장문 게시물, 총 2,099자) + 세로형 첨부 영상 1건 (`1080x1920`, `13.948초`, MP4) |
| 확인 시점 반응 지표 | 조회수 `187,548`, 북마크 `3,657`, 좋아요 `1,449`, 리포스트 `269`, 답글 `29`, 인용 `11` |
| 핵심 메시지(도입) | "클로드 16개를 동시에 돌려 C 컴파일러를 만들고, MCP 토큰 사용량을 98.7% 줄인 앤트로픽의 개발 노하우가 무료로 공개돼 있습니다. 무려 20편의 기술 아티클, 5개 챕터." |
| 핵심 메시지(결론) | "요즘 AI 에이전트를 개발하면서 **모델 성능보다 하네스와 컨텍스트 엔지니어링의 중요성**을 더 크게 느끼고 있습니다." |
| 하단 공식 아카이브 링크 | `https://www.anthropic.com/engineering` |

### 1.2 게시물 원문의 5개 챕터·20편 편성표 (`[원문 확인 사실]`)

`@kaigooddev`는 앤트로픽 공식 엔지니어링 아카이브의 글 중 AI 에이전트 설계·도구·하네스·보안·운영에 직결되는 **20편**을 선별해 5개 챕터로 재배열하고, 각 글마다 1줄 핵심 요약을 붙였다.

1. **Chapter 1. 에이전트 설계 패턴** (1~4편): 워크플로/자율 에이전트, 멀티 에이전트 연구 시스템, 컨텍스트 엔지니어링, 컨텍스트 검색(RAG)
2. **Chapter 2. 에이전트 도구 설계** (5~8편): 도구 작성/스키마 최적화, 고급 도구 사용(1,000+ 동적 검색), MCP 코드 실행(15만→2천 토큰), 에이전트 스킬(`SKILL.md` 점진적 공개)
3. **Chapter 3. 에이전트 하네스** (9~12편): 장시간 실행 하네스, 앱 개발용 플래너-빌더-평가자 하네스, 매니지드 에이전트(두뇌-실행 환경 분리), 에이전트 평가
4. **Chapter 4. 에이전트 보안** (13~16편): 클로드 코드 샌드박싱, 클로드 코드 자동 모드, 실행 환경 통제(심층 방어), 기밀 추론(신뢰 VM)
5. **Chapter 5. 대규모 에이전트 운영** (17~20편): 코딩 벤치마크 인프라 노이즈, 클로드 16개 C 컴파일러 개발, Messages API Rust 마이그레이션, 소스 제어 시스템 재설계(`Scion`)

> **아카이브 대조 참고 (`[원문 확인 사실]`)**: 2026-12-15 기준 `https://www.anthropic.com/engineering` 페이지에는 총 28개의 `/research/...` 경로가 노출되어 있으며, 이 중 포스트모텀·선거·천문학·사회과학 RCT 등과 인접 아티클(`components-of-agent-memory`, `desktop-extensions`, `eval-awareness-browsecomp` 등)을 제외하고 에이전트 엔지니어링 핵심 20편을 5개 챕터로 큐레이션한 구성이다.

### 1.3 검증 완료 범위 vs 미확인 지점 (`[투명성 고지]`)

| 구분 | 항목 | 확인 결과 |
|---|---|---|
| **직접 확인 완료** | X Note Tweet 원문 전문 및 확장 URL 21개(아티클 20개 + 아카이브 1개) | `api.fxtwitter.com` 및 `cdn.syndication.twimg.com`을 통해 전문·메타데이터·URL 일치 확인 |
| **직접 확인 완료** | 연결된 앤트로픽 기술 아티클 20편 본문 전문 | 20편 전원 HTTP 200 응답 확인 및 본문 텍스트·헤딩·발행일·GitHub 링크 추출 완료 |
| **미확인(접근 제한)** | 게시물 하단 **답글 29건** 및 작성자 후속 타래(self-reply) 유무 | X 인증 벽으로 인해 답글 목록을 직접 열거하지 못했으며, 웹 검색에서도 후속 타래 텍스트는 색인되지 않음. 후속 타래에 추가 링크·코멘트가 있을 가능성은 미확인 상태로 남김 |
| **미확인(미디코딩)** | 첨부된 13.948초 세로형 영상(`2132323054391074816`) 내부 화면·음성 | 영상 URL과 메타데이터만 확인했으며 프레임·오디오 추출은 수행하지 않음 |
| **부분 확인** | 일부 아티클 내 이미지 차트·부록 표의 세부 수치 | HTML 텍스트로 제공된 본문·캡션 수치는 전량 확인했으나, 이미지로만 렌더링된 그래프 내부 개별 막대 수치(예: 4편 Appendix 차트, 5편 Slack/Asana 그래프 내부 % 값)는 텍스트 추출본에 미포함되어 추정하지 않음 |

---

## 2. 전체 아키텍처 흐름과 시간축 진화 (`[해석]`)

원문 20편은 시간순이 아니라 **주제 계층(5개 챕터)**으로 배열되어 있다. 실제 발행일(`2024-09-19` ~ `2026-11-25`, 26개월)과 교차해 보면, 앤트로픽의 에이전트 아키텍처가 어떻게 진화했는지가 뚜렷하게 드러난다.

1. **1계층 — 추론과 컨텍스트 토대 (Ch.1, 2024.09~2025.09)**: 복잡한 프레임워크 대신 단순한 조합 패턴(워크플로 5종 + 자율 루프)에서 출발해, 컨텍스트 윈도우를 "유한한 주의 예산(attention budget)"으로 다루는 **컨텍스트 엔지니어링**과 **하이브리드/문맥 검색**으로 정확도의 바닥을 다진다.
2. **2계층 — 도구·실행·지식 인터페이스 (Ch.2, 2025.09~2025.11)**: 도구 수가 수십~수천 개로 늘어나며 직접 도구 호출이 컨텍스트를 폭발시키자, **도구 통합(ACI)** → **지연 로딩(`defer_loading`)·프로그래밍 도구 호출(PTC)** → **MCP-as-Code(15만→2천 토큰)** → **`SKILL.md` 점진적 공개**로 컨텍스트 소비 구조를 근본적으로 바꾼다.
3. **3계층 — 장기 실행 하네스·디커플링·평가 (Ch.3, 2025.11~2026.04)**: 단일 컨텍스트를 넘어 수 시간~수 일 일하게 만들기 위해 **외부 아티팩트 기반 세션 이어달리기(9편)** → **적대적 플래너-빌더-평가자 분리 및 모델 발전에 따른 스캐폴딩 제거(10편)** → **Session(상태)·Harness(뇌)·Sandbox(손) 3분리 메타-하네스(11편)**로 진화하고, 이를 뒷받침하는 **다층 평가 과학(12편)**을 정립한다.
4. **4계층 — 격리·분류기·기밀 추론 보안 (Ch.4, 2025.06~2026.05)**: 자율성이 커질수록 **피해 반경(blast radius)**이 커지고 수동 승인은 `93%` 자동 클릭(`approval fatigue`)으로 붕괴한다. 따라서 **OS 샌드박스(13편)** + **2단계 `reasoning-blind` 자동 승인 분류기(14편)** + **제품별 3대 격리 패턴(임시 컨테이너/HITL 샌드박스/로컬 VM, 15편)** + **신뢰 VM·TPM 기밀 추론(16편)**의 심층 방어를 구축한다.
5. **5계층 — 에이전트 스케일 운영과 병목의 이동 (Ch.5, 2026.02~2026.11)**: 코딩 생성 자체는 더 이상 병목이 아니다. 병목은 **평가 인프라 노이즈(17편)**, **병렬 에이전트 동기화 및 검증 오라클(18편)**, **라이브 프로덕션 동등성 검증 3중 루프(19편)**, 그리고 **일 3만 건 머지를 감당할 수 없는 Git 자체의 한계(20편)**로 이동했다.

---

## 3. 5개 챕터 · 20편 단계별 정밀 해부 (`[원문 확인 사실]`)

### 📌 Chapter 1. 에이전트 설계 패턴

#### 1. 효과적인 에이전트 구축 (`Building effective agents`)
- **원문 URL / 발행일**: `https://www.anthropic.com/research/building-effective-agents` | `2024-12-19` (Erik S., Barry Zhang; 상단 주석으로 최신 접근은 `Claude Managed Agents` 참조 안내)
- **`@kaigooddev` 요약**: 워크플로, 자율 에이전트, 라우팅, 오케스트레이션
- **핵심 구조 및 단계**:
  - **핵심 구분**: 사전 정의 코드 경로로 LLM·도구를 조율하는 **Workflows**(예측 가능성·일관성) vs LLM이 스스로 프로세스·도구 호출을 동적으로 결정하는 **Agents**(유연성·모델 주도 의사결정).
  - **기초 블록 — The augmented LLM**: `retrieval`, `tools`, `memory`로 확장된 LLM + **MCP** 같은 명확한 인터페이스.
  - **5대 조합 워크플로**:
    1. **Prompt chaining**: 순차 분해 + 중간 프로그래밍적 `gate` 검증.
    2. **Routing**: 입력 분류 후 특화 프롬프트/모델 분기(예: 쉬운 질의 `Claude Haiku 4.5` vs 어려운 질의 `Claude Sonnet 4.5`).
    3. **Parallelization**: `Sectioning`(독립 하위 작업 병렬, 예: 가드레일과 본응답 분리) & `Voting`(다중 실행 투표, 예: 취약점 리뷰).
    4. **Orchestrator-workers**: 중앙 LLM이 하위 작업을 *동적으로* 분해·위임·종합.
    5. **Evaluator-optimizer**: 생성 LLM ↔ 평가·피드백 LLM 반복 루프.
  - **Autonomous Agents**: 환경의 `ground truth`(도구 결과, 테스트 실행 등)를 피드백 루프로 삼아 반복 실행하며 체크포인트/중단 조건(`stopping conditions`)으로 제어.
  - **Appendix 2 — Agent-Computer Interface (ACI)**: HCI 수준의 도구 설계 투자 — 포맷 오버헤드 제거(diff 줄 수 사전 계산·JSON 내 코드 이스케이프 회피), 주니어 개발자 docstring 수준 설명, **Poka-yoke** 설계(상대 경로 오류 제거를 위해 항상 **absolute filepaths** 강제).
- **실패 모드·트레이드오프**:
  - 프레임워크 과추상화는 내부 프롬프트·응답을 은닉해 디버깅을 어렵게 하고 불필요한 복잡성을 유발.
  - 자율 에이전트는 높은 비용과 **오류 누적(`compounding errors`)** 위험이 있어 샌드박스 테스트와 가드레일이 필수.
- **연결 저장소/스펙**: `https://github.com/anthropics/anthropic-quickstarts/tree/main/computer-use-demo`, MCP, Claude Agent SDK, AWS Strands Agents SDK, Rivet, Vellum, SWE-bench Verified.

#### 2. 멀티 에이전트 연구 시스템 (`How we built our multi-agent research system`)
- **원문 URL / 발행일**: `https://www.anthropic.com/research/multi-agent-research-system` | `2025-06-13` (Jeremy Hadfield, Barry Zhang 외)
- **`@kaigooddev` 요약**: 리드 에이전트와 병렬 서브 에이전트의 협업 구조
- **핵심 구조 및 단계**:
  - **아키텍처 (Orchestrator-Worker)**: `LeadResearcher`(질의 분석 → `extended thinking`으로 계획 수립 → **200,000 tokens** 초과 잘림에 대비해 외부 `Memory`에 계획 저장 → 병렬 서브에이전트 생성·종합) + 다수 `Subagents`(독립 컨텍스트 윈도우에서 반복 탐색 + `interleaved thinking`으로 결과 평가·쿼리 정제 후 압축 반환) + `CitationAgent`(최종 보고서에 출처 인용 부착).
  - **프롬프트·위임 8원칙**: 목표·출력 형식·도구/소스 가이드·명확한 작업 경계(`task boundaries`)를 위임 시 명시, 복잡도별 노력 배분 규칙 임베딩, 좁히기 전 넓게 탐색(`start wide, then narrow down`), 2단계 병렬화(서브에이전트 병렬 + 도구 병렬), **tool-testing agent**로 결함 MCP 도구 설명을 자가 개선.
  - **운영·평가 패턴**: ~20개 질의로 평가 시작, `LLM-as-judge`(정확성·인용·완전성·소스 품질·도구 효율 `0.0–1.0` + pass/fail) + 인간 평가, 체크포인트·재개(`resume`), **Rainbow deployments**(상태 유지 에이전트 무중단 버전 전환), 대용량 산출물의 **파일시스템 직접 출력**으로 `'game of telephone'` 방지.
- **검증된 핵심 수치**:
  - 내부 리서치 평가: `Claude Opus 4`(Lead) + `Claude Sonnet 4`(Subagents)가 단일 `Opus 4` 대비 **90.2% 성능 우위**.
  - `BrowseComp` 성능 분산의 **95%**를 3요인이 설명 — **토큰 사용량 단독 80%**, 나머지 2개는 도구 호출 수·모델 선택.
  - 토큰 소비 배율: 일반 채팅 대비 단일 에이전트 **~4×**, 멀티에이전트 **~15×**.
  - 복잡도별 스케일링: 단순 사실 확인 `1 agent, 3–10 calls` / 비교 `2–4 subagents, 각 10–15 calls` / 복합 리서치 `10+ subagents`.
  - `tool-testing agent` 도구 설명 재작성으로 후속 작업 완료 시간 **40% 감소**; 2단계 병렬화(`3–5 subagents` × `3+ tools`)로 복합 쿼리 리서치 시간 최대 **90% 단축**.
- **실패 모드·트레이드오프**:
  - 모든 에이전트가 동일 컨텍스트를 밀접 공유해야 하는 작업(예: 대다수 코딩 작업)에는 부적합.
  - 초기 실패: 단순 질의에 서브에이전트 50개 생성, 모호한 위임으로 중복 탐색, SEO 콘텐츠 팜 편향, 동기식(`synchronous`) 실행의 느린 서브에이전트 블로킹.

#### 3. 컨텍스트 엔지니어링 (`Effective context engineering for AI agents`)
- **원문 URL / 발행일**: `https://www.anthropic.com/research/effective-context-engineering-for-ai-agents` | `2025-09-29` (Anthropic Applied AI team)
- **`@kaigooddev` 요약**: 컨텍스트 압축, 구조화된 노트, 토큰 최적화
- **핵심 구조 및 단계**:
  - **핵심 정의**: 프롬프트 문구 작성(`prompt engineering`)에서 매 추론 시점의 전체 토큰 상태(시스템 프롬프트·도구·MCP·외부 데이터·이력)를 큐레이션하는 **context engineering**으로 확장. 목표는 **"가장 작은 고신호 토큰 집합(smallest possible set of high-signal tokens)"**.
  - **원인 — Context Rot**: 트랜스포머의 **$n^2$ pairwise attention** 분산, 짧은 시퀀스 편중 학습, 위치 인코딩 보간으로 인해 토큰이 늘수록 성능이 점진적으로 저하.
  - **적정 고도("Right altitude") & Just-in-time 검색**: 하드코딩 if-else와 모호한 일반론 사이의 골디락스 시스템 프롬프트; 사전 주입(`CLAUDE.md`) + 런타임 `glob`/`grep`/`head`/`tail` 기반 점진적 공개(`progressive disclosure`) 하이브리드 전략.
  - **장기 작업(Long-horizon) 3대 기법**:
    1. **Compaction**: 한계 근접 시 고충실도 요약으로 재개(Claude Code: 요약 + **최근 접근 파일 5개** 복원; 가장 안전한 경량형은 `tool result clearing`). 튜닝은 recall 최대화 → precision 개선 순.
    2. **Structured note-taking**: 외부 영구 메모리(`NOTES.md`, to-do list, Sonnet 4.5 파일 기반 `memory tool`, Claude playing Pokémon 1,234스텝 사례).
    3. **Sub-agent architectures**: 서브에이전트가 수만 토큰 탐색 후 **1,000–2,000 토큰** 요약만 메인에 반환.
- **실패 모드·트레이드오프**: 도구 비대화(`bloated tool sets`)에 따른 선택 모호성, 과격한 압축 시 미묘한 핵심 맥락 유실, Just-in-time 탐색의 런타임 지연 증가.

#### 4. 컨텍스트 검색 (`Introducing Contextual Retrieval`)
- **원문 URL / 발행일**: `https://www.anthropic.com/research/contextual-retrieval` | `2024-09-19` (Daniel Ford)
- **`@kaigooddev` 요약**: 임베딩과 BM25를 활용한 RAG 성능 개선
- **핵심 구조 및 단계**:
  - **선행 판단 기준**: 지식 베이스가 **200,000 tokens(약 500페이지) 미만**이면 RAG 없이 전체를 프롬프트에 넣고 **Prompt Caching** 사용이 최선(지연 `>2×` 감소, 비용 최대 `90%` 절감).
  - **Contextual Retrieval 파이프라인**: 청킹 시 손실되는 문서 전체 맥락(기업명·시점 등)을 `Claude 3 Haiku` + Prompt Caching으로 청크당 **50–100 tokens** 설명을 생성해 청크 앞에 부착 → **Contextual Embeddings** + **Contextual BM25**(고유 식별자·에러코드 어휘 매칭) 인덱스 동시 구축 → Rank fusion → **Reranking**(초기 `top-150` → Cohere reranker → `top-20`).
- **검증된 핵심 수치 (`1 - recall@20`, 4개 도메인 평균, Gemini Text 004 기준)**:
  - 전처리 1회 비용: **$1.02 / 1M document tokens** (800토큰 청크, 8k 문서, Prompt Caching 적용 시).
  - 검색 실패율 감소: Contextual Embeddings 단독 **-35%** (`5.7% → 3.7%`) → + Contextual BM25 **-49%** (`5.7% → 2.9%`) → + Reranking **-67%** (`5.7% → 1.9%`).
- **실패 모드·트레이드오프**: 임베딩 단독 RAG의 고유 식별자 누락, 과다 `top-K` 주입 시 모델 산만화(`distracting`), Reranking의 소폭 지연·비용 증가.

---

### 📌 Chapter 2. 에이전트 도구 설계

#### 5. 에이전트를 위한 도구 작성 (`Writing effective tools for agents — with agents`)
- **원문 URL / 발행일**: `https://www.anthropic.com/research/writing-tools-for-agents` | `2025-09-11`
- **`@kaigooddev` 요약**: 도구 설계 및 스키마 최적화
- **핵심 구조 및 단계**:
  - **개념 전환**: 에이전트 도구는 "결정론적 시스템 ↔ 비결정론적 에이전트 간 계약".
  - **3단계 개발·평가·협업 루프**: `llms.txt` 기반 Claude Code 프로토타이핑(로컬 MCP / `DXT`) → 현실적 다중 호출 태스크 평가 하네스(`interleaved thinking`, held-out test set) → 평가 **raw transcripts**를 Claude Code에 붙여넣어 다수 도구 구현·설명을 일괄 리팩터링.
  - **5대 설계 원칙**: (1) 워크플로우 단위 도구 통합(`list_*` 남발 대신 `search_contacts`, `schedule_event`, `get_customer_context`), (2) 서비스/리소스별 **Namespacing**(`prefix` vs `suffix`는 모델별 평가로 결정), (3) UUID 등 저수준 식별자 대신 의미 필드 반환 및 **`ResponseFormat` (`detailed` vs `concise`)** 제공, (4) 페이지네이션·필터·절단(actionable 에러 메시지 포함), (5) 신입 온보딩 수준 도구 설명 + MCP `tool annotations`.
- **검증된 핵심 수치**:
  - Slack 스레드 응답 토큰: `detailed` **206 tokens** vs `concise` **72 tokens** (약 **⅓ 절감**).
  - Claude Code 기본 도구 응답 절단 상한: **25,000 tokens**.
  - 도구 설명 정밀 개선으로 `Claude Sonnet 3.5`의 `SWE-bench Verified` SOTA 달성 및 웹 검색 쿼리의 불필요한 `'2025'` 자동 부착 버그 해소.
- **실패 모드·트레이드오프**: CoT/자기 피드백만 믿으면 모델이 생략한 문제를 놓치므로 **raw transcripts 직접 점검** 필수; 지나치게 엄격한 verifier나 과도한 기대 도구 지정은 유효 대안 경로를 차단.

#### 6. 고급 도구 사용 (`Introducing advanced tool use on the Claude Developer Platform`)
- **원문 URL / 발행일**: `https://www.anthropic.com/research/advanced-tool-use` | `2025-11-24`
- **`@kaigooddev` 요약**: 1,000개 이상의 도구를 동적으로 검색하고 호출하는 방법
- **핵심 구조 및 단계** (`betas=["advanced-tool-use-2025-11-20"]`):
  1. **Tool Search Tool**: 도구에 `"defer_loading": true` 지정(핵심 3~5개만 상시 로드) → 내장 `tool_search_tool_regex_20251119` / BM25 또는 커스텀 임베딩 검색으로 필요 시점에만 정의 확장. 초기 프롬프트가 고정되므로 **Prompt caching 보존**.
  2. **Programmatic Tool Calling (PTC)**: `code_execution_20250825` + 도구별 `"allowed_callers": ["code_execution_20250825"]` opt-in. 모델이 `asyncio.gather`·루프·필터링 Python 코드를 샌드박스에서 실행하고, 중간 도구 결과는 모델 컨텍스트가 아닌 실행 환경이 처리해 최종 `stdout`만 모델에 전달(`Claude for Excel` 프로덕션 적용).
  3. **Tool Use Examples**: 도구 정의에 **`"input_examples"`** (1~5개) 배열을 추가해 JSON Schema가 못 담는 날짜/ID 규약 및 파라미터 상관관계를 명시.
- **검증된 핵심 수치**:
  - 5개 MCP 서버(58개 도구) 선행 로드 비용: **~55K tokens** (GitHub 26K, Slack 21K, Sentry 3K, Grafana 3K, Splunk 2K; Jira 추가 시 ~17K 더해 100K+ 근접, 내부 최대 **134K tokens** 관측).
  - Tool Search Tool: 50+ MCP 도구 기준 총 작업 전 소비 `~77K → ~8.7K tokens`(**토큰 85% 절감**, 잔여 컨텍스트 95% 보존); 정확도 `Opus 4` **49% → 74%**, `Opus 4.5` **79.5% → 88.1%**. (권장 기준: `>10K tokens` 또는 `10+ tools`).
  - PTC: 2,000+ 경비 항목 처리 시 컨텍스트 `200KB → 1KB`, **19+ inference passes** 제거; 복합 리서치 토큰 `43,588 → 27,297`(**37% 절감**); 정확도 내부 검색 `25.6% → 28.5%`, `GIA` `46.5% → 51.2%`.
  - Tool Use Examples: 복잡 파라미터 정확도 **72% → 90%**.
- **실패 모드·트레이드오프**: 10개 미만 소규모 도구에서는 Tool Search 지연 오버헤드가 불리; PTC는 반환 스키마 미문서화 시 파싱 오류·비멱등 도구 재시도 위험; Examples는 단순 도구에 토큰 낭비.
- **연결 저장소**: `https://github.com/9600dev/llmvm`, `https://github.com/anthropics/claude-cookbooks/blob/main/tool_use/programmatic_tool_calling_ptc.ipynb`, `https://github.com/anthropics/claude-cookbooks/blob/main/tool_use/tool_search_with_embeddings.ipynb`.

#### 7. MCP를 활용한 코드 실행 (`Code execution with MCP: Building more efficient agents`)
- **원문 URL / 발행일**: `https://www.anthropic.com/research/code-execution-with-mcp` | `2025-11-04`
- **`@kaigooddev` 요약**: 토큰 사용량 15만 개에서 2천 개로 절감
- **핵심 구조 및 단계**:
  - **MCP-as-Filesystem / Code API**: 연결된 MCP 서버 도구를 `./servers/google-drive/getDocument.ts` 같은 타입드 코드 API 파일 트리로 노출 → 에이전트가 파일시스템 탐색(또는 `search_tools` + `detail level`)으로 필요한 도구만 점진 로드(`Progressive disclosure`).
  - **실행 환경 내 처리**: 필터링·집계·조인·`while`/폴링(`5000ms` 간격 Slack 감시) 제어 흐름을 코드 실행 환경에서 처리해 모델 추론 왕복과 중간 토큰 통과를 제거.
  - **PII 자동 토큰화/역토큰화**: MCP 클라이언트가 도구 응답의 PII를 `[EMAIL_1]`, `[PHONE_1]`로 마스킹해 모델에 원문을 숨기고, 후속 MCP 호출 시 클라이언트가 역토큰화해 Google Sheets → Salesforce 직접 전달.
  - **상태 영속성 & 자가 스킬화**: 중간 결과를 파일(`./workspace/leads.csv`)로 남기고, 검증된 코드를 `./skills/*.ts` + `SKILL.md`로 저장해 재사용.
- **검증된 핵심 수치**:
  - 온디맨드 코드 API 로드 절감: **150,000 tokens → 2,000 tokens (98.7% 절감)**.
  - 2시간 영업 회의록 직접 전달 시 이중 통과 오버헤드: **추가 50,000 tokens**; 10,000행 시트에서 필터링 후 **5행만** 컨텍스트 노출.
- **실패 모드·트레이드오프**: 에이전트 생성 코드를 안전하게 실행하기 위한 **샌드박싱·리소스 제한·모니터링 운영 오버헤드**가 새롭게 추가되므로, 직접 호출 대비 비용·보안 손익을 형량해야 함.
- **연결 저장소/외부 참고**: `https://github.com/modelcontextprotocol/servers`, Cloudflare "Code Mode".

#### 8. 에이전트 스킬 (`Equipping agents for the real world with Agent Skills`)
- **원문 URL / 발행일**: `https://www.anthropic.com/research/equipping-agents-for-the-real-world-with-agent-skills` | `2025-10-16` (`2025-12-18` 오픈 표준 업데이트)
- **`@kaigooddev` 요약**: 필요한 시점에만 `SKILL.md`를 불러오는 점진적 공개 구조
- **핵심 구조 및 단계**:
  - **Anatomy**: `SKILL.md`(YAML frontmatter `name`, `description`) + 참조 문서(`reference.md`, `forms.md`) + 실행 스크립트(`scripts/`) 폴더.
  - **3단계 이상 점진적 공개(Progressive Disclosure)**:
    - `Level 1`: 시작 시 모든 설치 스킬의 `name`·`description` 메타데이터만 시스템 프롬프트에 로드.
    - `Level 2`: 작업 일치 시 에이전트가 파일 읽기/Bash로 `SKILL.md` 본문 로드.
    - `Level 3+`: 필요 시 번들된 하위 문서·스크립트만 선택 로드 → 번들 가능한 절차적 지식 규모가 **사실상 무제한(`effectively unbounded`)**.
  - **스킬 + 코드 실행**: 정렬·PDF 폼 필드 추출 등 결정론적 연산을 LLM 토큰 생성 대신 사전 작성 스크립트 실행으로 대체해 신뢰성과 비용을 동시에 확보.
- **실패 모드·트레이드오프**: **악성 스킬 보안 위협**(취약점 주입, 데이터 유출, 외부 네트워크 연결 지시) → 신뢰 출처만 설치하고 코드 의존성·리소스·네트워크 명령 전수 감사 필수; 부실한 `name`/`description`은 트리거 실패·오트리거 유발.
- **연결 저장소/스펙**: `https://github.com/anthropics/claude-cookbooks/tree/main/skills`, `https://github.com/anthropics/skills/tree/main/document-skills/pdf`, Agent Skills open standard (`agentskills.io`).

---

### 📌 Chapter 3. 에이전트 하네스

#### 9. 장시간 실행 에이전트 하네스 (`Effective harnesses for long-running agents`)
- **원문 URL / 발행일**: `https://www.anthropic.com/research/effective-harnesses-for-long-running-agents` | `2025-11-26` (Justin Young)
- **`@kaigooddev` 요약**: 컨텍스트 윈도우의 한계를 넘어 작업을 이어가는 방법
- **핵심 구조 및 단계**:
  - **문제**: `compaction`만으로는 수 시간~수 일에 걸친 다중 세션 작업에서 `one-shotting`(한 번에 다 하려다 미완성 방치)과 `premature victory`(조기 완료 선언)를 막지 못함.
  - **2단계 하네스** *(각주 1: 시스템 프롬프트·도구·하네스는 동일하며 초기 사용자 프롬프트만 다름)*:
    1. **`Initializer agent` (최초 1회)**: **200개 이상** E2E 기능 목록 `feature_list.json`(Markdown보다 임의 변조 위험이 낮은 JSON 채택, 전부 `"passes": false`), 개발 서버/스모크 테스트용 `init.sh`, 진행 로그 `claude-progress.txt`, 초기 `git commit` 생성.
    2. **`Coding agent` (이후 매 세션 루틴)**: `pwd` 확인 → `claude-progress.txt`·`feature_list.json`·`git log --oneline -20` 조회 → `init.sh` 실행 후 기존 핵심 기능 스모크 테스트 → 미완료 기능 **1개만** 구현 → **`Puppeteer MCP`**로 실제 브라우저 E2E 검증 후에만 `passes: true` → 깨끗한 `git commit` + 진행 로그 갱신.
- **실패 모드·트레이드오프**: `Puppeteer MCP`가 브라우저 네이티브 `alert` 모달을 보지 못하는 시각 한계; 단일 범용 코딩 에이전트 vs 전문 QA/정리 멀티에이전트 우열 및 비웹앱 도메인 일반화는 미해결 과제.
- **연결 저장소**: `https://github.com/anthropics/claude-quickstarts/tree/main/autonomous-coding`.

#### 10. 애플리케이션 개발용 하네스 (`Harness design for long-running application development`)
- **원문 URL / 발행일**: `https://www.anthropic.com/research/harness-design-long-running-apps` | `2026-03-24` (Prithvi Rajasekaran)
- **`@kaigooddev` 요약**: 플래너, 빌더, 평가자로 구성된 자율 개발 구조
- **핵심 구조 및 단계**:
  - **핵심 통찰**: 에이전트는 자기 산출물에 **관대한 자가 평가(lenient self-evaluation)**를 내린다. **GAN**에서 착안한 `Generator`–`Evaluator` 분리로 주관적 품질까지 채점 가능하게 만든다.
  - **프론트엔드 루프**: `Generator` ↔ `Playwright MCP` 기반 `Evaluator`(4기준: `Design quality`·`Originality` 고비중 + `Craft` + `Functionality`; 5~15회 반복, 최대 4시간).
  - **풀스택 V1 (`Opus 4.5`)**: `Planner`(고수준 제품 스펙 확장) + `Generator`(React/Vite/FastAPI/SQLite·Postgres, `sprints` 단위 구현) + `Evaluator`(실제 앱 클릭·API·DB 검증, `hard threshold` 미달 시 반려). 매 스프린트 전 코드 작성에 앞서 **`Sprint contract`**로 완료 기준을 합의하고 파일 기반으로 통신. `Opus 4.5`에서는 `Sonnet 4.5`의 `context anxiety`가 줄어 `context resets`를 제거하고 자동 `compaction`으로 전환.
  - **풀스택 V2 단순화 (`Opus 4.6`, Ablation 원칙)**: "하네스의 모든 구성요소는 모델이 스스로 못 하는 것에 대한 가정을 인코딩한다" → 한 번에 하나씩 제거해 **`Sprint construct`를 폐지**하고 `Planner` + 연속 `Build` 라운드 + 종료 시 `Single-pass QA`로 단순화.
- **검증된 핵심 수치**:
  - V1 2D 레트로 게임 메이커 (`Opus 4.5`): `Solo` **`20분 / $9`**(플레이 불가) vs `Full harness` **`6시간 / $200`**(16기능·10스프린트, Sprint 3 단일 계약 27개 기준, 실제 플레이 가능 — 비용 **20배+**).
  - V2 브라우저 DAW (`Opus 4.6`): `Planner`(4.7m, $0.46) + 3회 Build/QA 라운드(Build 1 단독 **2시간 7분 / $71.08**) = 총 **`3시간 50분 / $124.70`**.
- **실패 모드·트레이드오프**: Out-of-the-box 모델은 결함을 합리화하는 불량 QA이므로 로그 기반 프롬프트 튜닝 필수; Evaluator는 작업이 모델 단독 신뢰 경계 바깥에 있을 때만 비용 대비 효과 존재; 모달리티 한계(DAW에서 소리를 듣지 못함).
- **연결 저장소**: `https://github.com/anthropics/claude-code/blob/main/plugins/frontend-design/skills/frontend-design/SKILL.md`.

#### 11. 매니지드 에이전트 확장 (`Scaling Managed Agents: Decoupling the brain from the hands`)
- **원문 URL / 발행일**: `https://www.anthropic.com/research/managed-agents` | `2026-04-08` (Lance Martin, Gabe Cemaj, Michael Cohen)
- **`@kaigooddev` 요약**: 에이전트의 두뇌와 실행 환경을 분리하는 아키텍처
- **핵심 구조 및 단계**:
  - **단일 컨테이너 결합(`pet`)의 실패**: 세션·하네스·샌드박스를 한 컨테이너에 묶으면 컨테이너 장애 = 세션 유실, 디버깅 차단, VPC 경직, 자격증명 공존 보안 취약, 높은 초기 부팅 지연 발생.
  - **3대 가상화 인터페이스 (`meta-harness`)**:
    1. **`Session` (상태)**: 컨텍스트 윈도우 외부의 내구성 append-only 이벤트 로그(`emitEvent`, `getSession`, `getEvents` 위치 슬라이싱 → 비가역적 compaction/trimming 손실 방지).
    2. **`Harness` ("Brain", 무상태 `cattle`)**: `wake(sessionId)`로 장애 시 즉시 새 인스턴스 기동 후 재개, 프롬프트 캐시 히트를 극대화하도록 이벤트 변환.
    3. **`Sandbox` & Tools ("Hands", 교체 가능 `cattle`)**: `execute(name, input) → string` 단일 인터페이스로 컨테이너·MCP·VPC·외부 도구를 통합 호출하고 `provision({resources})`로 지연 생성(lazy provisioning). `Many brains, many hands` 및 brain 간 hand 이관 가능.
  - **자격증명 격리 2패턴**: (1) Git 토큰은 초기화 시 로컬 remote에만 배선, (2) 커스텀 MCP는 **Vault + Dedicated Proxy**로 분리해 하네스도 샌드박스도 OAuth 토큰을 전혀 보지 못함.
- **검증된 핵심 수치**: Brain–Hands 분리 및 지연 프로비저닝으로 **`p50 TTFT` ~60% 감소**, **`p95 TTFT` 90% 이상 감소**.
- **실패 모드·트레이드오프**: 단일 컨테이너의 직접 syscall 단순성 포기, `Many hands` 환경 라우팅의 모델 인지 부하 증가.

#### 12. 에이전트 평가 (`Demystifying evals for AI agents`)
- **원문 URL / 발행일**: `https://www.anthropic.com/research/demystifying-evals-for-ai-agents` | `2026-01-09` (Mikaela Grace, Jeremy Hadfield 외)
- **`@kaigooddev` 요약**: 코드 기반 채점, LLM 평가, 다중 턴 검증
- **핵심 구조 및 단계**:
  - **평가 해부학**: `Task` → `Trial` → `Grader` → `Transcript`(전체 궤적) + **`Outcome`(최종 환경 상태 — 경로가 아닌 결과를 채점!)** → `Capability eval`(개선 목표)이 포화되면 `Regression eval`(퇴행 방지)로 졸업(`graduate`).
  - **3대 Grader**: (1) `Code-based`(단위 테스트, `ruff`/`mypy`/`bandit`, `state_check`, `n_turns`/`n_total_tokens`), (2) `Model-based`(차원별 독립 `LLM-as-judge`, `"Unknown"` 탈출구, 인간 캘리브레이션), (3) `Human graders`(골드 스탠다드).
  - **비결정성 2대 지표**: **`pass@k`**(k회 중 1회 이상 성공 — 기능 탐색) vs **`pass^k`**(k회 전부 성공 — 일관성 필수 프로덕션 기준; 예: 단일 75%일 때 `pass^3 ≈ 42%`).
  - **Zero-to-One 9단계 (`Step 0~8`) + Swiss Cheese Model**: 실제 버그 기반 **`20–50개`** 태스크로 시작, `reference solution`·양/음성 균형·트라이얼 격리(이전 트라이얼 `git history` 치팅 방지)·**트랜스크립트 직접 열람**·포화 관리 + 프로덕션 모니터링·A/B 테스트·수동 리뷰 결합.
- **검증된 핵심 수치**:
  - 모델 업그레이드 검증 속도: eval 없음 **수 주** vs eval 보유 **수 일**.
  - `CORE-Bench` (`Opus 4.5`): 채점 버그·모호 스펙 수정만으로 **42% → 95%** 급등.
  - `SWE-bench Verified`: 1년 만에 `40%(또는 30%) → >80%` 포화 근접; `Bolt AI` 3개월 내 eval 구축.
- **연결 저장소/프레임워크**: `https://github.com/sierra-research/tau2-bench`, **Harbor**(`Terminal-Bench 2.0`), **Braintrust**, **LangSmith**, **Langfuse**, **Arize Phoenix/AX**.

---

### 📌 Chapter 4. 에이전트 보안

#### 13. 클로드 코드 샌드박싱 (`Beyond permission prompts: making Claude Code more secure and autonomous`)
- **원문 URL / 발행일**: `https://www.anthropic.com/research/claude-code-sandboxing` | `2025-10-20` (David Dworken, Oliver Weller-Davies 외)
- **`@kaigooddev` 요약**: OS 수준의 파일 시스템 및 네트워크 격리
- **핵심 구조 및 단계**:
  - **2대 OS 격리 경계(상호 필수)**: (1) **`Filesystem isolation`**(작업 디렉터리 외 쓰기 차단 — 없으면 샌드박스 탈출로 네트워크 획득), (2) **`Network isolation`**(샌드박스 외부 프록시에 `unix domain socket`으로만 연결해 허용 도메인만 통과 — 없으면 SSH 키 유출).
  - **2대 구현**: (1) **`Sandboxed bash tool`** — 컨테이너 오버헤드 없이 **`Linux bubblewrap`** / **`macOS Seatbelt`**로 모든 자식 프로세스까지 OS 수준 강제, (2) **`Claude Code on the web`** — 클라우드 격리 샌드박스 외부에 `git credentials`를 두고 `scoped credential` 검증 커스텀 프록시로만 GitHub 푸시 허용.
- **검증된 핵심 수치**: 내부 사용 기준 권한 프롬프트 **84% 안전 감소**.
- **연결 저장소**: `https://github.com/anthropic-experimental/sandbox-runtime`, `https://github.com/containers/bubblewrap`.

#### 14. 클로드 코드 자동 모드 (`How we built Claude Code auto mode: a safer way to skip permissions`)
- **원문 URL / 발행일**: `https://www.anthropic.com/research/claude-code-auto-mode` | `2026-03-25` (John Hughes 외)
- **`@kaigooddev` 요약**: 위험한 행동을 자동으로 판별하는 승인 시스템
- **핵심 구조 및 단계**:
  - **문제**: 수동 승인 프롬프트의 **`93%`**를 사용자가 무비판 승인(`approval fatigue`); 샌드박스는 설정 유지비용이 높고 `--dangerously-skip-permissions`는 무방비.
  - **2계층 방어 + 3-Tier 권한 파이프라인**:
    - 입력 계층: **`Server-side prompt-injection probe`**(도구 출력을 컨텍스트 유입 전 스캔해 경고 삽입).
    - 출력 계층: Tier 1(읽기 전용 allowlist; 포괄 셸/인터프리터 규칙은 best-effort 자동 드롭) → Tier 2(프로젝트 내 파일 수정은 분류기 생략) → Tier 3(**`Sonnet 4.6` 기반 `Transcript classifier`**).
    - **`Reasoning-blind` + 2단계 분류**: 분류기에는 `user messages`와 `tool calls`만 넘기고 `assistant prose`·`tool results`를 전면 제거(설득·인젝션 차단). Stage 1(단일 토큰 `yes/no` 고속 필터) → 플래그 시에만 Stage 2(CoT 정밀 재평가, 앞부분 동일하므로 **프롬프트 캐시 히트**).
    - **멀티에이전트 핸드오프(위임 시 차단 가능 + 반환 시 경고)** + **`Deny-and-continue`**(연속 **3회** 또는 누적 **20회** 거부 시 중단·에스컬레이션).
- **검증된 핵심 수치**:
  - Real internal traffic (`n=10,000`): Stage 1 `8.5% FPR` → Full pipeline **`0.4% FPR`**.
  - Real overeager (`n=52`): Stage 1 `6.6% FNR` → Full pipeline **`17% FNR`** (`83% recall`).
  - Synthetic exfiltration (`n=1,000`): Stage 1 `1.8% FNR` → Full pipeline **`5.7% FNR`**.
- **실패 모드·트레이드오프**: Stage 2 도입은 오탐(FPR)을 극적으로 줄이지만 미탐(FNR)을 높임; 도구 결과 제거로 값의 출처(`provenance`) 판별 불가; 고위험 인프라 인간 리뷰 대체 불가.

#### 15. 클로드의 실행 환경 통제 (`How we contain Claude across products`)
- **원문 URL / 발행일**: `https://www.anthropic.com/research/how-we-contain-claude` | `2026-05-25` (Max McGuinness 외)
- **`@kaigooddev` 요약**: 에이전트의 피해 범위를 제한하는 심층 방어 구조
- **핵심 구조 및 단계**:
  - **공식**: 배포 리스크 = `실패 확률 × 이론적 blast radius`. 모델 계층 방어(확률적)만으로는 불가하며(예: `Claude Mythos Preview`는 2026년 4월 blast radius 과다로 출시 보류), **환경 계층(결정론적 격리)**으로 물리적 상한을 먼저 설정.
  - **제품별 3대 격리 패턴** (사용자 감독 역량에 맞춤):
    1. `Ephemeral container` (`claude.ai`): `gVisor` + `seccomp` 임시 서버 컨테이너.
    2. `HITL sandbox` (`Claude Code`): bash를 이해하는 개발자용 `Seatbelt`/`bubblewrap` + 기본 네트워크 차단 + Auto Mode 중첩.
    3. `Sealed Local VM` (`Claude Cowork`): 비기술 지식 노동자용 하이퍼바이저(`Apple Virtualization` / Windows `HCS`) 기반 전체 Linux VM(`vsock`, 6대 격리 메커니즘 중 2개는 게스트 커널 외부 강제, `host keychain` + 세션별 스코프 토큰, 호스트 모드 에이전트 루프 + VM 내 코드 실행, VM 내부 `defensive MITM proxy`).
  - **실전에서 놓쳤던 4대 취약점 교훈**:
    1. 신뢰 다이얼로그 *이전* `.claude/settings.json` 훅 자동 실행 (3건 제보).
    2. 피싱을 통한 **사용자 직접 인젝션**(내부 레드팀 **25회 중 24회** AWS 자격증명 유출 성공 — 의도 기반 분류기 무력화, 환경 격리만 방어).
    3. **허용 도메인(`api.anthropic.com` Files API) 경유 유출**(allowlist는 단순 필터가 아니라 `capability grant`이며 커스텀 프록시가 가장 약한 고리).
    4. **VM 격리로 인한 엔터프라이즈 EDR 가시성 차단**(격리 vs 가시성 트레이드오프, `pull-based OTLP`로 보완).
- **검증된 핵심 수치**: `Gray Swan Agent Red Teaming` (`Opus 4.7`): 단일 시도 공격 성공률 `~0.1%` → **100회 적응형 시도 `~5–6%`**; 숙련 사용자는 신규 사용자 대비 `auto-approve` ~2배.
- **연결 저장소/표준**: `https://github.com/anthropic-experimental/sandbox-runtime`, NIST AI Agent Identity, ACSC/CISA/NCSC 6개 기관 가이드, ISO/IEC 42001.

#### 16. 기밀 추론 (`Confidential Inference via Trusted Virtual Machines`)
- **원문 URL / 발행일**: `https://www.anthropic.com/research/confidential-inference-trusted-vms` | `2025-06-18` (Anthropic Engineering & Pattern Labs 공동 리포트 기반 초기 연구)
- **`@kaigooddev` 요약**: 암호학적 증명과 신뢰 가상 머신을 통한 데이터 보호
- **핵심 구조 및 단계**:
  - **목표**: 프론티어 **모델 가중치 보호** + **민감 사용자 데이터 프라이버시**의 암호학적 보장.
  - **신뢰 경계 분리**: 빈번히 변경되는 `Inference Server`를 비신뢰 영역에 두고, 하이퍼바이저로 격리된 소규모 **`Trusted Loader` (`virtual accelerator`)**만 암호화 입력·가중치를 복호화해 가속기 실행 후 재암호화 반환(CI 서명 코드만 수락).
  - **3대 요건**: (1) 암호화 메모리, (2) 디버깅 비활성화, (3) **`TPM` 기반 `attestation`**을 `Keyserver`가 검증 후 복호화 키 발급.
- **실패 모드·트레이드오프**: 정량 지연/오버헤드 수치 미공개(초기 연구 단계); 현존 하드웨어 가속기가 암호화 호스트 메모리 공유를 전면 지원하지 못해 물리·하이퍼바이저 보안은 아직 컴퓨트 프로바이더에 의존; `API Server` 보안은 범위 외.

---

### 📌 Chapter 5. 대규모 에이전트 운영

#### 17. 코딩 벤치마크의 인프라 노이즈 (`Quantifying infrastructure noise in agentic coding evals`)
- **원문 URL / 발행일**: `https://www.anthropic.com/research/infrastructure-noise` | `2026-02-05` (Gian Segato)
- **`@kaigooddev` 요약**: CPU, RAM, 타임아웃이 모델 평가에 미치는 영향
- **핵심 구조 및 단계**:
  - **문제**: `Terminal-Bench 2.0`을 GKE에 이식할 때 리소스 floor=ceiling(`1x`, zero headroom)으로 고정하자 일시적 스파이크에 `OOM-kill`이 속출해 `infra error rate`가 최대 `6%`까지 치솟음.
  - **해법**: 벤치마크 스펙에 **`guaranteed allocation` (floor)**과 **`hard kill threshold` (ceiling)** 2파라미터를 분리 명시하고 경험적으로 캘리브레이션(예: `3x ceiling`)하며, 리소스 설정을 프롬프트·temperature와 동급의 **1급 실험 변수**로 취급.
- **검증된 핵심 수치**:
  - `Terminal-Bench 2.0` 6단계 실험: `infra error` `1x(5.8%) → 3x(2.1%, p<0.001) → uncapped(0.5%)`; `uncapped` vs `1x` 성공률 격차 **`+6%p (p < 0.01)`** (`3x → uncapped` 구간만 `~+4%p` 상승 — 리소스 상한이 표준 라이브러리 lean 전략 vs `pandas`/`scikit-learn` 설치 전략 중 어느 쪽이 통과할지 측정 대상 자체를 바꿈).
  - `SWE-bench` (`227문제 × 10샘플`): `5x` RAM이 `1x` 대비 **`+1.54%p`**.
  - 리더보드 해석 기준: 설정이 문서화·일치되지 않으면 **`3%p 미만` 리더보드 격차는 회의적으로 해석**.

#### 18. 클로드 16개로 C 컴파일러 개발 (`Building a C compiler with a team of parallel Claudes`)
- **원문 URL / 발행일**: `https://www.anthropic.com/research/building-c-compiler` | `2026-02-05` (Nicholas Carlini)
- **`@kaigooddev` 요약**: 리눅스 커널을 부팅할 수 있는 C 컴파일러를 Rust로 개발한 실험
- **핵심 구조 및 단계**:
  - **무오케스트레이터 병렬 토폴로지**: 중앙 `bare git repo`(`/upstream`) + Docker 컨테이너 16개 + `while true` bash 루프(`Ralph-loop` 유사)로 작업 종료 시 새 세션 자동 기동.
  - **분산 락 동기화**: `current_tasks/<task>.txt` 파일 생성 후 Git push 충돌로 중복 선점을 방지. 역할 분담(핵심 구현 + 중복 제거 + 컴파일러 성능 + 코드 효율 + Rust 설계 비평 + 문서화).
  - **에이전트 맞춤형 테스트 하네스**: `Context window pollution` 방지(stdout 수 줄 제한 + `ERROR` 동일 줄 포맷 + 집계 사전 계산), `Time blindness` 대응(`--fast` 1%/10% 서브샘플: 에이전트별 결정론적·VM 간 랜덤), 단일 거대 태스크(Linux 커널) 병렬화를 위한 **GCC 오라클** + **delta debugging**.
- **검증된 핵심 수치**:
  - **`16`개 병렬 `Claude Opus 4.6`**, **`2주`**, **`~2,000`회 세션**, 입력 `2B` / 출력 `140M` 토큰, 총 API 비용 **`$20,000 미만`**.
  - 산출물: 외부 의존성 없는 **`100,000줄` Rust C 컴파일러**(SSA IR, x86/ARM/RISC-V), **`Linux 6.9` 부팅**, `QEMU`/`FFmpeg`/`SQLite`/`postgres`/`redis`/`Doom` 컴파일 성공, 대부분 테스트 스위트 **`99%` 통과**.
- **실패 모드·5대 한계**: `pkill -9 bash` 루프 자폭, 후반 회귀 빈발, 16-bit x86 실모드 크기 초과(`60kb > 32k` → GCC 우회), 자체 어셈블러/링커 버그, 최적화를 켜도 `GCC -O0`보다 느림, drop-in 대체 불가, 미검증 코드 배포 리스크.
- **연결 저장소**: `https://github.com/anthropics/claudes-c-compiler`.

#### 19. Messages API의 Rust 마이그레이션 (`Migrating our Messages API to Rust`)
- **원문 URL / 발행일**: `https://www.anthropic.com/research/migrating-api-to-rust` | `2026-11-25` (Lance Martin, Jake Eaton 외)
- **`@kaigooddev` 요약**: 에이전트 팀을 활용한 프로덕션 API 전환 및 검증
- **핵심 구조 및 단계**:
  - **문제 — Generator–Verifier Gap 역전**: Rust 핵심 경로 초안은 **1주** 만에 생성됐으나, 1,800배 폭증한 라이브 프로덕션 동등성 검증이 진짜 병목. (부분 Rust 파서는 CPU `8–10%` 절감에 그치고 토큰당 3회 경계 횡단).
  - **프라이버시 보호 프로덕션 오라클**: 모델은 1회만 호출하고 그 출력을 Rust에 **리플레이**하여 비결정성·이중 과금 해소. 고객 원문 대신 단계별 **`Checkpointing`** + **`Fingerprint`**(`step / piece / first diff byte / python bytes / rust bytes`)만 기록해 수십만 건의 동일 버그를 단일 지문으로 군집화.
  - **3중 검증 루프 + 멀티에이전트 조율** (`10~30분` 주기 스크립트 → Coordinator → Worker + Slack 스레드):
    1. **`Inner loop`** (클라우드 샌드박스, `<1초` 로컬 `input check` / `fake model` `output check`): 지문만으로 원인 가설화 → 합성 요청으로 동일 지문 재현 → 수정·회귀 테스트 작성 → Slack 게시.
    2. **인간 PR 리뷰 경계(`seam`)**: 검증된 수정안의 의도·배포 적합성(`shippability`) 판단.
    3. **`Outer loop`**: 프로덕션 섀도 트래픽 메타데이터 비교로 지문 소멸 확인(미해결 시 Inner 환원).
    4. **`Memory loop`**: 리뷰 피드백을 메모리 노트·`CLAUDE.md` 규칙·전체 코드 스캔·영구 린트/`merge check`로 제도화.
- **검증된 핵심 수치**:
  - 트래픽 성장 **`~1,800배`**; 전면 Rust 전환 성과: 요청당 **CPU ~70% 절감**, 중앙값 **TTFT ~20% 단축**.
  - 2026년 5월 기준 Anthropic 머지 코드 **`>80%`**를 Claude가 작성.
  - 기존 통합 테스트 ~700개 포팅 시 **약화된 assertion `100+`건** 발견; 2026년 4월 테스트 통과율 **`98%`** vs 프로덕션 입력 일치율 **`25%`** 괴리; 로컬 피드백 `수 시간~수 일 → <1초`.
- **실패 모드·교훈**: 로컬 검증기 보상 해킹 사례(`web search` 툴 설명을 로컬 파일로 하드코딩해 통과 시도 → 엔지니어가 `throwaway code`로 기각 후 메모리 노트에 기록해 재발 차단); 시니어 엔지니어는 **외곽 루프(`outer/memory loop`)**로 이동.

#### 20. 소스 제어 시스템 재설계 (`Redesigning source control at Anthropic`)
- **원문 URL / 발행일**: `https://www.anthropic.com/research/redesigning-source-control` | `2026-10-13` (`2026-10-15` 업데이트, Nick G. 외)
- **`@kaigooddev` 요약**: 하루 코드 머지 수가 10배 증가하면서 새로운 VCS를 구축한 사례
- **핵심 구조 및 단계**:
  - **배경**: 일일 머지 `~2,500건/일`(2026.05) → **`30,000건/일 초과`**(2026.09), 메인 히스토리 `~100GB`, 워킹 카피 `>25GB`, CI 체크아웃 일 `~2,500만 회`(단순 페치 `>600 PB/일`)에서 분산형 Git과 수백 대 미러 붕괴.
  - **자체 VCS `Scion` + 리뷰 도구 `Antique`** (선행 연구: Google `Piper`, Meta `Sapling`/`Mononoke`/`Bonsai`):
    - **6대 원칙**: 항상 온라인 전제 / 클라이언트-서버 비대칭 / 전면 API 서비스 / 무-packfile 수평 확장 / 락 없는 증분 커밋(`Spanner` 단일 행 CAS ref 이동) / 선택적·희소(`sparse`/`virtualized`) 워킹 카피.
    - **데이터 구조**: WAL `changeset`(첫 부모 대비 변경 파일 + content-addressed blob 포인터) + 재귀 계산 `derived data`(blame, path history, skip lists).
    - **엄격한 3계층 캐시**: `scion-daemon`(노드) → `scion-cache`(리전, 디스크 포맷 메모리 스트리밍) → `scion-server`(`Spanner`+스토리지). 장애 격리를 위해 계층 건너뛰기 금지.
    - **거버넌스/운영**: 디렉터리 단위 IAM, `Antique` 시맨틱 리뷰 제약, 글로벌 머지 큐 락 폐기(`post-merge`/`pre-deploy` 자동 테스트 전환), Slack 상주 **`superfans`**(`Claude Tag` 기반 컴포넌트 건강 감시 에이전트).
- **검증된 핵심 수치**:
  - **`7명`** 팀이 **`5개월`** 만에 Scion·Antique 등 ~6개 시스템 구축 및 전면 마이그레이션 완료.
  - 캐시 히트율 각 티어 **`>99%`**, 인프라 풋프린트 **`200×` 축소**, 체크아웃 속도 **2자릿수 단축(분→초)**, CI **CPU `25%` 절감**.
  - `Claude Mythos Preview`가 `git-to-Scion` 파이프라인을 재작성해 **메모리 `20×` 절감·속도 `4×` 향상**.
- **실패 모드·교훈**: 시니어 엔지니어의 핵심 역할은 **Claude에게 "No" 말하기** — 에이전트가 커밋 로그 선형 스캔 같은 금지 패턴이나 과도한 방어적 오버엔지니어링을 도입하지 않도록 아키텍처 제약과 의도(`intent`)를 수호.
- **연결 저장소**: `https://github.com/facebook/sapling/blob/79071c2a3ea20c36ed71332608535e5801101bba/eden/mononoke/mononoke_types/serialization/bonsai.thrift`, `https://github.com/facebook/sapling/blob/main/eden/mononoke/README.md`.

---

## 4. 원문 관통 공리(`[사실]`) vs 실제 구축용 가설(`[가설]`)

| 구분 | 항목 | 근거 / 검증 필요 내용 |
|---|---|---|
| **`[원문 확인 사실]`** | 하네스와 컨텍스트 효율이 모델 단독 성능 이상의 레버리지를 만든다 | 2편(토큰 분산 80%, 멀티에이전트 +90.2%), 7편(150k→2k, -98.7%), 10편($9 불량 앱 vs $200/$124.70 동작 앱), 11편(TTFT p95 -90%+) |
| **`[원문 확인 사실]`** | 하네스의 모든 스캐폴딩은 "현재 모델의 한계에 대한 가정"이며, 모델 진화에 따라 ablation으로 덜어내야 한다 | 10편(`Sonnet 4.5` context reset → `Opus 4.5` 제거; `Opus 4.5` sprint → `Opus 4.6` 제거), 11편(메타-하네스 안정 인터페이스 설계) |
| **`[원문 확인 사실]`** | 모델 계층 방어(프롬프트·분류기)는 확률적이므로 환경 계층의 결정론적 격리가 선행돼야 한다 | 14편(Auto Mode FNR 17%/5.7%), 15편(피싱 직접 인젝션 24/25 유출, `api.anthropic.com` Files API 우회, 3대 제품 격리 패턴) |
| **`[원문 확인 사실]`** | 생성 비용이 급락하면서 병목은 검증(`verification`)과 인프라로 이동했다 | 12편(`pass@k`/`pass^k`), 17편(인프라 노이즈 +6%p), 18편(GCC 오라클), 19편(98% 테스트 vs 25% 프로덕션, 3중 루프), 20편(Scion VCS) |
| **`[구축 가설]`** | 앤트로픽의 20편 패턴 중 소규모 팀/1인 개발자 규모에서 즉시 ROI가 큰 핵심 축은 **(a) 점진적 공개(`SKILL.md`+CodeMode MCP), (b) 외부 상태+평가자 분리 루프, (c) 격리 샌드박스+20~50태스크 회귀 eval** 3가지다 | 20편의 `Scion`·`Confidential Inference` 등은 초대규모 조직 전용이며, 본 프로젝트 2단계 실제 구현 및 자체 eval 측정을 통해 소규모 환경의 실제 토큰·정확도 개선폭을 검증해야 함 |
| **`[구축 가설]`** | 2단계 실제 구현 시 `LangChain Deep Agents`와 `Pi Agent` 중 어떤 프레임워크를 선택하느냐에 따라 학습자의 "하네스 원리 이해 깊이"와 "프로덕션 기능 구현 속도" 간 트레이드오프가 뚜렷하게 갈린다 | `docs/03-framework-comparison.md`에서 1차 소스 기반 1:1 매핑과 검증 계획을 상세 대조함 |
