# MCP를 활용한 코드 실행: 더 효율적인 에이전트 구축하기 (Code execution with MCP: Building more efficient agents)

> **원문 제목**: Code execution with MCP: Building more efficient agents  
> **원문 URL**: https://www.anthropic.com/research/code-execution-with-mcp  
> **챕터**: Chapter 2. 에이전트 도구 설계 (3/4)  
> **게시일**: 2025-11-04 (Nov 4, 2025)  
> **팀**: Engineering  
> **주제**: Model Context Protocol, Context engineering, Agents, Tool use, Coding

![MCP를 활용한 코드 실행: 더 효율적인 에이전트 구축하기](./assets/07/cover.jpg)

---

[모델 컨텍스트 프로토콜(Model Context Protocol, MCP)](https://modelcontextprotocol.io/)은 AI 에이전트를 외부 시스템에 연결하기 위한 개방형 표준입니다. 전통적으로 에이전트를 도구 및 데이터에 연결하려면 각 조합마다 맞춤형 통합(custom integration)이 필요했으며, 이는 파편화와 중복 작업을 초래하여 진정으로 연결된 시스템을 확장하기 어렵게 만들었습니다. MCP는 보편적인 프로토콜을 제공합니다. 개발자가 에이전트에 MCP를 한 번만 구현하면 전체 통합 생태계를 활용할 수 있습니다.

2024년 11월 MCP를 출시한 이후 도입이 빠르게 확산되었습니다. 커뮤니티는 수천 개의 [MCP 서버](https://github.com/modelcontextprotocol/servers)를 구축했고, 모든 주요 프로그래밍 언어용 [SDK](https://modelcontextprotocol.io/docs/sdk)가 제공되며, 업계는 에이전트를 도구와 데이터에 연결하는 사실상의 표준(de-facto standard)으로 MCP를 채택했습니다.

오늘날 개발자들은 수십 개의 MCP 서버에 걸쳐 수백 또는 수천 개의 도구에 접근할 수 있는 에이전트를 일상적으로 구축합니다. 그러나 연결된 도구의 수가 늘어남에 따라 모든 도구 정의를 사전에 불러오고 중간 결과를 컨텍스트 윈도우(context window)를 통해 전달하는 방식은 에이전트의 속도를 저하시키고 비용을 증가시킵니다.

이 블로그 글에서는 코드 실행(code execution)을 통해 에이전트가 더 적은 토큰을 사용하면서도 더 많은 도구를 다루며 MCP 서버와 더욱 효율적으로 상호작용할 수 있는 방법을 살펴봅니다.

## 도구로 인한 과도한 토큰 소비가 에이전트 효율을 떨어뜨립니다

MCP 사용이 확장됨에 따라 에이전트의 비용과 지연 시간(latency)을 증가시키는 두 가지 흔한 패턴이 나타납니다.

1. 도구 정의가 컨텍스트 윈도우에 과부하를 줍니다.
2. 중간 도구 결과가 추가 토큰을 소비합니다.

### 1. 도구 정의가 컨텍스트 윈도우에 과부하를 줍니다

대부분의 MCP 클라이언트는 모든 도구 정의를 사전에 컨텍스트에 직접 불러와, 직접 도구 호출(direct tool-calling) 문법을 사용하여 모델에 노출합니다. 이러한 도구 정의는 다음과 같은 형태를 띱니다.

```plaintext
gdrive.getDocument
     Description: Retrieves a document from Google Drive
     Parameters:
                documentId (required, string): The ID of the document to retrieve
                fields (optional, string): Specific fields to return
     Returns: Document object with title, body content, metadata, permissions, etc.
```

```plaintext
salesforce.updateRecord
    Description: Updates a record in Salesforce
    Parameters:
               objectType (required, string): Type of Salesforce object (Lead, Contact,      Account, etc.)
               recordId (required, string): The ID of the record to update
               data (required, object): Fields to update with their new values
     Returns: Updated record object with confirmation
```

도구 설명이 컨텍스트 윈도우 공간을 더 많이 차지할수록 응답 시간과 비용이 증가합니다. 에이전트가 수천 개의 도구에 연결된 경우, 요청을 읽기도 전에 수십만 개의 토큰을 처리해야 합니다.

### 2. 중간 도구 결과가 추가 토큰을 소비합니다

대부분의 MCP 클라이언트는 모델이 MCP 도구를 직접 호출할 수 있도록 허용합니다. 예를 들어 에이전트에게 "Google Drive에서 내 회의 녹취록을 다운로드해 Salesforce 리드에 첨부해 줘."라고 요청할 수 있습니다.

그러면 모델은 다음과 같은 호출을 수행합니다.

```plaintext
TOOL CALL: gdrive.getDocument(documentId: "abc123")
        → returns "Discussed Q4 goals...\n[full transcript text]"
           (loaded into model context)

TOOL CALL: salesforce.updateRecord(
			objectType: "SalesMeeting",
			recordId: "00Q5f000001abcXYZ",
  			data: { "Notes": "Discussed Q4 goals...\n[full transcript text written out]" }
		)
		(model needs to write entire transcript into context again)
```

모든 중간 결과는 반드시 모델을 거쳐야 합니다. 이 예시에서는 전체 통화 녹취록이 두 번 흐르게 됩니다. 2시간짜리 영업 회의의 경우, 이는 추가로 50,000토큰을 처리해야 함을 의미할 수 있습니다. 더 큰 문서는 컨텍스트 윈도우 한도를 초과하여 워크플로를 중단시킬 수도 있습니다.

대용량 문서나 복잡한 데이터 구조를 다룰 때 모델은 도구 호출 간에 데이터를 복사하는 과정에서 실수를 저지를 가능성이 더 높아집니다.

![MCP 클라이언트가 MCP 서버 및 LLM과 함께 동작하는 방식을 나타낸 그림](./assets/07/fig-01.png)
*MCP 클라이언트는 도구 정의를 모델의 컨텍스트 윈도우에 불러오고, 각 도구 호출과 결과가 작업 사이마다 모델을 거치는 메시지 루프를 조율합니다.*

## MCP를 활용한 코드 실행으로 컨텍스트 효율을 높입니다

에이전트를 위한 코드 실행 환경이 보편화되면서, MCP 서버를 직접 도구 호출 대신 코드 API(code API)로 제공하는 해결책이 가능해졌습니다. 그러면 에이전트는 코드를 작성해 MCP 서버와 상호작용할 수 있습니다. 이 접근 방식은 두 가지 과제를 모두 해결합니다. 에이전트는 필요한 도구만 불러올 수 있고, 결과를 모델에 돌려주기 전에 실행 환경에서 데이터를 처리할 수 있습니다.

이를 구현하는 방법은 여러 가지가 있습니다. 한 가지 접근 방식은 연결된 MCP 서버에서 사용 가능한 모든 도구의 파일 트리를 생성하는 것입니다. 다음은 TypeScript를 사용한 구현 예시입니다.

```plaintext
servers
├── google-drive
│   ├── getDocument.ts
│   ├── ... (other tools)
│   └── index.ts
├── salesforce
│   ├── updateRecord.ts
│   ├── ... (other tools)
│   └── index.ts
└── ... (other servers)
```

그러면 각 도구는 다음과 같은 하나의 파일에 대응됩니다.

```plaintext
// ./servers/google-drive/getDocument.ts
import { callMCPTool } from "../../../client.js";

interface GetDocumentInput {
  documentId: string;
}

interface GetDocumentResponse {
  content: string;
}

/* Read a document from Google Drive */
export async function getDocument(input: GetDocumentInput): Promise<GetDocumentResponse> {
  return callMCPTool<GetDocumentResponse>('google_drive__get_document', input);
}
```

앞서 살펴본 Google Drive에서 Salesforce로의 예시는 다음과 같은 코드가 됩니다.

```plaintext
// Read transcript from Google Docs and add to Salesforce prospect
import * as gdrive from './servers/google-drive';
import * as salesforce from './servers/salesforce';

const transcript = (await gdrive.getDocument({ documentId: 'abc123' })).content;
await salesforce.updateRecord({
  objectType: 'SalesMeeting',
  recordId: '00Q5f000001abcXYZ',
  data: { Notes: transcript }
});
```

에이전트는 파일 시스템을 탐색하여 도구를 발견합니다. `./servers/` 디렉터리의 목록을 조회해 사용 가능한 서버(`google-drive`, `salesforce` 등)를 찾은 다음, 필요한 특정 도구 파일(`getDocument.ts`, `updateRecord.ts` 등)을 읽어 각 도구의 인터페이스를 파악합니다. 이를 통해 에이전트는 현재 작업에 필요한 정의만 불러올 수 있습니다. 이로써 토큰 사용량이 150,000토큰에서 2,000토큰으로 줄어들어 시간과 비용이 98.7% 절감됩니다.

Cloudflare도 [유사한 연구 결과를 발표했으며](https://blog.cloudflare.com/code-mode/), MCP를 활용한 코드 실행을 "코드 모드(Code Mode)"라고 불렀습니다. 핵심 통찰은 동일합니다. LLM은 코드 작성에 능숙하며, 개발자는 이 강점을 활용해 MCP 서버와 더욱 효율적으로 상호작용하는 에이전트를 구축해야 합니다.

## MCP를 활용한 코드 실행의 이점

MCP를 활용한 코드 실행은 필요할 때만 도구를 불러오고, 데이터가 모델에 도달하기 전에 필터링하며, 복잡한 로직을 한 단계에서 실행함으로써 에이전트가 컨텍스트를 더 효율적으로 사용할 수 있게 해줍니다. 또한 이 접근 방식에는 보안 및 상태 관리 측면의 이점도 있습니다.

### 점진적 공개(Progressive disclosure)

모델은 파일 시스템을 탐색하는 데 매우 뛰어납니다. 도구를 파일 시스템 위의 코드로 제공하면 모델이 모든 도구 정의를 사전에 읽는 대신 필요할 때(on-demand) 읽을 수 있습니다.

대안으로, 관련 정의를 찾을 수 있는 `search_tools` 도구를 서버에 추가할 수도 있습니다. 예를 들어 앞서 사용한 가상의 Salesforce 서버로 작업할 때, 에이전트는 "salesforce"를 검색하여 현재 작업에 필요한 도구만 불러옵니다. `search_tools` 도구에 에이전트가 필요한 세부 정보 수준(예: 이름만, 이름과 설명, 또는 스키마가 포함된 전체 정의)을 선택할 수 있는 세부 수준(detail level) 매개변수를 포함하면 에이전트가 컨텍스트를 절약하고 도구를 효율적으로 찾는 데에도 도움이 됩니다.

### 컨텍스트 효율적 도구 결과(Context efficient tool results)

대규모 데이터셋을 다룰 때 에이전트는 결과를 반환하기 전에 코드에서 데이터를 필터링하고 변환할 수 있습니다. 10,000행짜리 스프레드시트를 가져오는 상황을 생각해 보겠습니다.

```plaintext
// Without code execution - all rows flow through context
TOOL CALL: gdrive.getSheet(sheetId: 'abc123')
        → returns 10,000 rows in context to filter manually

// With code execution - filter in the execution environment
const allRows = await gdrive.getSheet({ sheetId: 'abc123' });
const pendingOrders = allRows.filter(row => 
  row["Status"] === 'pending'
);
console.log(`Found ${pendingOrders.length} pending orders`);
console.log(pendingOrders.slice(0, 5)); // Only log first 5 for review
```

에이전트는 10,000행 대신 5행만 보게 됩니다. 집계(aggregation), 여러 데이터 소스 간의 조인(join), 특정 필드 추출에도 유사한 패턴을 적용할 수 있으며, 이 모든 작업을 컨텍스트 윈도우를 부풀리지 않고 수행할 수 있습니다.

#### 더욱 강력하고 컨텍스트 효율적인 제어 흐름(control flow)

반복문, 조건문, 오류 처리를 개별 도구 호출을 연쇄적으로 연결하는 대신 친숙한 코드 패턴으로 작성할 수 있습니다. 예를 들어 Slack에서 배포 알림을 기다려야 한다면 에이전트는 다음과 같이 작성할 수 있습니다.

```plaintext
let found = false;
while (!found) {
  const messages = await slack.getChannelHistory({ channel: 'C123456' });
  found = messages.some(m => m.text.includes('deployment complete'));
  if (!found) await new Promise(r => setTimeout(r, 5000));
}
console.log('Deployment notification received');
```

이 접근 방식은 에이전트 루프를 통해 MCP 도구 호출과 대기(sleep) 명령을 번갈아 수행하는 것보다 훨씬 효율적입니다.

또한 실행 가능한 조건문 트리(conditional tree)를 미리 작성해 두면 "최초 토큰 생성 시간(time to first token)" 지연 시간도 줄일 수 있습니다. 모델이 if 문을 평가할 때까지 기다리는 대신, 에이전트가 코드 실행 환경에 이를 맡길 수 있기 때문입니다.

### 프라이버시 보호 작업(Privacy-preserving operations)

에이전트가 MCP와 함께 코드 실행을 사용하면 중간 결과는 기본적으로 실행 환경 내부에 머뭅니다. 이렇게 하면 에이전트는 명시적으로 로그를 남기거나 반환한 내용만 보게 되므로, 모델과 공유하고 싶지 않은 데이터가 모델의 컨텍스트에 전혀 들어가지 않은 채 워크플로를 통과할 수 있습니다.

더욱 민감한 워크로드의 경우, 에이전트 하네스(agent harness)가 민감한 데이터를 자동으로 토큰화(tokenization)할 수 있습니다. 예를 들어 스프레드시트에서 고객 연락처 정보를 Salesforce로 가져와야 한다고 가정해 보겠습니다. 에이전트는 다음과 같이 작성합니다.

```plaintext
const sheet = await gdrive.getSheet({ sheetId: 'abc123' });
for (const row of sheet.rows) {
  await salesforce.updateRecord({
    objectType: 'Lead',
    recordId: row.salesforceId,
    data: { 
      Email: row.email,
      Phone: row.phone,
      Name: row.name
    }
  });
}
console.log(`Updated ${sheet.rows.length} leads`);
```

MCP 클라이언트는 데이터가 모델에 도달하기 전에 이를 가로채 개인식별정보(PII)를 토큰화합니다.

```plaintext
// What the agent would see, if it logged the sheet.rows:
[
  { salesforceId: '00Q...', email: '[EMAIL_1]', phone: '[PHONE_1]', name: '[NAME_1]' },
  { salesforceId: '00Q...', email: '[EMAIL_2]', phone: '[PHONE_2]', name: '[NAME_2]' },
  ...
]
```

이후 해당 데이터가 다른 MCP 도구 호출에서 공유될 때, MCP 클라이언트의 조회(lookup)를 통해 역토큰화(untokenize)됩니다. 실제 이메일 주소, 전화번호, 이름은 Google Sheets에서 Salesforce로 전달되지만 결코 모델을 거치지 않습니다. 이를 통해 에이전트가 실수로 민감한 데이터를 로깅하거나 처리하는 일을 방지할 수 있습니다. 또한 이를 활용해 데이터가 어디서 어디로 흐를 수 있는지 선택하는 결정론적 보안 규칙(deterministic security rules)을 정의할 수도 있습니다.

### 상태 영속성(state persistence)과 스킬(skills)

파일 시스템 접근 권한이 있는 코드 실행을 통해 에이전트는 여러 작업에 걸쳐 상태를 유지할 수 있습니다. 에이전트는 중간 결과를 파일에 기록함으로써 작업을 재개하고 진행 상황을 추적할 수 있습니다.

```plaintext
const leads = await salesforce.query({ 
  query: 'SELECT Id, Email FROM Lead LIMIT 1000' 
});
const csvData = leads.map(l => `${l.Id},${l.Email}`).join('\n');
await fs.writeFile('./workspace/leads.csv', csvData);

// Later execution picks up where it left off
const saved = await fs.readFile('./workspace/leads.csv', 'utf-8');
```

에이전트는 자신이 작성한 코드를 재사용 가능한 함수로 영속화할 수도 있습니다. 에이전트가 특정 작업에 대해 정상 동작하는 코드를 개발하고 나면, 추후 사용을 위해 그 구현을 저장해 둘 수 있습니다.

```plaintext
// In ./skills/save-sheet-as-csv.ts
import * as gdrive from './servers/google-drive';
export async function saveSheetAsCsv(sheetId: string) {
  const data = await gdrive.getSheet({ sheetId });
  const csv = data.map(row => row.join(',')).join('\n');
  await fs.writeFile(`./workspace/sheet-${sheetId}.csv`, csv);
  return `./workspace/sheet-${sheetId}.csv`;
}

// Later, in any agent execution:
import { saveSheetAsCsv } from './skills/save-sheet-as-csv';
const csvPath = await saveSheetAsCsv('abc123');
```

이는 모델이 전문화된 작업의 성능을 향상시키기 위해 활용하는 재사용 가능한 지침, 스크립트, 리소스 폴더를 의미하는 [스킬(Skills)](https://docs.claude.com/en/docs/agents-and-tools/agent-skills/overview) 개념과 밀접하게 연결됩니다. 이렇게 저장된 함수에 `SKILL.md` 파일을 추가하면 모델이 참조하고 사용할 수 있는 구조화된 스킬이 만들어집니다. 시간이 지남에 따라 에이전트는 상위 수준의 역량을 담은 도구 상자를 구축하며, 가장 효과적으로 일하는 데 필요한 스캐폴딩(scaffolding)을 스스로 발전시켜 나갈 수 있습니다.

다만 코드 실행에는 고유한 복잡성이 수반된다는 점에 유의해야 합니다. 에이전트가 생성한 코드를 실행하려면 적절한 [샌드박싱(sandboxing)](https://www.anthropic.com/engineering/claude-code-sandboxing), 리소스 제한, 모니터링을 갖춘 안전한 실행 환경이 필요합니다. 이러한 인프라 요구 사항은 직접 도구 호출 방식에서는 피할 수 있는 운영 오버헤드와 보안 고려 사항을 추가합니다. 토큰 비용 절감, 지연 시간 단축, 도구 조합(tool composition) 개선이라는 코드 실행의 이점은 이러한 구현 비용과 저울질하여 판단해야 합니다.

## 요약

MCP는 에이전트가 수많은 도구 및 시스템에 연결하기 위한 기반 프로토콜을 제공합니다. 그러나 연결된 서버가 너무 많아지면 도구 정의와 결과가 과도한 토큰을 소비하여 에이전트의 효율을 떨어뜨릴 수 있습니다.

컨텍스트 관리, 도구 조합, 상태 영속성 등 여기서 다룬 많은 문제들이 새롭게 느껴지지만, 소프트웨어 엔지니어링 분야에는 이미 알려진 해결책이 존재합니다. 코드 실행은 이러한 확립된 패턴을 에이전트에 적용하여, 에이전트가 친숙한 프로그래밍 구문을 사용해 MCP 서버와 더욱 효율적으로 상호작용할 수 있도록 합니다. 이 접근 방식을 직접 구현해 보신다면 [MCP 커뮤니티](https://modelcontextprotocol.io/community/communication)에 결과를 공유해 주시기를 권장합니다.

---

## 감사의 글

이 글은 Adam Jones와 Conor Kelly가 작성했습니다. 초안에 피드백을 주신 Jeremy Fox, Jerome Swannack, Stuart Ritchie, Molly Vorwerck, Matt Samuels, Maggie Vo에게 감사드립니다.
