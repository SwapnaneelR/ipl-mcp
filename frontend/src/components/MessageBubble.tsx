interface Props {
  role: 'user' | 'assistant'
  content: string
}

export default function MessageBubble({ role, content }: Props) {
  const isUser = role === 'user'

  return (
    <div className={isUser ? 'neo-row-user' : 'neo-row-assistant'}>
      {!isUser && <div className="neo-avatar">AI</div>}
      <div className={`neo-bubble ${isUser ? 'neo-bubble-user' : 'neo-bubble-assistant'}`}>
        <pre className="neo-bubble-text">{content}</pre>
      </div>
    </div>
  )
}
