import express from 'express';
import cors from 'cors';
import { connect } from './mcpClient.js';
import { runAgent, type Message } from './agent.js';

const PORT = parseInt(process.env.PORT ?? '3002', 10);

const app = express();
app.use(express.json());
app.use(cors({ origin: process.env.CORS_ORIGIN ?? 'http://localhost:3000' }));

app.get('/health', (_req, res) => {
  res.json({ status: 'ok' });
});

app.post('/chat', async (req, res) => {
  const { messages } = req.body as { messages?: Message[] };
  if (!Array.isArray(messages) || messages.length === 0) {
    res.status(400).json({ error: 'messages array required' });
    return;
  }
  try {
    const content = await runAgent(messages);
    res.json({ message: { role: 'assistant', content } });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error('Agent error:', message);
    res.status(500).json({ error: message });
  }
});

async function main() {
  await connect();
  app.listen(PORT, () => {
    console.log(`Chat service listening on port ${PORT}`);
  });
}

main().catch((err) => {
  console.error('Fatal:', err);
  process.exit(1);
});
