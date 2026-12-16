# Implementation Steps

Ordered by dependency. Each step is atomic — commit after each phase.

---

## Phase 0: Scaffold

**Step 0.1 — Root config files**
- Create `docker-compose.yml` with three services: `mcp-server` (3001), `chat-service` (3002), `frontend` (3000)
- Create `.env.example` with `SARVAM_API_KEY=`
- Create `.gitignore` (node_modules, dist, .env, *.db, .duckdb)

**Step 0.2 — Directory skeleton**
- Create empty dirs: `mcp-server/src/tools/`, `chat-service/src/`, `frontend/src/components/`, `tests/`, `data/`

---

## Phase 1: Dataset

**Step 1.1 — Download IPL CSVs**
- Source: Kaggle "IPL Complete Dataset 2008–2024"
- Files needed: `matches.csv`, `deliveries.csv`
- Place in `data/`
- Verify row counts: matches ~950, deliveries ~180k

**Step 1.2 — Inspect schema**
- `matches.csv` columns: `id, season, city, date, team1, team2, toss_winner, toss_decision, result, winner, win_by_runs, win_by_wickets, player_of_match, venue, eliminator, method, umpire1, umpire2`
- `deliveries.csv` columns: `match_id, inning, batting_team, bowling_team, over, ball, batsman, non_striker, bowler, is_super_over, wide_runs, bye_runs, legbye_runs, noball_runs, penalty_runs, batsman_runs, extra_runs, total_runs, player_dismissed, dismissal_kind, fielder`
- Note any nulls or inconsistencies to handle in `db.ts`

---

## Phase 2: MCP Server

### Step 2.1 — Package setup (`mcp-server/`)

```json
// package.json dependencies
"@modelcontextprotocol/sdk": "^1.x",
"@duckdb/node-api": "^1.x",
"express": "^4.x"

// devDependencies
"typescript", "tsx", "vitest", "@types/express", "@types/node"
```

`tsconfig.json`: `module: NodeNext`, `target: ES2022`, `strict: true`

`scripts`:
- `"dev": "tsx watch src/index.ts"`
- `"build": "tsc"`
- `"start": "node dist/index.js"`
- `"test": "vitest run"`

### Step 2.2 — `db.ts` (DuckDB init + data loader)

```typescript
// Responsibilities:
// 1. Open or create DuckDB at DB_PATH (/data/ipl.db)
// 2. Check if tables exist (matches, deliveries)
// 3. If not: CREATE TABLE matches AS SELECT * FROM read_csv_auto(MATCHES_CSV)
//           CREATE TABLE deliveries AS SELECT * FROM read_csv_auto(DELIVERIES_CSV)
// 4. Build derived tables:
//    - batting_stats: per (player, season) aggregation from deliveries
//    - bowling_stats: per (player, season) aggregation from deliveries
//    - player_credits: static lookup table (player → overseas flag, role, credit_value)
// 5. Export: getDb() → DuckDB instance
```

**Derived table SQL for `batting_stats`:**
```sql
CREATE TABLE batting_stats AS
SELECT
  d.batsman AS player,
  m.season,
  d.batting_team AS team,
  COUNT(*) AS balls_faced,
  SUM(d.batsman_runs) AS runs,
  SUM(CASE WHEN d.batsman_runs = 4 THEN 1 ELSE 0 END) AS fours,
  SUM(CASE WHEN d.batsman_runs = 6 THEN 1 ELSE 0 END) AS sixes,
  COUNT(DISTINCT d.match_id) AS matches_played,
  COUNT(CASE WHEN d.player_dismissed = d.batsman THEN 1 END) AS dismissals,
  ROUND(SUM(d.batsman_runs) * 100.0 / NULLIF(COUNT(*), 0), 2) AS strike_rate,
  ROUND(SUM(d.batsman_runs) * 1.0 / NULLIF(COUNT(CASE WHEN d.player_dismissed = d.batsman THEN 1 END), 0), 2) AS batting_avg
FROM deliveries d
JOIN matches m ON d.match_id = m.id
WHERE d.is_super_over = 0
GROUP BY d.batsman, m.season, d.batting_team
```

**Derived table SQL for `bowling_stats`:**
```sql
CREATE TABLE bowling_stats AS
SELECT
  d.bowler AS player,
  m.season,
  d.bowling_team AS team,
  COUNT(DISTINCT d.match_id) AS matches_played,
  FLOOR(COUNT(CASE WHEN d.wide_runs = 0 AND d.noball_runs = 0 THEN 1 END) / 6.0) AS overs,
  SUM(d.total_runs - d.wide_runs - d.noball_runs) AS runs_conceded,
  COUNT(CASE WHEN d.player_dismissed IS NOT NULL AND d.dismissal_kind NOT IN ('run out','retired hurt','obstructing the field') THEN 1 END) AS wickets,
  ROUND((SUM(d.total_runs - d.wide_runs - d.noball_runs) * 6.0) / NULLIF(COUNT(CASE WHEN d.wide_runs = 0 AND d.noball_runs = 0 THEN 1 END), 0), 2) AS economy
FROM deliveries d
JOIN matches m ON d.match_id = m.id
WHERE d.is_super_over = 0
GROUP BY d.bowler, m.season, d.bowling_team
```

**`player_credits` table**: hardcoded seed data (top 50 IPL players with credit values, overseas flag, role). Stored as a JSON file `data/player_credits.json`, loaded at startup.

### Step 2.3 — Tool: `getPlayerStats.ts`

```typescript
// Input: { player_name: string, season?: number }
// Logic:
//   1. Fuzzy match player_name against player_index (ILIKE %name%)
//   2. Query batting_stats + bowling_stats for matched player
//   3. If season provided, filter; else aggregate across all seasons
// Output: { player, seasons[], total_runs, batting_avg, strike_rate, total_wickets, economy }
```

### Step 2.4 — Tool: `getTeamStats.ts`

```typescript
// Input: { team_name: string, season?: number }
// Logic:
//   Query matches table for team1=team OR team2=team
//   Count wins (where winner=team), losses, no-results
//   Calculate avg first-innings score from deliveries
// Output: { team, season?, matches, wins, losses, win_pct, avg_first_innings_score }
```

### Step 2.5 — Tool: `getTopPerformers.ts`

```typescript
// Input: { season: number, role: 'bat'|'bowl', metric: string, limit: number }
// Logic:
//   role='bat': ORDER BY batting_stats.{metric} DESC LIMIT limit WHERE season=season AND matches_played >= 5
//   role='bowl': ORDER BY bowling_stats.{metric} ASC/DESC LIMIT limit (economy ASC, wickets DESC)
// Output: ranked array of { rank, player, team, value }
```

### Step 2.6 — Tool: `compareTeams.ts`

```typescript
// Input: { team1: string, team2: string, season?: number }
// Logic:
//   Filter matches where (team1=t1 AND team2=t2) OR (team1=t2 AND team2=t1)
//   Count wins for each team, draw/NR
//   Get avg total_runs per inning for each team (from deliveries)
// Output: { team1_wins, team2_wins, no_results, team1_avg_score, team2_avg_score, matches_played }
```

### Step 2.7 — Tool: `getMatchResult.ts`

```typescript
// Input: { team1: string, team2: string, season: number, match_number?: number }
// Logic:
//   Query matches WHERE season=season AND ((team1=t1 AND team2=t2) OR vice versa)
//   If match_number, pick that specific row
// Output: { date, venue, winner, win_by_runs?, win_by_wickets?, player_of_match, result }
```

### Step 2.8 — Tool: `buildFantasyTeam.ts`

```typescript
// Input: { season: number, budget: number, max_overseas: number, min_bowlers: number, squad_size: number }
// Logic (greedy knapsack):
//   1. Load player_credits for the given season's active players
//   2. Score each player: weighted composite of batting_avg, strike_rate, wickets, economy
//   3. Sort by score DESC
//   4. Greedily pick players while: total_credits <= budget, overseas_count <= max_overseas,
//      min_bowlers satisfied, squad_size not exceeded
//   5. If constraints not satisfiable, return best-effort + explain gap
// Output: { players: [{name, role, team, overseas, credits, score}], total_credits, constraints_met }
```

### Step 2.9 — `index.ts` (MCP server entry)

```typescript
// 1. Call initDb() from db.ts (waits for CSV load / derived table build)
// 2. Create MCP Server instance with tool handlers registered
// 3. Create Express app
// 4. Mount SSEServerTransport on GET /sse and POST /messages
// 5. Listen on PORT (default 3001)
```

### Step 2.10 — `Dockerfile` (mcp-server)

```dockerfile
FROM node:20-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM node:20-alpine
WORKDIR /app
COPY --from=build /app/dist ./dist
COPY --from=build /app/node_modules ./node_modules
EXPOSE 3001
CMD ["node", "dist/index.ts"]
```

---

## Phase 3: Tests

### Step 3.1 — Test fixture

Create `mcp-server/src/tests/fixtures/`:
- `fixture_matches.csv` — 5 known matches (2 CSK wins, 2 MI wins, 1 NR)
- `fixture_deliveries.csv` — ~200 deliveries with known player stats
- Design so: "Player A" has exactly 150 runs in 3 matches (SR 150), "Bowler B" has 5 wickets economy 7.0

### Step 3.2 — `tests/tools.test.ts`

```typescript
// Tests (using Vitest):
//
// 1. getPlayerStats — fixture player A → assert runs=150, SR=150
// 2. buildFantasyTeam — fixture players with known credits
//    assert: total_credits <= budget
//    assert: overseas_count <= max_overseas  
//    assert: bowler_count >= min_bowlers
//    assert: squad.length === squad_size
// 3. compareTeams — fixture teams → assert CSK 2 wins, MI 2 wins
// 4. getTopPerformers — assert Player A is top batsman in fixture season
//
// Each test uses an in-memory DuckDB (":memory:") with fixture CSVs loaded
// No SARVAM_API_KEY, no network calls
```

---

## Phase 4: Chat Service

### Step 4.1 — Package setup (`chat-service/`)

```json
// dependencies
"@modelcontextprotocol/sdk": "^1.x",
"openai": "^4.x",
"express": "^4.x",
"cors": "^2.x"

// devDependencies  
"typescript", "tsx", "@types/express", "@types/cors", "@types/node"
```

### Step 4.2 — `mcpClient.ts`

```typescript
// Responsibilities:
// 1. Connect to MCP server via SSEClientTransport(MCP_SERVER_URL/sse)
// 2. On connect: call client.listTools() → cache tool definitions
// 3. Export: getToolDefinitions() → OpenAI-format tool array
//            callTool(name, args) → tool result string
// 4. Retry logic: if connection drops, reconnect with backoff
```

### Step 4.3 — `agent.ts`

```typescript
// Agentic loop:
// async function runAgent(messages: Message[]): Promise<string>
//   tools = getToolDefinitions()
//   loop (max 5 iterations):
//     response = await openai.chat.completions.create({
//       model: 'deepseek-v4.1-flash',  // or Sarvam model name
//       messages,
//       tools,
//       tool_choice: 'auto'
//     })
//     if finish_reason === 'tool_calls':
//       for each tool_call in response.choices[0].message.tool_calls:
//         result = await callTool(tool_call.function.name, JSON.parse(tool_call.function.arguments))
//         append tool message to messages
//       append assistant message to messages
//       continue loop
//     else:
//       return response.choices[0].message.content
//   return "Max tool call rounds reached"
```

### Step 4.4 — `index.ts` (chat service Express server)

```typescript
// 1. Connect MCP client on startup (await mcpClient.connect())
// 2. POST /chat { messages: [{role, content}] }
//    → validate input
//    → call runAgent(messages)
//    → return { message: { role: 'assistant', content: result } }
// 3. GET /health → 200 OK
// 4. CORS: allow http://localhost:3000
// 5. Listen on PORT (default 3002)
```

### Step 4.5 — `Dockerfile` (chat-service)

Same multi-stage pattern as mcp-server. Pass `SARVAM_API_KEY` as build arg → runtime env var.

---

## Phase 5: Frontend

### Step 5.1 — Vite + React scaffold

```bash
npm create vite@latest frontend -- --template react-ts
cd frontend && npm install
```

Remove boilerplate. Keep `App.tsx`, `index.css`.

### Step 5.2 — `App.tsx`

```typescript
// State: messages: Message[], input: string, loading: boolean
// On submit:
//   append user message to messages
//   POST /chat with full messages array (via proxy or direct to :3002)
//   append assistant response
// Render: <ChatWindow messages={messages} /> + <input> + <button>
```

### Step 5.3 — `ChatWindow.tsx`

```typescript
// Props: messages: Message[]
// Render: scrollable div, map messages to <MessageBubble>
// Auto-scroll to bottom on new message (useEffect + ref)
```

### Step 5.4 — `MessageBubble.tsx`

```typescript
// Props: role: 'user'|'assistant', content: string
// Render: aligned left (assistant) or right (user)
// Markdown-ish: preserve newlines, monospace for code blocks
// No heavy markdown library — just basic CSS pre-wrap
```

### Step 5.5 — Vite proxy config (`vite.config.ts`)

```typescript
// proxy: { '/chat': 'http://localhost:3002' }
// In production (Docker), nginx proxies /chat → chat-service:3002
```

### Step 5.6 — `Dockerfile` (frontend)

```dockerfile
FROM node:20-alpine AS build
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM nginx:alpine
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 80
```

`nginx.conf`: serve static files, proxy `/chat` → `http://chat-service:3002/chat`

---

## Phase 6: Integration + Polish

### Step 6.1 — Full docker-compose test

```bash
SARVAM_API_KEY=xxx docker compose up --build
# Verify:
# - http://localhost:3000 loads
# - POST http://localhost:3002/chat returns a response
# - MCP tools reachable from chat service logs
```

### Step 6.2 — Test three demo questions

Run each question, verify:
1. Kohli 2016 lookup → shows ~973 runs, correct SR
2. Fantasy team → valid squad, constraints met, credits ≤ 90
3. IPL 2025 prediction → graceful "can't answer" response

### Step 6.3 — Run test suite

```bash
cd mcp-server && npx vitest run
# All 4 tests pass, no network calls
```

### Step 6.4 — `docs/design-decisions.md`

Write the required one-page design note (per problem statement):
- **Why DuckDB**: columnar analytics on 180k delivery rows; trade-off: no concurrent writes (fine for read-only MCP)
- **Why SSE transport for MCP**: works across Docker Compose containers; trade-off: slightly more setup than stdio
- **Deliberately left out**: user authentication, streaming responses, write tools

### Step 6.5 — `README.md`

Include:
- Who the app is for
- Where to open it
- How to run tests
- Three example questions + expected results
- Prerequisites (Docker, SARVAM_API_KEY)

---

## Dependency Order Summary

```
Phase 0 (scaffold) → Phase 1 (data) → Phase 2 (mcp-server)
                                     → Phase 3 (tests)        ← depends on Phase 2
                                     → Phase 4 (chat-service) ← depends on Phase 2
                                     → Phase 5 (frontend)     ← depends on Phase 4
                                     → Phase 6 (integration)  ← depends on all
```

Phases 3, 4, 5 can be developed in parallel once Phase 2 is done.

---

## Checklist

- [ ] Phase 0: Root scaffold
- [ ] Phase 1: IPL CSVs in `data/`
- [ ] Phase 2.1: mcp-server package setup
- [ ] Phase 2.2: `db.ts` DuckDB init + CSV loader + derived tables
- [ ] Phase 2.3–2.8: 6 MCP tools implemented
- [ ] Phase 2.9: `index.ts` MCP server entry + SSE
- [ ] Phase 2.10: mcp-server Dockerfile
- [ ] Phase 3.1: Test fixtures
- [ ] Phase 3.2: `tools.test.ts` — all tests pass
- [ ] Phase 4.1: chat-service package setup
- [ ] Phase 4.2: `mcpClient.ts`
- [ ] Phase 4.3: `agent.ts` agentic loop
- [ ] Phase 4.4: `index.ts` Express server
- [ ] Phase 4.5: chat-service Dockerfile
- [ ] Phase 5.1–5.6: Frontend (Vite + React + nginx)
- [ ] Phase 6.1: Full docker-compose integration test
- [ ] Phase 6.2: Three demo questions verified
- [ ] Phase 6.3: Test suite passes
- [ ] Phase 6.4: `design-decisions.md`
- [ ] Phase 6.5: `README.md`
