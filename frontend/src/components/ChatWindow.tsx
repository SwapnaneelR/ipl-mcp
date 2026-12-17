import { useEffect, useRef } from 'react'
import type { Message } from '../App'
import MessageBubble from './MessageBubble'

interface Props {
  messages: Message[]
  loading: boolean
}

export default function ChatWindow({ messages, loading }: Props) {
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, loading])

  return (
    <div className="neo-chat-window">
      {messages.length === 0 && (
        <div className="neo-empty">
          <p className="neo-empty-title">Ask me anything about IPL</p>
          <div className="neo-empty-hints">
            <div className="neo-hint">
              <span className="neo-hint-label">Lookup</span>
              "How many runs did Kohli score in IPL 2016?"
            </div>
            <div className="neo-hint">
              <span className="neo-hint-label">Fantasy</span>
              "Build me a fantasy team for 2023 — budget 90 credits, max 4 overseas"
            </div>
            <div className="neo-hint">
              <span className="neo-hint-label">Leaderboard</span>
              "Who are the top 5 run-scorers of all time in the IPL?"
            </div>
          </div>
        </div>
      )}

      {messages.map((msg, i) => (
        <MessageBubble key={i} role={msg.role} content={msg.content} />
      ))}

      {loading && (
        <div className="neo-typing">
          <span className="neo-typing-label">Thinking</span>
          <span className="neo-dot" />
          <span className="neo-dot" />
          <span className="neo-dot" />
        </div>
      )}

      <div ref={bottomRef} />
    </div>
  )
}
