/**
 * Pi Agent (@earendil-works/pi-codemode + @earendil-works/pi-mcp) Reference Workflow
 *
 * Demonstrates Anthropic Ch.2 #7 ("Code execution with MCP"):
 * 1. Upfront system prompt contains ONLY a 1-line namespace summary per MCP server (no 36-tool JSON bloat).
 * 2. Inside the quickjs-wasi sandbox, the script discovers exact signatures with `searchTools()` / `api()`.
 * 3. Large raw payloads (>20KB) are filtered inside the sandbox; PII is tokenized before leaving the VM.
 * 4. Branch-scoped intermediate results can be persisted via `store()` without passing through LLM context.
 */

interface CodeModeRuntime {
  searchTools(query: string): Promise<Array<{ name: string; signature: string }>>;
  api(namespace: string): Promise<string>;
  store(key: string, value: unknown): Promise<void>;
  tools: {
    sentry: {
      queryEvents(params: { service: string; limit: number }): Promise<Array<Record<string, unknown>>>;
    };
  };
}

const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;

function tokenizePii(raw: string, tokenMap: Map<string, string>): string {
  return raw.replace(EMAIL_RE, (match) => {
    let token = tokenMap.get(match);
    if (!token) {
      token = `[EMAIL_${tokenMap.size + 1}]`;
      tokenMap.set(match, token);
    }
    return token;
  });
}

export async function runTelemetryAuditInCodeMode(rt: CodeModeRuntime): Promise<string> {
  // Step 1: Discover only needed tool signatures on demand (keeps prompt cache prefix intact)
  const matches = await rt.searchTools("sentry query events latency");
  if (matches.length === 0) {
    return JSON.stringify({ error: "No matching sentry query tool found" });
  }

  // Step 2: Fetch full >20KB raw payload inside QuickJS sandbox (never sent raw to LLM)
  const rawEvents = await rt.tools.sentry.queryEvents({ service: "checkout-api", limit: 1200 });

  // Step 3: Filter & tokenize PII inside sandbox before emitting concise stdout
  const piiMap = new Map<string, string>();
  const highLatency = rawEvents
    .filter((evt) => Number(evt.latency_ms ?? 0) >= 1000)
    .slice(0, 5)
    .map((evt) => ({
      event_id: String(evt.event_id ?? ""),
      latency_ms: Number(evt.latency_ms ?? 0),
      reporter: tokenizePii(String(evt.reporter_email ?? ""), piiMap),
    }));

  // Step 4: Persist full filtered table in branch-scoped store; return only compact summary to model
  await rt.store("checkout_high_latency_digest", {
    totalScanned: rawEvents.length,
    matchedCount: highLatency.length,
    topAnomalies: highLatency,
  });

  return JSON.stringify({
    scanned: rawEvents.length,
    anomaliesReturned: highLatency.length,
    piiTokensRedacted: piiMap.size,
    topAnomalies: highLatency,
  });
}
