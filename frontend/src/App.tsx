import { useState, useCallback, useRef } from 'react'
import ChatWindow from './components/ChatWindow'

export interface Message {
  role: 'user' | 'assistant'
  content: string
}

export default function App() {
  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const inFlightRef = useRef(false)

  const sendMessage = useCallback(async () => {
    const text = input.trim()
    if (!text || inFlightRef.current) return
    inFlightRef.current = true

    const userMsg: Message = { role: 'user', content: text }
    const nextMessages = [...messages, userMsg]
    setMessages(nextMessages)
    setInput('')
    setLoading(true)

    try {
      const res = await fetch('/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: nextMessages }),
      })

      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`)
      }

      const data = await res.json() as { message: Message }
      setMessages(prev => [...prev, data.message])
    } catch (err) {
      const errorMsg: Message = {
        role: 'assistant',
        content: `Error: ${err instanceof Error ? err.message : 'Unknown error'}`,
      }
      setMessages(prev => [...prev, errorMsg])
    } finally {
      setLoading(false)
      inFlightRef.current = false
    }
  }, [input, messages])

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      void sendMessage()
    }
  }

  return (
    <div className="neo-app">
      <header className="neo-header">
        <div className="neo-logo">🏏</div>
        <span className="neo-title">IPL Chat Analytics</span>
        <span className="neo-badge">2008 – 2024</span>
      </header>

      <ChatWindow messages={messages} loading={loading} />

      <div className="neo-input-area">
        <textarea
          className="neo-textarea"
          value={input}
          onChange={e => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Ask about IPL stats, players, fantasy teams... (Enter to send)"
          rows={2}
          disabled={loading}
        />
        <button
          className="neo-send-btn"
          onClick={() => void sendMessage()}
          disabled={loading || !input.trim()}
          aria-label="Send message"
        >
          {loading ? '...' : 'Send'}
        </button>
      </div>
    </div>
  )
}
