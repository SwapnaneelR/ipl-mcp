# MCP Tools Reference

All tools are read-only. Exposed over SSE at `http://mcp-server:3001/sse`.

---

## `get_player_stats`

Returns batting and bowling statistics for a named player.

**Inputs**
| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `player_name` | string | Yes | Player name — fuzzy matched with `ILIKE %name%` |
| `season` | number | No | Filter to a specific IPL year (e.g. `2016`) |

**Output**
```json
{
  "player": "V Kohli",
  "batting": {
    "total_runs": 973,
    "batting_avg": 81.08,
    "strike_rate": 152.03,
    "seasonal": [{ "season": 2016, "runs": 973, "matches_played": 16, ... }]
  },
  "bowling": {
    "total_wickets": 0,
    "economy": null,
    "seasonal": []
  }
}
```

---

## `get_team_stats`

Returns win/loss record and average first-innings score for a team.

**Inputs**
| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `team_name` | string | Yes | Team name — fuzzy matched (e.g. `"CSK"`, `"Chennai"`, `"Mumbai"`) |
| `season` | number | No | Filter to a specific IPL year |

**Output**
```json
{
  "team": "CSK",
  "season": "all",
  "matches": 234,
  "wins": 141,
  "losses": 88,
  "no_results": 5,
  "win_pct": 61.6,
  "avg_first_innings_score": 172.4
}
```

---

## `get_top_performers`

Returns a ranked leaderboard of batters or bowlers for a season.

**Inputs**
| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `season` | number | Yes | IPL season year |
| `role` | `"bat"` \| `"bowl"` | Yes | Batter or bowler leaderboard |
| `metric` | string | Yes | For `bat`: `runs`, `strike_rate`, `batting_avg`, `fours`, `sixes`. For `bowl`: `wickets`, `economy` |
| `limit` | number | No | Number of results (default 10, max 50) |

Only players with ≥ 5 matches in the season are included.

**Output**
```json
{
  "season": 2016,
  "role": "bat",
  "metric": "runs",
  "results": [
    { "rank": 1, "player": "V Kohli", "team": "RCB", "runs": 973, "batting_avg": 81.08, "strike_rate": 152.03 },
    { "rank": 2, "player": "DA Warner", "team": "SRH", "runs": 848, ... }
  ]
}
```

---

## `compare_teams`

Returns head-to-head record and average batting scores between two teams.

**Inputs**
| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `team1` | string | Yes | First team name (fuzzy matched) |
| `team2` | string | Yes | Second team name (fuzzy matched) |
| `season` | number | No | Filter to a specific IPL year; omit for all-time |

**Output**
```json
{
  "team1": "CSK",
  "team2": "MI",
  "season": "all",
  "matches_played": 36,
  "team1_wins": 20,
  "team2_wins": 15,
  "no_results": 1,
  "team1_avg_score": 168.2,
  "team2_avg_score": 162.7
}
```

---

## `get_match_result`

Returns the result of a specific match between two teams in a season.

**Inputs**
| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `team1` | string | Yes | First team name (fuzzy matched) |
| `team2` | string | Yes | Second team name (fuzzy matched) |
| `season` | number | Yes | IPL season year |
| `match_number` | number | No | If teams met multiple times, which encounter (1-indexed, default 1) |

**Output**
```json
{
  "matches_found": 2,
  "result": {
    "date": "2023-05-14",
    "venue": "MA Chidambaram Stadium",
    "winner": "Chennai Super Kings",
    "win_by_runs": null,
    "win_by_wickets": 7,
    "player_of_match": "Ruturaj Gaikwad",
    "result": "normal",
    "method": null
  },
  "all_matches": [
    { "date": "2023-04-03", "winner": "Mumbai Indians", "result": "normal" },
    { "date": "2023-05-14", "winner": "Chennai Super Kings", "result": "normal" }
  ]
}
```

---

## `build_fantasy_team`

Builds an optimal fantasy cricket squad for a season using a greedy knapsack over pre-seeded player credit values.

**Inputs**
| Param | Type | Required | Description |
|-------|------|----------|-------------|
| `season` | number | Yes | IPL season year |
| `budget` | number | Yes | Total credit budget (e.g. `90`) |
| `max_overseas` | number | Yes | Max overseas players allowed (e.g. `4`) |
| `min_bowlers` | number | Yes | Min bowlers + all-rounders required (e.g. `2`) |
| `squad_size` | number | Yes | Total players to pick (e.g. `11`) |

Player scores are a weighted composite of batting average, strike rate, wickets, and economy. Only players in `data/player_credits.json` are eligible.

**Output**
```json
{
  "players": [
    { "name": "V Kohli", "role": "bat", "overseas": false, "credits": 10.5, "score": 48.2 },
    { "name": "Rashid Khan", "role": "bowl", "overseas": true, "credits": 10.0, "score": 42.1 }
  ],
  "total_credits": 89.5,
  "constraints_met": true,
  "constraint_details": {
    "budget": true,
    "overseas": true,
    "bowlers": true,
    "squad_size": true
  }
}
```

---

## Notes

- All team and player name matching uses `ILIKE %name%` — partial, case-insensitive.
- Data covers IPL seasons **2008–2024** (~950 matches, ~180k deliveries).
- Super-over deliveries are excluded from all stats.
- `build_fantasy_team` requires players to exist in `data/player_credits.json`; players not in that seed file are excluded.
