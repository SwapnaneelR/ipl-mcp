# IPL Chat Analytics

Chat with 17 seasons of IPL data (2008–2024). Ask questions in natural language; the app queries ball-by-ball stats via MCP tools and answers using DeepSeek V4.1 Flash through the Sarvam Token Factory.

**Who it's for**: IPL analysts and fantasy cricket players who want fast answers without writing SQL.

---

## Prerequisites

- Docker & Docker Compose
- A Sarvam API key (`SARVAM_API_KEY`)
- IPL CSVs in `data/`: `matches.csv` (~950 rows) and `deliveries.csv` (~180k rows)
  - Source: [Kaggle — IPL Complete Dataset 2008–2024](https://www.kaggle.com/datasets/patrickb1912/ipl-complete-dataset-20082020)

---

## Run

```bash
# 1. Copy env file and add your key
cp .env.example .env
# edit .env: SARVAM_API_KEY=<your key>

# 2. Start all services
docker compose up --build

# 3. Open the app
open http://localhost:3000
```

First startup loads CSVs and builds derived tables (~5 seconds). Subsequent starts are fast.

---

## Example Questions

Questions that work well require joining `deliveries` (180k rows) with `matches` and aggregating across players, teams, or seasons.

### Cross-table aggregation
> "How many runs did Virat Kohli score in IPL 2016, and what was his strike rate?"

> "Who took the most wickets in IPL 2023 and what was their economy rate?"

> "Which team scored the highest average first-innings total across all seasons?"

### Multi-season trends
> "Show Rohit Sharma's batting average season by season from 2013 to 2023."

> "How has CSK's win rate changed across seasons from 2008 to 2024?"

### Head-to-head
> "Compare CSK vs MI head-to-head — wins, average margin, and who bats better first?"

### Leaderboard
> "Who are the top 5 run-scorers of all time in the IPL?"

> "Which bowler has taken the most wickets across all seasons combined?"

### Constraint-based selection
> "Build me a fantasy team for IPL 2023 — budget 90 credits, max 4 overseas, pick 11 with at least 2 bowlers"

Expected: 11-player squad, total credits ≤ 90, ≤ 4 overseas, ≥ 2 bowlers, all constraints met

### Can't answer
> "Who will win IPL 2025?"

Expected: graceful refusal — dataset ends at 2024, no future predictions possible

---

## Run Tests

Tests use an in-memory DuckDB fixture (5 matches, ~200 deliveries with known values). No API key needed.

```bash
cd mcp-server && npx vitest run
```

4 tests covering: `getPlayerStats` aggregation, `buildFantasyTeam` constraint satisfaction, `compareTeams` head-to-head counts, `getTopPerformers` ranking.

---

## Architecture

```
Browser (React/Vite :3000)
  └─ POST /chat
       └─ chat-service (Express :3002)
            ├─ runAgent() — agentic loop, max 5 rounds
            └─ MCP SSE client → mcp-server (:3001)
                                    └─ DuckDB (data/ipl.db)
                                         ├─ matches (~950 rows)
                                         ├─ deliveries (~180k rows)
                                         ├─ batting_stats (derived)
                                         ├─ bowling_stats (derived)
                                         └─ player_credits (50 players)
```

See `docs/design-decisions.md` for rationale behind DuckDB, SSE transport, greedy knapsack, and what was deliberately omitted.

---

## MCP Tools

| Tool | Inputs | Returns |
|------|--------|---------|
| `get_player_stats` | `player_name`, `season?` | Runs, avg, SR, wickets, economy |
| `get_team_stats` | `team_name`, `season?` | Wins, losses, avg first-innings score |
| `get_top_performers` | `season`, `role`, `metric`, `limit` | Ranked leaderboard |
| `compare_teams` | `team1`, `team2`, `season?` | Head-to-head record + avg scores |
| `get_match_result` | `team1`, `team2`, `season` | Winner, margin, Player of the Match |
| `build_fantasy_team` | `season`, `budget`, `max_overseas`, `min_bowlers`, `squad_size` | Optimal squad |

---

## Environment Variables

| Variable | Service | Default |
|----------|---------|---------|
| `SARVAM_API_KEY` | chat-service | — (required) |
| `MCP_SERVER_URL` | chat-service | `http://mcp-server:3001` |
| `PORT` | each service | 3001 / 3002 / 3000 |
