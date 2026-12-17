import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { SSEServerTransport } from '@modelcontextprotocol/sdk/server/sse.js';
import {
  ListToolsRequestSchema,
  CallToolRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import express from 'express';
import { initDb } from './db.js';
import { getPlayerStats } from './tools/getPlayerStats.js';
import { getTeamStats } from './tools/getTeamStats.js';
import { getTopPerformers } from './tools/getTopPerformers.js';
import { compareTeams } from './tools/compareTeams.js';
import { getMatchResult } from './tools/getMatchResult.js';
import { buildFantasyTeam } from './tools/buildFantasyTeam.js';

const PORT = parseInt(process.env.PORT ?? '3001', 10);

const TOOLS = [
  {
    name: 'get_player_stats',
    description:
      'Get batting and bowling statistics for an IPL player. Optionally filter by season year.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        player_name: { type: 'string', description: 'Player name (fuzzy matched)' },
        season: { type: 'number', description: 'IPL season year e.g. 2016 (optional)' },
      },
      required: ['player_name'],
    },
  },
  {
    name: 'get_team_stats',
    description:
      'Get win/loss record and average first-innings score for an IPL team. Optionally filter by season.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        team_name: {
          type: 'string',
          description: 'Team name, fuzzy matched (e.g. "CSK", "Mumbai", "Chennai")',
        },
        season: { type: 'number', description: 'IPL season year (optional)' },
      },
      required: ['team_name'],
    },
  },
  {
    name: 'get_top_performers',
    description:
      'Get ranked leaderboard of top batsmen or bowlers. Optionally filter by season; omit season for all-time rankings.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        season: { type: 'number', description: 'IPL season year (optional — omit for all-time rankings)' },
        role: {
          type: 'string',
          enum: ['bat', 'bowl'],
          description: '"bat" for batters, "bowl" for bowlers',
        },
        metric: {
          type: 'string',
          description:
            'Metric to rank by. For bat: runs, strike_rate, batting_avg, fours, sixes. For bowl: wickets, economy.',
        },
        limit: {
          type: 'number',
          description: 'Number of players to return (default 10, max 50)',
        },
      },
      required: ['role', 'metric'],
    },
  },
  {
    name: 'compare_teams',
    description: 'Compare head-to-head record and average scores between two IPL teams.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        team1: { type: 'string', description: 'First team name (fuzzy matched)' },
        team2: { type: 'string', description: 'Second team name (fuzzy matched)' },
        season: {
          type: 'number',
          description: 'IPL season year (optional — omit for all-time record)',
        },
      },
      required: ['team1', 'team2'],
    },
  },
  {
    name: 'get_match_result',
    description: 'Get the result of a specific IPL match between two teams in a season.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        team1: { type: 'string', description: 'First team name (fuzzy matched)' },
        team2: { type: 'string', description: 'Second team name (fuzzy matched)' },
        season: { type: 'number', description: 'IPL season year' },
        match_number: {
          type: 'number',
          description: 'If teams met multiple times, which match (1-indexed, default 1)',
        },
      },
      required: ['team1', 'team2', 'season'],
    },
  },
  {
    name: 'build_fantasy_team',
    description:
      'Build an optimal fantasy cricket team for an IPL season given budget and composition constraints.',
    inputSchema: {
      type: 'object' as const,
      properties: {
        season: { type: 'number', description: 'IPL season year' },
        budget: { type: 'number', description: 'Total credit budget (e.g. 90)' },
        max_overseas: {
          type: 'number',
          description: 'Maximum overseas players allowed (e.g. 4)',
        },
        min_bowlers: {
          type: 'number',
          description: 'Minimum bowlers (pure bowlers + all-rounders) required (e.g. 2)',
        },
        squad_size: { type: 'number', description: 'Total squad size (e.g. 11)' },
      },
      required: ['season', 'budget', 'max_overseas', 'min_bowlers', 'squad_size'],
    },
  },
];

function createMcpServer(): Server {
  const server = new Server(
    { name: 'ipl-mcp-server', version: '1.0.0' },
    { capabilities: { tools: {} } }
  );

  server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: TOOLS }));

  server.setRequestHandler(CallToolRequestSchema, async (request) => {
    const { name, arguments: args } = request.params;
    const a = args ?? {};

    try {
      let result: string;

      switch (name) {
        case 'get_player_stats':
          result = await getPlayerStats(a as { player_name: string; season?: number });
          break;
        case 'get_team_stats':
          result = await getTeamStats(a as { team_name: string; season?: number });
          break;
        case 'get_top_performers':
          result = await getTopPerformers(
            a as { season?: number; role: 'bat' | 'bowl'; metric: string; limit?: number }
          );
          break;
        case 'compare_teams':
          result = await compareTeams(
            a as { team1: string; team2: string; season?: number }
          );
          break;
        case 'get_match_result':
          result = await getMatchResult(
            a as { team1: string; team2: string; season: number; match_number?: number }
          );
          break;
        case 'build_fantasy_team':
          result = await buildFantasyTeam(
            a as {
              season: number;
              budget: number;
              max_overseas: number;
              min_bowlers: number;
              squad_size: number;
            }
          );
          break;
        default:
          return {
            content: [{ type: 'text' as const, text: `Unknown tool: ${name}` }],
            isError: true,
          };
      }

      return { content: [{ type: 'text' as const, text: result }] };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      return {
        content: [{ type: 'text' as const, text: `Error: ${message}` }],
        isError: true,
      };
    }
  });

  return server;
}

async function main() {
  await initDb();

  const app = express();
  app.use(express.json());

  const transports = new Map<string, SSEServerTransport>();

  app.get('/sse', async (req, res) => {
    const server = createMcpServer();
    const transport = new SSEServerTransport('/messages', res);
    transports.set(transport.sessionId, transport);
    res.on('close', () => {
      transports.delete(transport.sessionId);
    });
    await server.connect(transport);
  });

  app.post('/messages', async (req, res) => {
    const sessionId = req.query.sessionId as string;
    const transport = transports.get(sessionId);
    if (!transport) {
      res.status(400).json({ error: 'Session not found' });
      return;
    }
    await transport.handlePostMessage(req, res, req.body);
  });

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  app.listen(PORT, () => {
    console.log(`MCP server listening on port ${PORT}`);
  });
}

main().catch((err) => {
  console.error('Fatal:', err);
  process.exit(1);
});
