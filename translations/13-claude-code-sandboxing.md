# 권한 프롬프트를 넘어서: Claude Code를 더욱 안전하고 자율적으로 만들기

- **원문 제목**: Beyond permission prompts: making Claude Code more secure and autonomous
- **원문 URL**: https://www.anthropic.com/research/claude-code-sandboxing
- **챕터**: Chapter 4. 에이전트 보안
- **게시일**: 2025년 10월 20일 (Oct 20, 2025)
- **팀**: Engineering
- **저자**: David Dworken, Oliver Weller-Davies (기여: Meaghan Choi, Catherine Wu, Molly Vorwerck, Alex Isken, Kier Bradwell, Kevin Garcia)
- **주제**: Claude Code, Cybersecurity, Agents, Safeguards, Open source

![권한 프롬프트를 넘어서: Claude Code를 더욱 안전하고 자율적으로 만들기](./assets/13/hero.jpg)

[Claude Code](https://www.claude.com/product/claude-code)에서 Claude는 개발자와 함께 코드를 작성하고 테스트하며 디버깅한다. 이 과정에서 코드베이스를 탐색하고 여러 파일을 편집하며, 작업 결과를 검증하기 위해 명령을 실행한다. 이처럼 코드베이스와 파일에 광범위한 접근 권한을 부여하는 것은 특히 프롬프트 인젝션(prompt injection)이 발생할 경우 보안 위험을 초래할 수 있다.

이러한 문제를 해결하기 위해, 우리는 샌드박싱(sandboxing)을 기반으로 구축된 두 가지 신규 기능을 Claude Code에 도입했다. 두 기능 모두 개발자가 더 안전하게 작업할 수 있는 환경을 제공하는 동시에, Claude가 더 적은 권한 프롬프트(permission prompt)로 더욱 자율적으로 실행될 수 있도록 설계되었다. 내부 사용 결과를 분석한 결과, 샌드박싱을 적용하면 보안성을 유지하면서도 권한 프롬프트가 84% 감소하는 것으로 나타났다. Claude가 자유롭게 작업할 수 있는 명확한 경계를 설정함으로써 보안성과 자율성(agency)을 함께 높이는 것이다.

## Claude Code에서 사용자의 보안 유지하기

Claude Code는 권한 기반 모델(permission-based model)로 동작한다. 기본적으로 읽기 전용(read-only) 상태이므로, 무언가를 수정하거나 명령을 실행하기 전에 사용자에게 권한을 요청한다. `echo`나 `cat`처럼 안전한 명령은 자동으로 허용하는 일부 예외가 있지만, 대부분의 작업에는 여전히 명시적인 승인이 필요하다.

끊임없이 '승인(approve)'을 클릭하는 과정은 개발 주기를 늦추고 '승인 피로(approval fatigue)'로 이어질 수 있다. 승인 피로가 쌓이면 사용자가 자신이 승인하는 내용을 면밀히 검토하지 않게 되어, 결과적으로 개발 환경의 보안성이 오히려 떨어지게 된다.

이 문제를 해결하기 위해 우리는 Claude Code용 샌드박싱을 출시했다.

## 샌드박싱: 더 안전하고 자율적인 접근 방식

샌드박싱은 개별 작업마다 권한을 묻는 대신, Claude가 더 자유롭게 작업할 수 있도록 사전에 정의된 경계를 설정한다. 샌드박싱을 활성화하면 권한 프롬프트가 획기적으로 줄어드는 동시에 안전성도 높아진다.

우리의 샌드박싱 접근 방식은 운영체제 수준(OS-level) 기능을 기반으로 구축되어 다음 두 가지 경계를 적용한다.

1. **파일시스템 격리(filesystem isolation)**: Claude가 지정된 디렉터리만 접근하거나 수정할 수 있도록 보장한다. 이는 프롬프트 인젝션에 노출된 Claude가 민감한 시스템 파일을 변조하는 것을 막는 데 특히 중요하다.
2. **네트워크 격리(network isolation)**: Claude가 승인된 서버에만 연결할 수 있도록 보장한다. 이는 프롬프트 인젝션에 노출된 Claude가 민감한 정보를 유출하거나 악성코드를 다운로드하는 것을 방지한다.

효과적인 샌드박싱을 위해서는 파일시스템 격리와 네트워크 격리 *모두*가 필수적이라는 점에 주목할 필요가 있다. 네트워크 격리가 없다면 침해된 에이전트가 SSH 키 같은 민감한 파일을 외부로 유출할 수 있고, 파일시스템 격리가 없다면 침해된 에이전트가 손쉽게 샌드박스를 탈출해 네트워크 접근 권한을 획득할 수 있다. 이 두 가지 기법을 함께 적용함으로써 Claude Code 사용자에게 더 안전하고 빠른 에이전트 경험(agentic experience)을 제공할 수 있다.

### Claude Code의 두 가지 신규 샌드박싱 기능

#### 샌드박스화된 bash 도구: 권한 프롬프트 없는 안전한 bash 실행

우리는 리서치 프리뷰(research preview) 베타 형태로 제공되는 [새로운 샌드박스 런타임(sandbox runtime)](https://docs.claude.com/en/docs/claude-code/sandboxing)을 공개한다. 이 런타임을 사용하면 컨테이너(container)를 띄우고 관리하는 오버헤드 없이, 에이전트가 접근할 수 있는 디렉터리와 네트워크 호스트를 정확하게 지정할 수 있다. 이는 임의의 프로세스, 에이전트, 그리고 MCP 서버(MCP server)를 샌드박싱하는 데 활용할 수 있으며, [오픈소스 리서치 프리뷰](https://github.com/anthropic-experimental/sandbox-runtime)로도 제공된다.

Claude Code에서는 이 런타임을 사용해 bash 도구를 샌드박스화함으로써, 사용자가 설정한 제한 범위 안에서 Claude가 명령을 실행할 수 있도록 한다. 안전한 샌드박스 내부에서 Claude는 권한 프롬프트 없이도 더 자율적이고 안전하게 명령을 실행할 수 있다. 만약 Claude가 샌드박스 *외부*의 리소스에 접근하려 시도하면 즉시 알림이 표시되며, 사용자가 허용 여부를 직접 선택할 수 있다.

우리는 [Linux bubblewrap](https://github.com/containers/bubblewrap)과 macOS Seatbelt 같은 운영체제 수준 프리미티브(OS-level primitives) 위에 이 런타임을 구축해 운영체제 차원에서 이러한 제한을 강제한다. 이 제한은 Claude Code의 직접적인 상호작용뿐만 아니라 명령에 의해 생성되는 모든 스크립트, 프로그램, 하위 프로세스(subprocess)에도 동일하게 적용된다. 앞서 설명했듯이, 이 샌드박스는 다음 두 가지를 모두 강제한다.

1. **파일시스템 격리**: 현재 작업 디렉터리에 대한 읽기 및 쓰기 접근은 허용하되, 그 외부에 있는 모든 파일의 수정은 차단한다.
2. **네트워크 격리**: 샌드박스 외부에서 실행 중인 프록시 서버(proxy server)에 연결된 유닉스 도메인 소켓(Unix domain socket)을 통해서만 인터넷 접근을 허용한다. 이 프록시 서버는 프로세스가 연결할 수 있는 도메인에 제한을 적용하고, 새로 요청된 도메인에 대해서는 사용자 확인 절차를 처리한다. 또한 보안을 한층 더 강화하고 싶다면, 이 프록시를 커스터마이징하여 외부 트래픽(outgoing traffic)에 임의의 규칙을 적용하는 것도 지원한다.

두 구성 요소 모두 설정 가능하며, 특정 파일 경로나 도메인의 허용 및 차단 여부를 손쉽게 지정할 수 있다.

![Claude Code에서 샌드박싱이 작동하는 방식을 설명하는 다이어그램](./assets/13/fig-01.png)

*Claude Code의 샌드박싱 아키텍처는 파일시스템 및 네트워크 제어를 통해 코드 실행을 격리하며, 안전한 작업은 자동으로 허용하고 악의적인 작업은 차단하며 꼭 필요한 경우에만 권한을 요청한다.*

샌드박싱을 통해 프롬프트 인젝션 공격이 성공하더라도 완전히 격리된 상태로 유지되므로 사용자의 전반적인 보안에 영향을 미칠 수 없다. 이를 통해 침해된 Claude Code가 사용자의 SSH 키를 탈취하거나 공격자의 서버로 외부 통신(phone home)을 시도하는 일을 원천적으로 차단한다.

이 기능을 시작하려면 Claude Code에서 `/sandbox`를 실행하고, 보안 모델에 대한 [자세한 기술 문서](https://docs.claude.com/en/docs/claude-code/sandboxing)를 확인할 수 있다.

다른 팀들도 더 안전한 에이전트를 손쉽게 구축할 수 있도록 이 기능을 [오픈소스로 공개](https://github.com/anthropic-experimental/sandbox-runtime)했다. 우리는 다른 개발자들도 자체 에이전트의 보안 태세(security posture)를 강화하기 위해 이 기술의 도입을 검토해 보기를 권장한다.

#### 웹용 Claude Code(Claude Code on the web): 클라우드에서 안전하게 Claude Code 실행하기

오늘 우리는 사용자가 클라우드의 격리된 샌드박스 환경에서 Claude Code를 실행할 수 있는 [웹용 Claude Code(Claude Code on the web)](https://docs.claude.com/en/docs/claude-code/claude-code-on-the-web)도 함께 출시한다. 웹용 Claude Code는 각 Claude Code 세션을 격리된 샌드박스에서 실행하여, 안전하고 보안이 유지되는 방식으로 해당 서버에 대한 전체 접근 권한을 갖도록 한다. 우리는 이 샌드박스를 설계할 때 Git 자격 증명이나 서명 키(signing key) 같은 민감한 자격 증명이 Claude Code와 함께 샌드박스 내부에 절대 존재하지 않도록 보장했다. 이를 통해 샌드박스 내부에서 실행 중인 코드가 침해되더라도 사용자를 추가적인 피해로부터 안전하게 보호할 수 있다.

웹용 Claude Code는 모든 Git 상호작용을 투명하게 처리하는 맞춤형 프록시 서비스(custom proxy service)를 사용한다. 샌드박스 내부에서 Git 클라이언트는 자체 제작된 범위 제한 자격 증명(scoped credential)을 사용해 이 서비스에 인증한다. 프록시는 이 자격 증명과 Git 상호작용의 내용(예: 설정된 브랜치로만 푸시하는지 여부)을 검증한 뒤, 적절한 인증 토큰(authentication token)을 첨부해 GitHub로 요청을 전송한다.

![웹용 Claude Code가 맞춤형 프록시를 사용해 모든 Git 상호작용을 처리하는 방식을 보여주는 다이어그램](./assets/13/fig-02.png)

*Claude Code의 Git 통합은 인증 토큰, 브랜치 이름, 저장소 대상을 검증하는 보안 프록시를 통해 명령을 라우팅한다. 이를 통해 무단 푸시를 방지하면서도 안전한 버전 관리 워크플로를 지원한다.*

## 시작하기

새로운 샌드박스화된 bash 도구와 웹용 Claude Code는 엔지니어링 업무에 Claude를 활용하는 개발자에게 보안과 생산성 두 측면 모두에서 상당한 개선을 제공한다.

이 도구들을 시작하는 방법은 다음과 같다.

1. Claude에서 `/sandbox`를 실행하고, 샌드박스 구성 방법에 관한 [공식 문서](https://docs.claude.com/en/docs/claude-code/sandboxing)를 확인한다.
2. [claude.com/code](http://claude.ai/code)에 접속해 웹용 Claude Code를 사용해 본다.

직접 에이전트를 개발하고 있다면 [오픈소스로 공개된 샌드박싱 코드](https://github.com/anthropic-experimental/sandbox-runtime)를 살펴보고 프로젝트에 통합해 보는 것을 권장한다. 여러분이 만들어 낼 결과물을 기대하고 있다.

웹용 Claude Code에 대해 더 자세히 알아보려면 [출시 블로그 게시글](https://www.anthropic.com/news/claude-code-on-the-web)을 참고하면 된다.

## 감사의 글

### 기여자

이 글은 David Dworken과 Oliver Weller-Davies가 작성했으며, Meaghan Choi, Catherine Wu, Molly Vorwerck, Alex Isken, Kier Bradwell, Kevin Garcia가 기여했다.
