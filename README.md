# IPL Chat Analytics

Chat with 17 seasons of IPL data (2008–2024). Ask questions in natural language; the app queries ball-by-ball stats via MCP tools and answers using DeepSeek V4.1 Flash through the Sarvam Token Factory. See [design decisions](docs/design-decisions.md) for architecture rationale.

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

### 1. Multi-season player stats
> "How many runs did Virat Kohli score from 2016 to 2019, season by season?"

**Expected answer:**

| Season | Runs |
|--------|------|
| 2016 | 973 |
| 2017 | 308 |
| 2018 | 530 |
| 2019 | 464 |
| **Total** | **2275** |

---

### 2. All-time leaderboard
> "Who are the top 5 run-scorers of all time in the IPL?"

**Expected answer:**

| Rank | Player | Total Runs |
|------|--------|-----------|
| 1 | V Kohli | 8,014 |
| 2 | S Dhawan | 6,769 |
| 3 | RG Sharma | 6,630 |
| 4 | DA Warner | 6,567 |
| 5 | SK Raina | 5,536 |

---

### 3. Head-to-head record
> "How many times have CSK and MI played each other, and who has more wins?"

**Expected answer:**

| Team | Wins |
|------|------|
| Mumbai Indians | 14 |
| Chennai Super Kings | 11 |
| **Total matches** | **25** |

---

### 4. Out-of-scope (graceful refusal)
> "Who will win IPL 2025?"

**Expected answer:** App explains the dataset covers 2008–2024 only and cannot predict future outcomes.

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

See [docs/design-decisions.md](docs/design-decisions.md) for rationale behind DuckDB, SSE transport, greedy knapsack, and what was deliberately omitted.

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
