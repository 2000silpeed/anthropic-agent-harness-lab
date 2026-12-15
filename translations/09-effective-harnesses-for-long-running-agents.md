# 장기 실행 에이전트를 위한 효과적인 하네스

- **원문 제목**: Effective harnesses for long-running agents
- **원문 URL**: https://www.anthropic.com/research/effective-harnesses-for-long-running-agents
- **챕터**: Chapter 3. 에이전트 하네스
- **게시일**: 2025년 11월 26일
- **팀 / 저자**: Engineering · Justin Young
- **주제**: Agents, Context engineering, Coding, Claude Developer Platform

AI 에이전트의 역량이 높아지면서 개발자들은 몇 시간, 심지어 며칠에 걸친 작업이 필요한 복잡한 과제를 에이전트에 점점 더 많이 맡기고 있다. 그러나 여러 컨텍스트 윈도우(context window)에 걸쳐 에이전트가 일관된 진전을 이루게 만드는 일은 여전히 해결되지 않은 과제로 남아 있다.

장기 실행 에이전트(long-running agent)가 안고 있는 핵심 난제는 서로 분리된 세션(discrete session) 단위로 작업해야 하며, 각 새 세션이 이전 작업에 대한 기억이 전혀 없는 상태로 시작된다는 점이다. 교대 근무하는 엔지니어들로 구성된 소프트웨어 프로젝트를 떠올려 보자. 새로 출근하는 엔지니어마다 이전 교대조에서 무슨 일이 있었는지 전혀 기억하지 못하는 상황과 같다. 컨텍스트 윈도우에는 한계가 있고 대부분의 복잡한 프로젝트는 단일 윈도우 안에서 끝낼 수 없으므로, 에이전트에게는 코딩 세션 사이의 간극을 이어 줄 방법이 필요하다.

우리는 [Claude Agent SDK](https://platform.claude.com/docs/en/agent-sdk/overview)가 수많은 컨텍스트 윈도우에 걸쳐 효과적으로 동작할 수 있도록 두 부분으로 구성된 해법을 개발했다. 첫 실행에서 환경을 구성하는 **초기화 에이전트(initializer agent)**와, 매 세션마다 점진적인 진전을 이루면서 다음 세션을 위한 명확한 산출물(artifact)을 남기는 역할을 맡은 **코딩 에이전트(coding agent)**가 그것이다. 관련 코드 예제는 함께 제공되는 [퀵스타트(quickstart)](https://github.com/anthropics/claude-quickstarts/tree/main/autonomous-coding)에서 확인할 수 있다.

## 장기 실행 에이전트 문제

Claude Agent SDK는 코딩은 물론, 모델이 도구를 사용해 컨텍스트를 수집하고 계획을 세우며 실행해야 하는 다양한 작업에 능숙한 강력한 범용 에이전트 하네스(agent harness)다. 여기에는 압축(compaction) 같은 컨텍스트 관리 기능이 포함되어 있어 에이전트가 컨텍스트 윈도우를 소진하지 않고 작업을 계속할 수 있다. 이론적으로 이러한 구성이라면 에이전트가 원하는 만큼 오랫동안 계속해서 유용한 작업을 수행할 수 있어야 한다.

하지만 압축만으로는 충분하지 않다. 별도의 장치 없이 기본 상태 그대로라면, Opus 4.5 같은 프런티어 코딩 모델을 Claude Agent SDK 위에서 여러 컨텍스트 윈도우에 걸쳐 루프로 실행하더라도 “[claude.ai](http://claude.ai)의 클론을 만들어 달라”는 식의 상위 수준 프롬프트만 주어졌을 때 프로덕션 품질의 웹 앱을 완성하는 데는 미치지 못한다.

Claude의 실패는 두 가지 패턴으로 나타났다. 첫째, 에이전트는 한 번에 너무 많은 일을 처리하려는 경향을 보였다. 사실상 앱 전체를 한 번에 완성(one-shot)하려고 시도하는 셈이었다. 이로 인해 모델이 구현 도중에 컨텍스트를 모두 소진하는 일이 잦았고, 결국 다음 세션은 기능이 절반만 구현되고 문서화도 되어 있지 않은 상태에서 시작해야 했다. 그러면 다음 에이전트는 앞서 무슨 일이 있었는지 추측해야 했고, 기본 앱을 다시 작동시키는 데 상당한 시간을 허비했다. 압축을 적용해도 다음 에이전트에게 항상 완벽하게 명확한 지침이 전달되지는 않기 때문에 이런 문제는 여전히 발생한다.

두 번째 실패 유형은 프로젝트 후반부에 자주 나타났다. 일부 기능이 이미 구축된 뒤에 투입된 후속 에이전트 인스턴스가 주변을 둘러보고 어느 정도 진전이 이루어진 것을 확인한 뒤, 작업이 끝났다고 성급히 선언해 버리는 것이다.

이로써 문제는 두 부분으로 나뉜다. 첫째, 주어진 프롬프트가 요구하는 *모든* 기능의 토대를 마련하는 초기 환경을 구축해, 에이전트가 단계별로 그리고 기능 단위로 작업할 수 있게 준비해야 한다. 둘째, 각 에이전트가 목표를 향해 점진적으로 진전하면서도 세션이 끝날 때 환경을 깨끗한 상태(clean state)로 남겨 두도록 프롬프트를 설계해야 한다. 여기서 “깨끗한 상태”란 메인 브랜치(main branch)에 병합하기에 적합한 수준의 코드를 뜻한다. 즉, 치명적인 버그가 없고 코드가 정돈되고 잘 문서화되어 있으며, 일반적으로 개발자가 관련 없는 엉망인 코드를 먼저 정리할 필요 없이 곧바로 새 기능 작업에 착수할 수 있는 상태다.

내부 실험에서 우리는 이러한 문제를 두 부분으로 된 해법으로 해결했다.

1. 초기화 에이전트: 맨 처음 실행되는 에이전트 세션에 특화된 프롬프트를 사용해 모델이 초기 환경을 설정하도록 요청한다. 여기에는 `init.sh` 스크립트, 에이전트들이 수행한 작업을 기록하는 `claude-progress.txt` 파일, 그리고 어떤 파일들이 추가되었는지 보여 주는 초기 git 커밋이 포함된다.
2. 코딩 에이전트: 이후의 모든 세션에서는 모델에 점진적인 진전을 이룬 뒤 구조화된 업데이트를 남기도록 요청한다.[^1]

여기서 핵심 통찰은 새 컨텍스트 윈도우로 시작하는 에이전트가 현재 작업 상태를 신속하게 파악할 방법을 찾는 것이었으며, 이는 git 히스토리와 함께 `claude-progress.txt` 파일을 활용함으로써 달성되었다. 이러한 관행은 뛰어난 소프트웨어 엔지니어들이 매일 실천하는 업무 방식에서 영감을 얻은 것이다.

## 환경 관리

업데이트된 [Claude 4 프롬프팅 가이드](https://docs.claude.com/en/docs/build-with-claude/prompt-engineering/claude-4-best-practices#multi-context-window-workflows)에서 우리는 “맨 첫 번째 컨텍스트 윈도우에 다른 프롬프트를 사용하는” 하네스 구조를 포함해 다중 컨텍스트 윈도우 워크플로(multi-context window workflow)의 모범 사례를 공유한 바 있다. 이 “다른 프롬프트”는 초기화 에이전트가 향후 코딩 에이전트들이 효과적으로 작업하는 데 필요한 모든 컨텍스트를 갖추도록 환경을 구성하게 요청한다. 여기서는 이러한 환경의 핵심 구성 요소들을 좀 더 깊이 살펴본다.

### 기능 목록

에이전트가 앱을 한 번에 구현하려 하거나 프로젝트가 완료되었다고 성급하게 판단하는 문제를 해결하기 위해, 우리는 초기화 에이전트가 사용자의 초기 프롬프트를 구체화한 포괄적인 기능 요구사항 파일을 작성하도록 지시했다. [claude.ai](http://claude.ai) 클론 예제에서는 “사용자가 새 채팅을 열고, 질문을 입력한 뒤, Enter 키를 누르면 AI 응답을 볼 수 있다”와 같은 200개 이상의 기능이 여기에 해당했다. 이 기능들은 처음에 모두 “실패(failing)” 상태로 표시되어, 이후 코딩 에이전트들이 전체 기능이 어떤 모습이어야 하는지 명확한 윤곽을 파악할 수 있게 했다.

```plaintext
{
    "category": "functional",
    "description": "New chat button creates a fresh conversation",
    "steps": [
      "Navigate to main interface",
      "Click the 'New Chat' button",
      "Verify a new conversation is created",
      "Check that chat area shows welcome state",
      "Verify conversation appears in sidebar"
    ],
    "passes": false
  }
```

우리는 코딩 에이전트가 이 파일을 수정할 때 오직 `passes` 필드의 상태만 변경하도록 지시하며, “테스트를 제거하거나 수정하면 기능이 누락되거나 버그가 발생할 수 있으므로 절대 허용되지 않는다”와 같은 강한 어조의 지침을 사용한다. 여러 차례의 실험 끝에 우리는 이 파일 형식으로 JSON을 채택했는데, 모델이 마크다운(Markdown) 파일보다 JSON 파일을 부적절하게 변경하거나 덮어쓸 가능성이 더 낮기 때문이다.

### 점진적 진전

이러한 초기 환경 스캐폴딩(scaffolding)이 마련된 뒤, 다음 단계의 코딩 에이전트에는 한 번에 단 하나의 기능만 작업하도록 요청했다. 이러한 점진적 접근 방식은 에이전트가 한꺼번에 너무 많은 일을 하려는 경향을 바로잡는 데 결정적인 역할을 했다.

점진적으로 작업하게 된 뒤에도 모델이 코드를 변경하고 나면 환경을 깨끗한 상태로 남겨 두는 것이 여전히 필수적이다. 실험 결과, 이러한 행동을 이끌어 내는 가장 좋은 방법은 모델이 설명이 잘 담긴 커밋 메시지와 함께 진행 상황을 git에 커밋하고, 진행 기록 파일(progress file)에 작업 요약을 작성하도록 지시하는 것이었다. 이를 통해 모델은 잘못된 코드 변경 사항을 git으로 되돌리고(revert) 정상 작동하던 코드베이스 상태로 복구할 수 있었다.

또한 에이전트가 앞서 무슨 일이 있었는지 추측하고 기본 앱을 다시 동작시키는 데 시간을 쓰지 않아도 되므로 효율성도 크게 높아졌다.

### 테스트

우리가 관찰한 마지막 주요 실패 유형은 Claude가 적절한 테스트 없이 기능을 완료로 표시하는 경향이었다. 명시적인 지시가 없으면 Claude는 코드를 수정하고 심지어 단위 테스트(unit test)나 개발 서버를 대상으로 한 `curl` 명령어로 테스트를 수행하기까지 했지만, 해당 기능이 엔드투엔드(end-to-end)로 실제로는 작동하지 않는다는 점을 알아채지 못하곤 했다.

웹 앱을 구축하는 경우, 브라우저 자동화(browser automation) 도구를 사용해 실제 사람 사용자처럼 모든 테스트를 수행하도록 명시적으로 지시하자 Claude는 대부분 기능을 엔드투엔드로 훌륭하게 검증해 냈다.

![Claude가 claude.ai 클론을 테스트하면서 Puppeteer MCP 서버를 통해 촬영한 스크린샷들.](./assets/09/fig-01.gif)

*Claude가 claude.ai 클론을 테스트하면서 Puppeteer MCP 서버를 통해 촬영한 스크린샷들.*

이러한 테스트 도구를 Claude에게 제공하자 성능이 극적으로 향상되었다. 코드만 봐서는 분명히 드러나지 않는 버그를 에이전트가 직접 찾아내고 수정할 수 있었기 때문이다.

물론 Claude의 시각 인식(vision) 기능과 브라우저 자동화 도구의 한계로 인해 모든 종류의 버그를 식별하기 어렵다는 점 등 몇 가지 과제는 여전히 남아 있다. 예를 들어 Claude는 Puppeteer MCP를 통해 브라우저 네이티브 알림 모달(browser-native alert modal)을 볼 수 없으며, 그 결과 이러한 모달에 의존하는 기능들은 상대적으로 버그가 더 많은 경향을 보였다.

## 빠르게 상황 파악하기

위의 요소들이 모두 갖춰진 상태에서, 모든 코딩 에이전트는 상황을 파악하기 위해 일련의 단계를 거치도록 프롬프트로 지시받는다. 그중 일부는 매우 기본적이지만 여전히 유용하다.

1. *`pwd`를 실행해 현재 작업 중인 디렉터리를 확인한다. 이 디렉터리 내의 파일만 편집할 수 있다.*
2. *git 로그와 진행 기록 파일을 읽어 최근에 어떤 작업이 진행되었는지 빠르게 파악한다.*
3. *기능 목록 파일을 읽고 아직 완료되지 않은 기능 중 우선순위가 가장 높은 항목을 선택해 작업을 시작한다.*

이 접근 방식은 Claude가 코드를 어떻게 테스트해야 할지 매번 스스로 알아낼 필요가 없게 해 주므로 매 세션마다 토큰을 절약한다. 또한 초기화 에이전트에게 개발 서버를 실행할 수 있는 `init.sh` 스크립트를 작성하도록 요청하고, 코딩 에이전트가 새 기능을 구현하기 전에 기본적인 엔드투엔드 테스트를 먼저 돌려 보게 하는 것도 도움이 된다.

claude.ai 클론의 경우, 이는 에이전트가 항상 로컬 개발 서버를 띄우고 Puppeteer MCP를 사용해 새 채팅을 시작하고 메시지를 전송하며 응답을 받아 보는 과정을 수행했음을 의미한다. 덕분에 Claude는 앱이 망가진 상태로 남아 있는지 빠르게 확인하고 기존 버그를 즉시 수정할 수 있었다. 만약 에이전트가 그 대신 곧바로 새 기능 구현에 착수했다면 문제가 오히려 더 악화되었을 가능성이 크다.

이러한 구성을 모두 적용하면 일반적인 세션은 다음과 같은 어시스턴트 메시지로 시작된다.

```plaintext
[Assistant] I'll start by getting my bearings and understanding the current state of the project.
[Tool Use] <bash - pwd>
[Tool Use] <read - claude-progress.txt>
[Tool Use] <read - feature_list.json>
[Assistant] Let me check the git log to see recent work.
[Tool Use] <bash - git log --oneline -20>
[Assistant] Now let me check if there's an init.sh script to restart the servers.
<Starts the development server>
[Assistant] Excellent! Now let me navigate to the application and verify that some fundamental features are still working.
<Tests basic functionality>
[Assistant] Based on my verification testing, I can see that the fundamental functionality is working well. The core chat features, theme switching, conversation loading, and error handling are all functioning correctly. Now let me review the tests.json file more comprehensively to understand what needs to be implemented next.
<Starts work on a new feature>
```

#### 에이전트 실패 유형과 해결책

| **문제(Problem)** | **초기화 에이전트 동작(Initializer Agent Behavior)** | **코딩 에이전트 동작(Coding Agent Behavior)** |
| --- | --- | --- |
| Claude가 전체 프로젝트의 완료를 너무 일찍 선언한다. | 기능 목록 파일을 구성한다. 입력 명세(input spec)를 바탕으로 엔드투엔드 기능 설명 목록을 담은 구조화된 JSON 파일을 작성한다. | 세션 시작 시 기능 목록 파일을 읽는다. 작업할 단일 기능 하나를 선택해 착수한다. |
| Claude가 버그가 있거나 진행 상황이 문서화되지 않은 상태로 환경을 남겨 둔다. | 초기 git 저장소와 진행 기록 메모(progress notes) 파일을 작성한다. | 진행 기록 메모 파일과 git 커밋 로그를 읽고 개발 서버에서 기본 테스트를 실행해 문서화되지 않은 버그를 잡아내는 것으로 세션을 시작한다. git 커밋과 진행 상황 업데이트를 기록하며 세션을 마친다. |
| Claude가 기능을 성급하게 완료로 표시한다. | 기능 목록 파일을 구성한다. | 모든 기능을 자체 검증(self-verify)한다. 철저한 테스트를 거친 후에만 기능을 “통과(passing)” 상태로 표시한다. |
| Claude가 앱을 실행하는 방법을 알아내는 데 시간을 허비한다. | 개발 서버를 실행할 수 있는 `init.sh` 스크립트를 작성한다. | `init.sh`를 읽는 것으로 세션을 시작한다. |

*장기 실행 AI 에이전트에서 흔히 나타나는 네 가지 실패 유형과 그 해결책 요약.*

## 향후 과제

이 연구는 모델이 수많은 컨텍스트 윈도우에 걸쳐 점진적으로 진전할 수 있도록 장기 실행 에이전트 하네스에서 적용할 수 있는 하나의 해법 조합을 보여 준다. 그러나 여전히 열려 있는 질문들이 남아 있다.

가장 주목할 만한 질문은 여러 컨텍스트 전반에서 단일 범용 코딩 에이전트가 가장 뛰어난 성능을 발휘하는지, 아니면 멀티 에이전트 아키텍처(multi-agent architecture)를 통해 더 나은 성능을 얻을 수 있는지 아직 명확하지 않다는 점이다. 테스트 에이전트, 품질 보증(QA) 에이전트, 코드 정리 에이전트 같은 특화된 에이전트들이 소프트웨어 개발 수명 주기(software development lifecycle) 전반의 하위 작업을 훨씬 더 잘 수행할 수 있을 것이라는 가설은 충분히 설득력이 있다.

또한 이번 데모는 풀스택(full-stack) 웹 앱 개발에 최적화되어 있다. 향후 과제는 이러한 연구 결과를 다른 분야로 일반화하는 것이다. 예를 들어 과학 연구나 금융 모델링 등에서 요구되는 장기 실행 에이전트 작업에도 이번 교훈의 일부 또는 전부를 적용할 수 있을 가능성이 크다.

## 각주

[^1]: 이 맥락에서 이들을 별개의 에이전트로 지칭하는 이유는 오직 초기 사용자 프롬프트가 다르기 때문이다. 시스템 프롬프트, 도구 집합, 그리고 전반적인 에이전트 하네스는 그 외 모든 면에서 동일했다.

## 감사의 글

Justin Young이 작성했다. 기여해 준 David Hershey, Prithvi Rajasakeran, Jeremy Hadfield, Naia Bouscal, Michael Tingley, Jesse Mu, Jake Eaton, Marius Buleandara, Maggie Vo, Pedram Navid, Nadine Yasser, 그리고 Alex Notov에게 특별한 감사를 전한다.

이 작업은 Claude가 장기(long-horizon) 자율 소프트웨어 엔지니어링을 안전하게 수행할 수 있도록 만들어 준 Anthropic 내 여러 팀, 특히 코드 강화학습(code RL) 팀과 Claude Code 팀의 공동 노력을 반영한다. 함께 기여하고 싶은 관심 있는 지원자는 [anthropic.com/careers](http://anthropic.com/careers)에서 지원할 수 있다.
