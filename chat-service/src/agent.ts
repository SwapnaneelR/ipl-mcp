import OpenAI from 'openai';
import type { ChatCompletionTool } from 'openai/resources/chat/completions.js';
import { getToolDefinitions, callTool } from './mcpClient.js';

const openai = new OpenAI({
  apiKey: process.env.SARVAM_API_KEY,
  baseURL: process.env.SARVAM_BASE_URL ?? 'https://api.sarvam.ai/v1',
});

const MODEL = process.env.MODEL ?? 'deepseek-v4.1-flash';
const MAX_ROUNDS = 5;

export type Message = OpenAI.Chat.ChatCompletionMessageParam;

export async function runAgent(messages: Message[]): Promise<string> {
  const tools = getToolDefinitions() as unknown as ChatCompletionTool[];
  const history: Message[] = [...messages];

  for (let round = 0; round < MAX_ROUNDS; round++) {
    const response = await openai.chat.completions.create({
      model: MODEL,
      messages: history,
      tools,
      tool_choice: 'auto',
    });

    const choice = response.choices[0];
    const assistantMsg = choice.message;
    history.push(assistantMsg as Message);

    if (choice.finish_reason === 'tool_calls' && assistantMsg.tool_calls?.length) {
      for (const tc of assistantMsg.tool_calls) {
        const args = JSON.parse(tc.function.arguments) as Record<string, unknown>;
        const result = await callTool(tc.function.name, args);
        history.push({
          role: 'tool',
          tool_call_id: tc.id,
          content: result,
        });
      }
    } else {
      return assistantMsg.content ?? '';
    }
  }

  return 'Max tool call rounds reached. Please try a more specific question.';
}
