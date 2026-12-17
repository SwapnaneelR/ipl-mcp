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

const SYSTEM_PROMPT = `You are an IPL cricket analytics assistant. Use the available tools to look up data, then answer the user's question directly in plain text. Once you have the data you need, stop calling tools and write your answer. Do not call the same tool twice with the same arguments.`;

export async function runAgent(messages: Message[]): Promise<string> {
  const tools = getToolDefinitions() as unknown as ChatCompletionTool[];
  const history: Message[] = [
    { role: 'system', content: SYSTEM_PROMPT },
    ...messages,
  ];

  for (let round = 0; round < MAX_ROUNDS; round++) {
    const isLastRound = round === MAX_ROUNDS - 1;
    const response = await openai.chat.completions.create({
      model: MODEL,
      messages: history,
      tools,
      tool_choice: isLastRound ? 'none' : 'auto',
    });

    const choice = response.choices[0];
    const assistantMsg = choice.message;
    history.push(assistantMsg as Message);

    if (choice.finish_reason === 'tool_calls' && assistantMsg.tool_calls?.length) {
      for (const tc of assistantMsg.tool_calls) {
        const args = JSON.parse(tc.function.arguments) as Record<string, unknown>;
        console.log(`[tool] round=${round + 1} tool=${tc.function.name} args=${JSON.stringify(args)}`);
        const result = await callTool(tc.function.name, args);
        console.log(`[tool] round=${round + 1} tool=${tc.function.name} result_len=${result.length}`);
        history.push({
          role: 'tool',
          tool_call_id: tc.id,
          content: result,
        });
      }
    } else {
      console.log(`[agent] round=${round + 1} finish=${choice.finish_reason} content_len=${assistantMsg.content?.length ?? 'null'} content_preview=${JSON.stringify(assistantMsg.content?.slice(0, 100))}`);
      return assistantMsg.content ?? '';
    }
  }

  return 'Max tool call rounds reached. Please try a more specific question.';
}
