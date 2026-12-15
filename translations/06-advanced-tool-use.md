# Claude 개발자 플랫폼의 고급 도구 사용 기능 소개 (Introducing advanced tool use on the Claude Developer Platform)

> **원문 제목**: Introducing advanced tool use on the Claude Developer Platform  
> **원문 URL**: https://www.anthropic.com/research/advanced-tool-use  
> **챕터**: Chapter 2. 에이전트 도구 설계 (2/4)  
> **게시일**: 2025-11-24 (Nov 24, 2025)  
> **팀**: Engineering  
> **주제**: Tool use, Claude Developer Platform, Context engineering, Agents, Model Context Protocol

![Claude 개발자 플랫폼의 고급 도구 사용 기능 소개](./assets/06/cover.jpg)

---

AI 에이전트의 미래는 모델이 수백 개, 심지어 수천 개의 도구를 넘나들며 매끄럽게 협업하는 모습입니다. git 작업, 파일 조작, 패키지 관리자, 테스트 프레임워크, 배포 파이프라인을 통합하는 IDE 어시스턴트를 떠올려 보시기 바랍니다. 혹은 Slack, GitHub, Google Drive, Jira, 사내 데이터베이스, 그리고 수십 개의 MCP 서버를 동시에 연결하는 운영 코디네이터를 생각해 볼 수도 있습니다.

[효과적인 에이전트를 구축](https://www.anthropic.com/research/building-effective-agents)하려면, 에이전트가 모든 도구 정의를 사전에 컨텍스트에 몰아넣지 않고도 무제한 규모의 도구 라이브러리를 다룰 수 있어야 합니다. [MCP와 함께 코드 실행(code execution)을 활용하는 방법](https://www.anthropic.com/engineering/code-execution-with-mcp)을 다룬 당사의 블로그 글에서는 에이전트가 요청을 읽기도 전에 도구 결과와 도구 정의만으로 50,000개 이상의 토큰을 소모할 수 있는 상황을 설명한 바 있습니다. 에이전트는 필요할 때 온디맨드(on-demand)로 도구를 탐색하고 로드하여, 현재 작업과 관련된 도구만 유지할 수 있어야 합니다.

또한 에이전트는 코드 안에서 도구를 호출할 수 있는 능력도 필요합니다. 자연어 기반 도구 호출을 사용하면 매 호출마다 전체 추론 패스(inference pass)가 필요하며, 중간 결과가 유용하든 아니든 컨텍스트에 계속 쌓이게 됩니다. 코드는 반복문, 조건문, 데이터 변환과 같은 오케스트레이션(orchestration) 로직을 표현하는 데 본질적으로 잘 맞습니다. 에이전트는 당면한 작업에 따라 코드 실행과 모델 추론 사이를 유연하게 선택할 수 있어야 합니다.

아울러 에이전트는 스키마 정의뿐만 아니라 예시를 통해서도 올바른 도구 사용법을 학습해야 합니다. JSON 스키마(JSON Schema)는 구조적으로 무엇이 유효한지는 정의하지만, 선택적 매개변수를 언제 포함해야 하는지, 어떤 조합이 합리적인지, 또는 API가 어떤 관례를 기대하는지와 같은 사용 패턴은 표현할 수 없습니다.

오늘 당사는 이를 가능하게 하는 세 가지 기능을 출시합니다.

- **도구 검색 도구(Tool Search Tool)**: Claude가 컨텍스트 윈도우(context window)를 소모하지 않고 검색 도구를 사용해 수천 개의 도구에 접근할 수 있게 해 줍니다.
- **프로그래밍 방식 도구 호출(Programmatic Tool Calling, PTC)**: Claude가 코드 실행 환경 내에서 도구를 호출할 수 있게 하여 모델의 컨텍스트 윈도우에 미치는 영향을 줄여 줍니다.
- **도구 사용 예시(Tool Use Examples)**: 특정 도구를 효과적으로 사용하는 방법을 보여 주는 범용 표준을 제공합니다.

내부 테스트에서 이러한 기능들은 기존의 도구 사용 패턴으로는 불가능했을 것들을 구축하는 데 큰 도움이 되었습니다. 예를 들어, **[Claude for Excel](https://www.claude.com/claude-for-excel)**은 프로그래밍 방식 도구 호출을 사용해 모델의 컨텍스트 윈도우에 과부하를 주지 않으면서 수천 개의 행으로 이루어진 스프레드시트를 읽고 수정합니다.

당사의 경험을 바탕으로 볼 때, 이러한 기능들이 여러분이 Claude로 구축할 수 있는 새로운 가능성을 열어 줄 것이라 믿습니다.

[![고급 도구 사용 소개 영상 썸네일](./assets/06/fig-01.jpg)](https://www.youtube.com/watch?v=2MJDdzSXL74)

## 도구 검색 도구(Tool Search Tool)

### 당면 과제

MCP 도구 정의는 중요한 컨텍스트를 제공하지만, 연결되는 서버가 늘어날수록 토큰 사용량이 빠르게 누적됩니다. 다섯 개의 서버로 구성된 환경을 예로 들어 보겠습니다.

- GitHub: 35개 도구(약 26K 토큰)
- Slack: 11개 도구(약 21K 토큰)
- Sentry: 5개 도구(약 3K 토큰)
- Grafana: 5개 도구(약 3K 토큰)
- Splunk: 2개 도구(약 2K 토큰)

이것만으로도 대화가 시작되기도 전에 58개의 도구가 약 55K 토큰을 소모합니다. 여기에 Jira(단독으로 약 17K 토큰 사용) 같은 서버를 더 추가하면 순식간에 100K 이상의 토큰 오버헤드에 육박하게 됩니다. Anthropic 내부에서는 최적화 이전에 도구 정의만으로 134K 토큰을 소모하는 사례도 확인했습니다.

그러나 토큰 비용만이 유일한 문제는 아닙니다. 가장 흔한 실패 유형은 잘못된 도구 선택과 부정확한 매개변수 입력이며, 특히 `notification-send-user`와 `notification-send-channel`처럼 이름이 비슷한 도구들이 있을 때 이러한 문제가 두드러집니다.

### 당사의 해법

모든 도구 정의를 미리 로드하는 대신, 도구 검색 도구(Tool Search Tool)는 도구를 온디맨드로 탐색합니다. Claude는 현재 작업에 실제로 필요한 도구만 보게 됩니다.

![도구 검색 도구 다이어그램](./assets/06/fig-02.png)
*도구 검색 도구는 Claude의 기존 방식(122,800 토큰)과 비교해 191,300 토큰의 컨텍스트를 보존합니다.*

기존 방식:

- 모든 도구 정의를 사전에 로드(50개 이상의 MCP 도구에 약 72K 토큰)
- 대화 이력과 시스템 프롬프트가 남은 공간을 두고 경쟁
- 총 컨텍스트 소모량: 작업을 시작하기도 전에 약 77K 토큰

도구 검색 도구를 사용한 방식:

- 도구 검색 도구만 사전에 로드(약 500 토큰)
- 필요에 따라 도구를 온디맨드로 탐색(관련 도구 3~5개, 약 3K 토큰)
- 총 컨텍스트 소모량: 약 8.7K 토큰으로 컨텍스트 윈도우의 95%를 보존

이는 전체 도구 라이브러리에 대한 접근성을 유지하면서도 토큰 사용량을 85% 절감하는 효과입니다. 내부 테스트 결과, 대규모 도구 라이브러리를 다루는 MCP 평가에서 정확도가 크게 향상되었습니다. 도구 검색 도구를 활성화했을 때 Opus 4는 49%에서 74%로, Opus 4.5는 79.5%에서 88.1%로 성능이 향상되었습니다.

### 도구 검색 도구의 작동 방식

도구 검색 도구를 사용하면 모든 정의를 미리 로드하는 대신 Claude가 동적으로 도구를 탐색할 수 있습니다. API에 모든 도구 정의를 제공하되, 온디맨드 탐색 대상으로 삼을 도구에 `defer_loading: true`를 표시하여 지연 로딩(deferred loading)을 설정합니다. 지연 로딩된 도구는 처음에는 Claude의 컨텍스트에 로드되지 않습니다. Claude는 도구 검색 도구 자체와 `defer_loading: false`로 설정된 도구(가장 핵심적이고 자주 사용되는 도구)만 보게 됩니다.

Claude가 특정 기능이 필요할 때 관련 도구를 검색합니다. 그러면 도구 검색 도구는 일치하는 도구에 대한 참조를 반환하고, 이 참조들이 Claude의 컨텍스트 안에서 전체 도구 정의로 확장됩니다.

예를 들어 Claude가 GitHub와 상호작용해야 하는 경우 "github"를 검색하면 Slack, Jira, Google Drive의 다른 50개 이상의 도구는 제외하고 `github.createPullRequest`와 `github.listIssues`만 로드됩니다.

이 방식을 통해 Claude는 전체 도구 라이브러리에 접근할 수 있으면서도 실제로 필요한 도구에 대해서만 토큰 비용을 지불하게 됩니다.

**프롬프트 캐싱(prompt caching) 참고 사항:** 지연 로딩된 도구는 초기 프롬프트에서 완전히 제외되므로 도구 검색 도구는 프롬프트 캐싱을 깨뜨리지 않습니다. 해당 도구들은 Claude가 검색한 이후에만 컨텍스트에 추가되기 때문에, 시스템 프롬프트와 핵심 도구 정의는 계속 캐시 가능한 상태로 유지됩니다.

**구현 예시:**

```plaintext
{
  "tools": [
    // Include a tool search tool (regex, BM25, or custom)
    {"type": "tool_search_tool_regex_20251119", "name": "tool_search_tool_regex"},

    // Mark tools for on-demand discovery
    {
      "name": "github.createPullRequest",
      "description": "Create a pull request",
      "input_schema": {...},
      "defer_loading": true
    }
    // ... hundreds more deferred tools with defer_loading: true
  ]
}
```

MCP 서버의 경우, 사용 빈도가 높은 특정 도구만 로드된 상태로 유지하면서 서버 전체를 지연 로딩하도록 설정할 수 있습니다.

```plaintext
{
  "type": "mcp_toolset",
  "mcp_server_name": "google-drive",
  "default_config": {"defer_loading": true}, # defer loading the entire server
  "configs": {
    "search_files": {
"defer_loading": false
    }  // Keep most used tool loaded
  }
}
```

Claude 개발자 플랫폼은 정규표현식(regex) 기반 검색 도구와 BM25 기반 검색 도구를 기본으로 제공하지만, 임베딩(embeddings)이나 기타 전략을 활용해 커스텀 검색 도구를 직접 구현할 수도 있습니다.

### 도구 검색 도구를 사용해야 하는 경우

다른 모든 아키텍처 의사결정과 마찬가지로 도구 검색 도구를 활성화하는 데에도 트레이드오프(trade-off)가 따릅니다. 이 기능은 도구 호출 전에 검색 단계를 하나 추가하므로, 컨텍스트 절감과 정확도 향상 효과가 추가 지연 시간(latency)을 상회할 때 가장 높은 투자 대비 효과(ROI)를 얻을 수 있습니다.

**사용이 권장되는 경우:**

- 도구 정의가 10K 토큰을 초과해 소모하는 경우
- 도구 선택 정확도 문제를 겪고 있는 경우
- 여러 서버를 사용하는 MCP 기반 시스템을 구축하는 경우
- 사용 가능한 도구가 10개 이상인 경우

**효과가 덜한 경우:**

- 도구 라이브러리가 소규모인 경우(10개 미만)
- 모든 세션에서 모든 도구가 자주 사용되는 경우
- 도구 정의가 간결한 경우

## 프로그래밍 방식 도구 호출(Programmatic Tool Calling)

### 당면 과제

워크플로우가 복잡해질수록 기존의 도구 호출 방식은 두 가지 근본적인 문제를 야기합니다.

- **중간 결과로 인한 컨텍스트 오염(context pollution)**: Claude가 10MB 크기의 로그 파일에서 오류 패턴을 분석할 때, 실제로 필요한 것은 오류 빈도 요약뿐인데도 파일 전체가 컨텍스트 윈도우에 들어갑니다. 여러 테이블에 걸쳐 고객 데이터를 조회할 때도 관련성 여부와 무관하게 모든 레코드가 컨텍스트에 누적됩니다. 이러한 중간 결과는 막대한 토큰 예산을 소모하며 중요한 정보를 컨텍스트 윈도우 밖으로 밀어낼 수 있습니다.
- **추론 오버헤드(inference overhead)와 수동 종합**: 각 도구 호출마다 전체 모델 추론 패스(inference passes)가 필요합니다. 결과를 받은 뒤 Claude는 관련 정보를 추출하고, 각 조각이 어떻게 맞물리는지 추론하며, 다음에 무엇을 할지 결정하기 위해 데이터를 일일이 눈으로 훑어봐야("eyeball") 합니다—이 모든 과정이 자연어 처리를 통해 이루어집니다. 5개 도구로 이루어진 워크플로우는 5번의 추론 패스를 의미하며, 여기에 Claude가 각 결과를 파싱하고 값을 비교하며 결론을 종합하는 작업까지 더해집니다. 이는 느릴 뿐만 아니라 오류도 발생하기 쉽습니다.

### 당사의 해법

프로그래밍 방식 도구 호출(Programmatic Tool Calling, PTC)은 Claude가 개별 API 왕복(round-trip) 대신 코드를 통해 도구를 오케스트레이션할 수 있게 해 줍니다. Claude가 한 번에 하나씩 도구를 요청하고 매 결과를 컨텍스트로 돌려받는 대신, 여러 도구를 호출하고 그 출력을 처리하며 실제로 컨텍스트 윈도우에 들어갈 정보를 직접 제어하는 코드를 작성합니다.

Claude는 코드 작성에 뛰어나며, 자연어 도구 호출 대신 Python으로 오케스트레이션 로직을 표현하도록 하면 훨씬 신뢰할 수 있고 정밀한 제어 흐름을 얻을 수 있습니다. 반복문, 조건문, 데이터 변환, 오류 처리가 Claude의 암묵적인 추론이 아니라 코드에 명시적으로 드러나기 때문입니다.

#### 예시: 예산 준수 여부 점검

흔한 비즈니스 작업인 "3분기(Q3) 출장 예산을 초과한 팀원은 누구인가요?"를 생각해 보겠습니다.

사용 가능한 도구는 다음 세 가지입니다.

- `get_team_members(department)` - ID와 직급(level)이 포함된 팀원 목록을 반환합니다.
- `get_expenses(user_id, quarter)` - 특정 사용자의 경비 항목(line items)을 반환합니다.
- `get_budget_by_level(level)` - 직원 직급별 예산 한도를 반환합니다.

**기존 방식**:

- 팀원 목록 조회 → 20명
- 각 팀원의 Q3 경비 조회 → 20회 도구 호출, 각 호출당 50~100개 항목(항공권, 호텔, 식비, 영수증) 반환
- 직원 직급별 예산 한도 조회
- 이 모든 데이터가 Claude의 컨텍스트에 유입: 2,000개 이상의 경비 항목(50KB 이상)
- Claude가 수동으로 각 사람의 경비를 합산하고, 해당 직급의 예산을 찾아 예산 한도와 비교
- 모델과의 더 많은 왕복 통신과 막대한 컨텍스트 소모 발생

**프로그래밍 방식 도구 호출을 사용한 방식**:

각 도구 결과가 Claude에게 돌아가는 대신, Claude가 전체 워크플로우를 오케스트레이션하는 Python 스크립트를 작성합니다. 이 스크립트는 코드 실행 도구(샌드박스 환경) 안에서 실행되며, 여러분의 도구로부터 결과가 필요할 때 일시 중지됩니다. API를 통해 도구 결과를 반환하면 모델이 소비하는 대신 스크립트가 그 결과를 처리합니다. 스크립트는 이어서 실행을 계속하며, Claude는 최종 출력만 보게 됩니다.

![프로그래밍 방식 도구 호출 흐름](./assets/06/fig-03.png)
*프로그래밍 방식 도구 호출을 사용하면 Claude가 개별 API 왕복 대신 코드를 통해 도구를 오케스트레이션하여 도구를 병렬로 실행할 수 있습니다.*

예산 준수 점검 작업을 위해 Claude가 작성하는 오케스트레이션 코드는 다음과 같습니다.

```plaintext
team = await get_team_members("engineering")

# Fetch budgets for each unique level
levels = list(set(m["level"] for m in team))
budget_results = await asyncio.gather(*[
    get_budget_by_level(level) for level in levels
])

# Create a lookup dictionary: {"junior": budget1, "senior": budget2, ...}
budgets = {level: budget for level, budget in zip(levels, budget_results)}

# Fetch all expenses in parallel
expenses = await asyncio.gather(*[
    get_expenses(m["id"], "Q3") for m in team
])

# Find employees who exceeded their travel budget
exceeded = []
for member, exp in zip(team, expenses):
    budget = budgets[member["level"]]
    total = sum(e["amount"] for e in exp)
    if total > budget["travel_limit"]:
        exceeded.append({
            "name": member["name"],
            "spent": total,
            "limit": budget["travel_limit"]
        })

print(json.dumps(exceeded))
```

Claude의 컨텍스트에는 예산을 초과한 2~3명의 최종 결과만 전달됩니다. 2,000개 이상의 경비 항목, 중간 합계, 예산 조회 결과는 Claude의 컨텍스트에 영향을 주지 않으며, 원시 경비 데이터 200KB에서 단 1KB의 결과로 컨텍스트 소모량을 줄여 줍니다.

이로 인한 효율성 향상은 매우 큽니다.

- **토큰 절감**: 중간 결과를 Claude의 컨텍스트 밖으로 유지함으로써 PTC는 토큰 소모량을 극적으로 줄여 줍니다. 복잡한 리서치 작업에서 평균 토큰 사용량이 43,588개에서 27,297개로 37% 감소했습니다.
- **지연 시간 단축**: 각 API 왕복에는 모델 추론(수백 밀리초에서 수 초)이 필요합니다. Claude가 단일 코드 블록 안에서 20개 이상의 도구 호출을 오케스트레이션하면 19회 이상의 추론 패스를 제거할 수 있습니다. API가 매번 모델로 돌아가지 않고 도구 실행을 처리합니다.
- **정확도 향상**: 명시적인 오케스트레이션 로직을 작성함으로써 Claude는 자연어로 여러 도구 결과를 번갈아 다룰 때보다 실수를 덜 저지릅니다. 내부 지식 검색(internal knowledge retrieval) 정확도는 25.6%에서 28.5%로, [GIA 벤치마크](https://arxiv.org/abs/2311.12983)는 46.5%에서 51.2%로 향상되었습니다.

프로덕션 워크플로우는 지저분한 데이터, 조건부 로직, 그리고 확장성이 필요한 작업들을 포함합니다. 프로그래밍 방식 도구 호출을 사용하면 Claude가 이러한 복잡성을 프로그래밍 방식으로 처리하는 동시에, 원시 데이터 처리가 아니라 실행 가능한 결과에 집중할 수 있게 됩니다.

### 프로그래밍 방식 도구 호출의 작동 방식

#### 1. 도구를 코드에서 호출 가능하도록 표시하기

`tools`에 `code_execution`을 추가하고, 프로그래밍 방식 실행에 참여(opt-in)할 도구에 `allowed_callers`를 설정합니다.

```plaintext
{
  "tools": [
    {
      "type": "code_execution_20250825",
      "name": "code_execution"
    },
    {
      "name": "get_team_members",
      "description": "Get all members of a department...",
      "input_schema": {...},
      "allowed_callers": ["code_execution_20250825"] # opt-in to programmatic tool calling
    },
    {
      "name": "get_expenses",
 	...
    },
    {
      "name": "get_budget_by_level",
	...
    }
  ]
}
```

API는 이러한 도구 정의를 Claude가 호출할 수 있는 Python 함수로 변환합니다.

#### 2. Claude가 오케스트레이션 코드 작성하기

한 번에 하나씩 도구를 요청하는 대신 Claude가 Python 코드를 생성합니다.

```plaintext
{
  "type": "server_tool_use",
  "id": "srvtoolu_abc",
  "name": "code_execution",
  "input": {
    "code": "team = get_team_members('engineering')\n..." # the code example above
  }
}
```

#### 3. Claude의 컨텍스트를 거치지 않고 도구 실행하기

코드가 `get_expenses()`를 호출하면 `caller` 필드가 포함된 도구 요청을 받게 됩니다.

```plaintext
{
  "type": "tool_use",
  "id": "toolu_xyz",
  "name": "get_expenses",
  "input": {"user_id": "emp_123", "quarter": "Q3"},
  "caller": {
    "type": "code_execution_20250825",
    "tool_id": "srvtoolu_abc"
  }
}
```

여러분이 결과를 반환하면, 그 결과는 Claude의 컨텍스트가 아니라 코드 실행(Code Execution) 환경 내에서 처리됩니다. 이 요청-응답 주기는 코드 내의 각 도구 호출마다 반복됩니다.

#### 4. 최종 출력만 컨텍스트에 유입되기

코드 실행이 완료되면 코드의 실행 결과만 Claude에게 반환됩니다.

```plaintext
{
  "type": "code_execution_tool_result",
  "tool_use_id": "srvtoolu_abc",
  "content": {
    "stdout": "[{\"name\": \"Alice\", \"spent\": 12500, \"limit\": 10000}...]"
  }
}
```

이것이 Claude가 보는 전부이며, 처리 과정에서 다룬 2,000개 이상의 경비 항목은 보지 않습니다.

### 프로그래밍 방식 도구 호출을 사용해야 하는 경우

프로그래밍 방식 도구 호출은 워크플로우에 코드 실행 단계를 하나 추가합니다. 이러한 추가 오버헤드는 토큰 절감, 지연 시간 개선, 정확도 향상 효과가 클 때 충분한 가치가 있습니다.

**가장 효과적인 경우:**

- 집계 결과나 요약본만 필요한 대규모 데이터셋을 처리하는 경우
- 서로 의존적인 3개 이상의 도구 호출로 이루어진 다단계 워크플로우를 실행하는 경우
- Claude가 보기 전에 도구 결과를 필터링, 정렬 또는 변환해야 하는 경우
- 중간 데이터가 Claude의 추론에 영향을 미치지 않아야 하는 작업을 처리하는 경우
- 많은 항목에 대해 병렬 작업을 실행하는 경우(예: 50개 엔드포인트 점검)

**효과가 덜한 경우:**

- 단순한 단일 도구 호출을 수행하는 경우
- Claude가 모든 중간 결과를 직접 보고 추론해야 하는 작업을 수행하는 경우
- 응답 크기가 작은 빠른 조회 작업을 실행하는 경우

## 도구 사용 예시(Tool Use Examples)

### 당면 과제

JSON 스키마는 타입, 필수 필드, 허용된 열거형(enum) 등 구조를 정의하는 데는 탁월하지만, 선택적 매개변수를 언제 포함해야 하는지, 어떤 조합이 합리적인지, 또는 API가 어떤 관례를 기대하는지와 같은 사용 패턴은 표현할 수 없습니다.

고객 지원 티켓 API를 예로 들어 보겠습니다.

```plaintext
{
  "name": "create_ticket",
  "input_schema": {
    "properties": {
      "title": {"type": "string"},
      "priority": {"enum": ["low", "medium", "high", "critical"]},
      "labels": {"type": "array", "items": {"type": "string"}},
      "reporter": {
        "type": "object",
        "properties": {
          "id": {"type": "string"},
          "name": {"type": "string"},
          "contact": {
            "type": "object",
            "properties": {
              "email": {"type": "string"},
              "phone": {"type": "string"}
            }
          }
        }
      },
      "due_date": {"type": "string"},
      "escalation": {
        "type": "object",
        "properties": {
          "level": {"type": "integer"},
          "notify_manager": {"type": "boolean"},
          "sla_hours": {"type": "integer"}
        }
      }
    },
    "required": ["title"]
  }
}
```

이 스키마는 무엇이 유효한지는 정의하지만 중요한 질문들은 답하지 못한 채 남겨 둡니다.

- **형식 모호성:** `due_date`는 "2024-11-06", "Nov 6, 2024", "2024-11-06T00:00:00Z" 중 어떤 형식을 써야 할까요?
- **ID 관례:** `reporter.id`는 UUID인가요, "USR-12345"인가요, 아니면 그냥 "12345"인가요?
- **중첩 구조 사용법:** Claude는 언제 `reporter.contact`를 채워야 할까요?
- **매개변수 간 상관관계:** `escalation.level`과 `escalation.sla_hours`는 우선순위(priority)와 어떤 관계가 있나요?

이러한 모호함은 잘못된 형식의 도구 호출과 일관성 없는 매개변수 사용으로 이어질 수 있습니다.

### 당사의 해법

도구 사용 예시(Tool Use Examples)를 사용하면 도구 정의 안에 샘플 도구 호출을 직접 제공할 수 있습니다. 스키마에만 의존하는 대신 Claude에게 구체적인 사용 패턴을 보여 줍니다.

```plaintext
{
    "name": "create_ticket",
    "input_schema": { /* same schema as above */ },
    "input_examples": [
      {
        "title": "Login page returns 500 error",
        "priority": "critical",
        "labels": ["bug", "authentication", "production"],
        "reporter": {
          "id": "USR-12345",
          "name": "Jane Smith",
          "contact": {
            "email": "jane@acme.com",
            "phone": "+1-555-0123"
          }
        },
        "due_date": "2024-11-06",
        "escalation": {
          "level": 2,
          "notify_manager": true,
          "sla_hours": 4
        }
      },
      {
        "title": "Add dark mode support",
        "labels": ["feature-request", "ui"],
        "reporter": {
          "id": "USR-67890",
          "name": "Alex Chen"
        }
      },
      {
        "title": "Update API documentation"
      }
    ]
  }
```

이 세 가지 예시를 통해 Claude는 다음을 학습합니다.

- **형식 관례**: 날짜는 `YYYY-MM-DD`, 사용자 ID는 `USR-XXXXX`, 라벨은 케밥 케이스(kebab-case)를 사용합니다.
- **중첩 구조 패턴**: 중첩된 `contact` 객체를 포함해 `reporter` 객체를 어떻게 구성하는지 파악합니다.
- **선택적 매개변수 간 상관관계**: 긴급(critical) 버그는 전체 연락처 정보와 엄격한 SLA를 갖춘 에스컬레이션(escalation)을 포함하고, 기능 요청은 보고자(`reporter`)만 포함하며 연락처/에스컬레이션은 생략하고, 내부 작업은 제목(`title`)만 포함합니다.

당사의 내부 테스트에서 도구 사용 예시는 복잡한 매개변수 처리 정확도를 72%에서 90%로 향상시켰습니다.

### 도구 사용 예시를 사용해야 하는 경우

도구 사용 예시는 도구 정의에 토큰을 추가하므로, 정확도 향상 효과가 추가 비용을 상회할 때 가장 가치가 큽니다.

**가장 효과적인 경우:**

- 유효한 JSON이라고 해서 올바른 사용을 보장하지 않는 복잡한 중첩 구조인 경우
- 선택적 매개변수가 많고 어떤 매개변수를 포함할지에 대한 패턴이 중요한 도구인 경우
- 스키마에 담기지 않는 도메인 특화 관례가 있는 API인 경우
- 어떤 도구를 써야 하는지 예시를 통해 명확히 구분할 수 있는 유사한 도구들인 경우(예: `create_ticket` vs `create_incident`)

**효과가 덜한 경우:**

- 사용법이 명백한 단순한 단일 매개변수 도구인 경우
- Claude가 이미 이해하고 있는 URL이나 이메일 같은 표준 형식인 경우
- JSON 스키마 제약 조건으로 처리하는 편이 더 나은 유효성 검증 문제인 경우

## 모범 사례

실제 세계에서 행동을 수행하는 에이전트를 구축한다는 것은 규모(scale), 복잡성(complexity), 정밀성(precision)을 동시에 다룬다는 뜻입니다. 이 세 가지 기능은 도구 사용 워크플로우의 서로 다른 병목 지점을 해결하기 위해 함께 작동합니다. 이를 효과적으로 조합하는 방법을 소개합니다.

### 기능을 전략적으로 계층화하기

특정 작업을 위해 모든 에이전트가 세 가지 기능을 전부 사용할 필요는 없습니다. 가장 큰 병목 지점부터 시작하시기 바랍니다.

- 도구 정의로 인한 컨텍스트 비대화 → 도구 검색 도구(Tool Search Tool)
- 컨텍스트를 오염시키는 대용량 중간 결과 → 프로그래밍 방식 도구 호출(Programmatic Tool Calling)
- 매개변수 오류 및 잘못된 형식의 호출 → 도구 사용 예시(Tool Use Examples)

이렇게 집중된 접근 방식을 취하면 처음부터 불필요한 복잡성을 더하지 않고 에이전트의 성능을 제한하는 특정 제약 사항을 해결할 수 있습니다.

그다음 필요에 따라 추가 기능을 계층화해 나가십시오. 이 기능들은 상호 보완적입니다. 도구 검색 도구는 올바른 도구를 찾도록 보장하고, 프로그래밍 방식 도구 호출은 효율적인 실행을 보장하며, 도구 사용 예시는 정확한 호출을 보장합니다.

### 더 나은 탐색을 위한 도구 검색 도구 설정하기

도구 검색은 도구 이름과 설명을 기준으로 매칭하므로, 명확하고 서술적인 정의를 작성하면 탐색 정확도가 높아집니다.

```plaintext
// Good
{
    "name": "search_customer_orders",
    "description": "Search for customer orders by date range, status, or total amount. Returns order details including items, shipping, and payment info."
}

// Bad
{
    "name": "query_db_orders",
    "description": "Execute order query"
}
```

Claude가 어떤 도구들을 사용할 수 있는지 알 수 있도록 시스템 프롬프트에 안내를 추가하십시오.

```plaintext
You have access to tools for Slack messaging, Google Drive file management, 
Jira ticket tracking, and GitHub repository operations. Use the tool search 
to find specific capabilities.
```

가장 자주 사용하는 도구 3~5개는 항상 로드된 상태로 유지하고 나머지는 지연 로딩하십시오. 이를 통해 일반적인 작업에 대한 즉각적인 접근성과 나머지 모든 도구에 대한 온디맨드 탐색 사이의 균형을 맞출 수 있습니다.

### 정확한 실행을 위한 프로그래밍 방식 도구 호출 설정하기

Claude는 도구 출력을 파싱하는 코드를 작성하므로 반환 형식을 명확하게 문서화해야 합니다. 이를 통해 Claude가 정확한 파싱 로직을 작성할 수 있습니다.

```plaintext
{
    "name": "get_orders",
    "description": "Retrieve orders for a customer.
Returns:
    List of order objects, each containing:
    - id (str): Order identifier
    - total (float): Order total in USD
    - status (str): One of 'pending', 'shipped', 'delivered'
    - items (list): Array of {sku, quantity, price}
    - created_at (str): ISO 8601 timestamp"
}
```

프로그래밍 방식 오케스트레이션의 이점을 얻을 수 있는 참여(opt-in) 대상 도구는 다음과 같습니다.

- 병렬로 실행할 수 있는 도구(독립적인 작업)
- 재시도해도 안전한 작업(멱등성, idempotent)

### 매개변수 정확도를 위한 도구 사용 예시 설정하기

동작의 명확성을 높일 수 있도록 예시를 구성하십시오.

- 현실적인 데이터를 사용하십시오("string"이나 "value" 대신 실제 도시 이름, 그럴듯한 가격 등).
- 최소(minimal), 부분(partial), 전체(full) 사양 패턴을 모두 포함해 다양성을 보여 주십시오.
- 간결함을 유지하십시오: 도구당 1~5개의 예시가 적절합니다.
- 모호한 지점에 집중하십시오(스키마만으로는 올바른 사용법이 명확하지 않은 경우에만 예시를 추가하십시오).

## 시작하기

이 기능들은 베타 버전으로 제공됩니다. 기능을 활성화하려면 베타 헤더를 추가하고 필요한 도구를 포함하십시오.

```plaintext
client.beta.messages.create(
    betas=["advanced-tool-use-2025-11-20"],
    model="claude-sonnet-4-5-20250929",
    max_tokens=4096,
    tools=[
        {"type": "tool_search_tool_regex_20251119", "name": "tool_search_tool_regex"},
        {"type": "code_execution_20250825", "name": "code_execution"},
        # Your tools with defer_loading, allowed_callers, and input_examples
    ]
)
```

자세한 API 문서와 SDK 예시는 다음 자료를 참고하시기 바랍니다.

- 도구 검색 도구(Tool Search Tool): [문서](https://platform.claude.com/docs/en/agents-and-tools/tool-use/tool-search-tool) 및 [쿡북](https://github.com/anthropics/claude-cookbooks/blob/main/tool_use/tool_search_with_embeddings.ipynb)
- 프로그래밍 방식 도구 호출(Programmatic Tool Calling): [문서](https://platform.claude.com/docs/en/agents-and-tools/tool-use/programmatic-tool-calling) 및 [쿡북](https://github.com/anthropics/claude-cookbooks/blob/main/tool_use/programmatic_tool_calling_ptc.ipynb)
- 도구 사용 예시(Tool Use Examples): [문서](https://platform.claude.com/docs/en/agents-and-tools/tool-use/implement-tool-use#providing-tool-use-examples)

이러한 기능들은 도구 사용을 단순한 함수 호출에서 지능적인 오케스트레이션으로 발전시킵니다. 에이전트가 수십 개의 도구와 대규모 데이터셋을 아우르는 더욱 복잡한 워크플로우를 다루게 됨에 따라, 동적 탐색, 효율적인 실행, 그리고 신뢰할 수 있는 호출은 핵심 기반이 될 것입니다.

여러분이 무엇을 만들어 낼지 기대하고 있습니다.

---

## 감사의 말 (Acknowledgments)

Bin Wu가 작성했으며, Adam Jones, Artur Renault, Henry Tay, Jake Noble, Noah Picard, Sam Jiang 및 Claude Developer Platform 팀이 기여했습니다. 이 작업은 Chris Gorgolewski, Daniel Jiang, Jeremy Fox, Mike Lambert의 기초 연구를 바탕으로 이루어졌습니다. 또한 [Joel Pobar의 LLMVM](https://github.com/9600dev/llmvm), [Cloudflare의 Code Mode](https://blog.cloudflare.com/code-mode/), 그리고 [Code Execution as MCP](https://www.anthropic.com/engineering/code-execution-with-mcp)를 비롯해 AI 생태계 전반에서 영감을 얻었습니다. 아낌없이 지원해 준 Andy Schumeister, Hamish Kerr, Keir Bradwell, Matt Bleifer, Molly Vorwerck에게 특별한 감사를 전합니다.
