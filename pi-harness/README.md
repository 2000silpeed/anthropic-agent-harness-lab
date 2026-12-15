# `pi-harness`: Pi Agent 최소 코어부터 5단계 하네스 직접 구축

`@earendil-works/pi-coding-agent` (`1.10.0`) + `@earendil-works/pi-codemode` (`quickjs-wasi`) + `@earendil-works/pi-ai` 위에, **빈 코어(`Stage 0`)에서 출발해 앤트로픽 엔지니어링 20편의 핵심 하네스를 단계별로 직접 깎아 붙이는 TypeScript 실행 코드·검증 스위트**입니다.

- 연계 한국어 단계별 강의: [../lectures/pi-from-scratch/INDEX.md](../lectures/pi-from-scratch/INDEX.md)
- 대조 트랙(LangChain Deep Agents): [../docs/04-build-and-verification.md](../docs/04-build-and-verification.md)

## 실행 방법

```bash
cd pi-harness
npm install

# 타입체크 & 빌드
npm run typecheck
npm run build

# 전체 자동화 테스트 (Vitest)
npm test

# 단계별 실행 (오프라인 결정론적 FauxProvider 기본)
npm run stage:0
npm run stage:1
npm run stage:2
npm run stage:3
npm run stage:4
npm run run:all

# 실제 LLM 실행 (--live + API 키)
ANTHROPIC_API_KEY=... npm run stage:1 -- --live --model anthropic/claude-sonnet-4-6
```

## 5단계 진화 구조

| 단계 | 진입점 | 핵심 구현 (`ExtensionAPI` / SDK) |
|---|---|---|
| **Stage 0** | `src/stages/stage0-bare-core.ts` | 최소 코어(`read/bash/edit/write`)만 유지하고 4대 기준선 실패(비대화·표류·자가채점·위험 명령) 재현 |
| **Stage 1** | `src/stages/stage1-aci-skills-codemode.ts` | ACI `concise`/`detailed` + Poka-yoke + `.agents/skills/SKILL.md` 점진 공개 + 실 `quickjs-wasi` `createCodemodeExtension()` |
| **Stage 2** | `src/stages/stage2-relay-subagents.ts` | `feature_list.json` + `pi-progress.txt` + 파일 기반 JSONL `SessionManager` 이어달리기 & `delegate_subagent` 확장 + `pi.appendUsage` |
| **Stage 3** | `src/stages/stage3-evaluator-ablation.ts` | `agent_before_settle` 적대적 Evaluator 루프 + `BashOperations` Brain–Hands 교체 + `sonnet-full`/`opus-slim`/`bare-minimal` Ablation |
| **Stage 4** | `src/stages/stage4-safety-evals.ts` | `tool_call` Reasoning-Blind 2단계 Auto Mode 게이트(차단·Stage 2 FP 해제·복구·3연속 halt) + 24태스크 `pass@k`/`pass^k` & `1x` vs `3x` 인프라 노이즈 |
