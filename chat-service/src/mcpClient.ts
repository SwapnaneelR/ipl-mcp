import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { SSEClientTransport } from '@modelcontextprotocol/sdk/client/sse.js';

const MCP_SERVER_URL = process.env.MCP_SERVER_URL ?? 'http://localhost:3001';

interface OpenAITool {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

let mcpClient: Client | null = null;
let toolsCache: OpenAITool[] | null = null;

async function attemptConnect(): Promise<void> {
  const client = new Client({ name: 'chat-service', version: '1.0.0' });
  const transport = new SSEClientTransport(new URL(`${MCP_SERVER_URL}/sse`));
  await client.connect(transport);

  const { tools } = await client.listTools();
  toolsCache = tools.map((t) => ({
    type: 'function' as const,
    function: {
      name: t.name,
      description: t.description ?? '',
      parameters: (t.inputSchema ?? {}) as Record<string, unknown>,
    },
  }));

  mcpClient = client;
}

export async function connect(retries = 5, delayMs = 2000): Promise<void> {
  for (let attempt = 1; attempt <= retries; attempt++) {
    try {
      await attemptConnect();
      console.log('MCP client connected');
      return;
    } catch (err) {
      console.error(`MCP connect attempt ${attempt}/${retries} failed:`, err);
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, delayMs * attempt));
      }
    }
  }
  throw new Error(`Failed to connect to MCP server after ${retries} attempts`);
}

export function getToolDefinitions(): OpenAITool[] {
  if (!toolsCache) throw new Error('MCP client not connected');
  return toolsCache;
}

export async function callTool(
  name: string,
  args: Record<string, unknown>
): Promise<string> {
  if (!mcpClient) throw new Error('MCP client not connected');
  const result = await mcpClient.callTool({ name, arguments: args });
  const content = result.content as Array<{ type: string; text: string }>;
  return content.map((c) => c.text).join('\n');
}
