# Design Decisions

## Why DuckDB

DuckDB is an embedded columnar analytical database. The deliveries table has ~180,000 rows; queries like "sum runs per batsman per season" or "group by bowler, count wickets" are exactly the aggregation patterns columnar storage is optimized for. A row-oriented DB (SQLite) would require full-table scans for every GROUP BY query; DuckDB vectorizes these operations.

**Trade-off**: DuckDB does not support concurrent writes — only one writer at a time. That is acceptable here because all MCP tools are SELECT-only. The `.db` file is never written after initial CSV ingestion.

**Alternative considered**: SQLite with precomputed CSV imports. Rejected because DuckDB's `read_csv_auto` handles schema inference automatically and its analytical query performance is significantly better for this workload.

## Why SSE Transport for MCP

The MCP SDK supports two transport modes: `stdio` (subprocess pipes) and SSE (HTTP). SSE was chosen because the MCP server and chat service run as separate Docker Compose services and communicate over the `docker-compose` internal network. `stdio` requires the caller to spawn the MCP server as a child process — not viable across container boundaries.

**Trade-off**: SSE requires a persistent HTTP connection per client session and slightly more setup (Express routes for `/sse` and `/messages`) compared to stdio's simpler pipe-based IPC.

## Why Sarvam Token Factory / DeepSeek V4.1 Flash

The Sarvam Token Factory exposes an OpenAI-compatible `/v1/chat/completions` endpoint, so the standard `openai` npm package works without modification — just a `baseURL` swap. DeepSeek V4.1 Flash has strong tool-calling capability and low latency, which is important for the agentic loop that may make 2–3 sequential tool calls per user question.

**Trade-off**: This creates a dependency on Sarvam's API availability. The `openai` SDK's `baseURL` override makes it trivial to swap to another provider.

## Greedy Knapsack for Fantasy Team

`buildFantasyTeam` uses a greedy approach: score players by a weighted composite (batting_avg, strike_rate, wickets, economy), sort descending, pick greedily while satisfying constraints (budget, overseas cap, bowler minimum). This is O(n log n) and always terminates.

**Trade-off**: Greedy is not guaranteed to find the globally optimal squad. True optimal requires 0/1 knapsack (exponential in worst case) or ILP. For 50 players and a budget of 90 credits, greedy produces good-enough squads in <1ms.

## Derived Tables Built at Startup

`batting_stats` and `bowling_stats` are materialized into DuckDB tables on first run rather than computed as views on each tool call. This keeps per-query latency under 5ms even on a cold start.

**Trade-off**: Initial startup takes ~3–5 seconds to scan 180k delivery rows. Subsequent restarts skip the build (idempotent check via `information_schema.tables`).

## Deliberately Left Out

- **User authentication**: no login, no session management — the app is a single-user local tool
- **Streaming responses**: the LLM response is returned in full; streaming would require server-sent events on the `/chat` route and a streaming React renderer
- **Write tools**: all MCP tools are SELECT-only; no tool can modify the dataset
- **Persistent chat history**: messages are held in React state only; a page refresh clears history
