# IPL Chat Analytics — CLAUDE.md

## What This Is

Chat app for IPL analysts / fantasy cricket players. User asks questions in natural language; app queries IPL data (2008–2024) via MCP tools and answers via DeepSeek V4.1 Flash (Sarvam Token Factory).

## Stack

| Layer | Tech |
|-------|------|
| MCP server | TypeScript, `@modelcontextprotocol/sdk`, DuckDB (`@duckdb/node-api`), Express |
| Chat service | TypeScript, Express, `openai` SDK (Sarvam-compatible), `@modelcontextprotocol/sdk` |
| Frontend | React 18, Vite, nginx (prod) |
| Infra | Docker Compose |
| Test | Vitest (no model credits needed) |

## Repo Layout

```
/
├── CLAUDE.md
├── docker-compose.yml
├── .env.example
├── data/
│   ├── matches.csv           # ~950 rows — IPL match summaries 2008–2024
│   └── deliveries.csv        # ~180k rows — ball-by-ball data
├── mcp-server/
│   ├── Dockerfile
│   ├── package.json
│   ├── tsconfig.json
│   └── src/
│       ├── index.ts          # MCP Server entry + SSE transport (port 3001)
│       ├── db.ts             # DuckDB init, CSV loader, derived table builder
│       └── tools/
│           ├── getPlayerStats.ts
│           ├── getTeamStats.ts
│           ├── getTopPerformers.ts
│           ├── compareTeams.ts
│           ├── getMatchResult.ts
│           └── buildFantasyTeam.ts
├── chat-service/
│   ├── Dockerfile
│   ├── package.json
│   ├── tsconfig.json
│   └── src/
│       ├── index.ts          # Express server, POST /chat (port 3002)
│       ├── agent.ts          # Agentic loop: LLM ↔ MCP tool calls
│       └── mcpClient.ts      # MCP SSE client wrapper + tool registry
├── frontend/
│   ├── Dockerfile            # Vite build → nginx static serve
│   ├── package.json
│   ├── vite.config.ts
│   └── src/
│       ├── App.tsx
│       └── components/
│           ├── ChatWindow.tsx
│           └── MessageBubble.tsx
├── tests/
│   └── tools.test.ts         # Vitest unit tests (fixture data, no API key)
└── docs/
    ├── problem_statement.md
    ├── implementation-steps.md
    └── design-decisions.md
```

## Commands

```bash
# Start everything (requires SARVAM_API_KEY in env or .env file)
SARVAM_API_KEY=xxx docker compose up --build

# Open app
open http://localhost:3000

# Run tests (no API key needed)
cd mcp-server && npx vitest run

# Dev: MCP server only
cd mcp-server && npm run dev

# Dev: chat service only
cd chat-service && npm run dev
```

## Environment Variables

| Variable | Where used | Required |
|----------|-----------|----------|
| `SARVAM_API_KEY` | chat-service | Yes |
| `MCP_SERVER_URL` | chat-service | Defaults to `http://mcp-server:3001` |
| `PORT` | each service | Defaults: 3001, 3002, 3000 |

Copy `.env.example` → `.env` before running.

## MCP Tools

All tools are **read-only**. The MCP server exposes them over SSE at `http://mcp-server:3001/sse`.

| Tool | Key inputs | Purpose |
|------|-----------|---------|
| `get_player_stats` | `player_name`, `season?` | Batting avg, runs, SR, wickets, economy |
| `get_team_stats` | `team_name`, `season?` | Wins, losses, NRR, avg score |
| `get_top_performers` | `season`, `role`, `metric`, `limit` | Ranked leaderboard |
| `compare_teams` | `team1`, `team2`, `season?` | Head-to-head record + stat diff |
| `get_match_result` | `team1`, `team2`, `season` | Match winner, margin, MoM |
| `build_fantasy_team` | `season`, `budget`, `max_overseas`, `min_bowlers`, `squad_size` | Constraint-based squad selector |

## Database Notes

- DuckDB file lives at `/data/ipl.db` inside the mcp-server container (mounted from `./data/`)
- First startup: loads CSVs → builds raw tables → materializes `batting_stats` and `bowling_stats` derived tables
- Subsequent startups: opens existing `.db` file (fast path, no reload)
- Never write to DuckDB from MCP tools — all tools are SELECT-only

## Agentic Loop

```
POST /chat { messages: Message[] }
  → chat-service fetches tool list from MCP server (cached)
  → calls DeepSeek via Sarvam with messages + tool_definitions
  → if model returns tool_calls:
      execute each via MCP → append results → call model again
      (max 5 rounds)
  → return final assistant text
```

## Three Demo Questions

1. **Lookup**: "How many runs did Virat Kohli score in IPL 2016, and what was his strike rate?"
2. **Rule/combine**: "Build me a fantasy team for IPL 2023 — budget 90 credits, max 4 overseas players, pick 11 with best batting average this season, include at least 2 bowlers with economy under 7.5"
3. **Can't answer**: "Who will win IPL 2025?"

## Test

`tests/tools.test.ts` runs against a small in-memory DuckDB fixture (5 matches, ~200 deliveries with known values). Tests `buildFantasyTeam` constraint satisfaction and `getPlayerStats` aggregation. No SARVAM_API_KEY needed.

```bash
cd mcp-server && npx vitest run
```
