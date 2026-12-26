import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { AlertCircle, RotateCcw, Sparkles, Trash2 } from 'lucide-react'
import { BrandMark } from '../components/BrandMark'
import { ChatInput } from '../components/chat/ChatInput'
import { ChatLoadingIndicator } from '../components/chat/ChatLoadingIndicator'
import { MessageContent } from '../components/chat/MessageContent'
import { SourceCards } from '../components/chat/SourceCards'
import { useChatMutation } from '../hooks/useApi'
import type { ChatMessage, HistoryMessage } from '../types'
import { generateId } from '../utils/format'

const STARTER_PROMPTS = [
  'Summarize the key points from the uploaded documents',
  'What policies or guidelines are mentioned in these files?',
  'List any important dates, numbers, or deadlines',
]

export function ChatPage() {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [inputValue, setInputValue] = useState('')
  const [errorState, setErrorState] = useState<{
    message: string
    retryQuery: string
    retryHistory: HistoryMessage[]
  } | null>(null)
  const [openSourcesByMessage, setOpenSourcesByMessage] = useState<
    Record<string, boolean>
  >({})
  const [activeSourceByMessage, setActiveSourceByMessage] = useState<
    Record<string, number | null>
  >({})

  const scrollEndRef = useRef<HTMLDivElement | null>(null)
  const chatMutation = useChatMutation()

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' })
  }, [messages.length, chatMutation.isPending, errorState])

  const submitQuery = (
    queryText: string,
    historyToSend: HistoryMessage[],
    appendUserMessage: boolean,
  ) => {
    const trimmed = queryText.trim()
    if (!trimmed || chatMutation.isPending) return

    setErrorState(null)

    if (appendUserMessage) {
      const userMsg: ChatMessage = {
        id: generateId(),
        role: 'user',
        content: trimmed,
        createdAt: Date.now(),
      }
      setMessages((prev) => [...prev, userMsg])
      setInputValue('')
    }

    chatMutation.mutate(
      {
        query: trimmed,
        history: historyToSend,
      },
      {
        onSuccess: (data) => {
          const assistantMsg: ChatMessage = {
            id: generateId(),
            role: 'assistant',
            content: data.answer,
            sources: data.sources,
            topScore: data.top_score,
            createdAt: Date.now(),
          }
          setMessages((prev) => [...prev, assistantMsg])
        },
        onError: (err) => {
          setErrorState({
            message:
              err instanceof Error
                ? err.message
                : 'Unable to reach DocDesk right now. Please try again.',
            retryQuery: trimmed,
            retryHistory: historyToSend,
          })
        },
      },
    )
  }

  const handleSend = (overrideText?: string) => {
    const query = (overrideText ?? inputValue).trim()
    if (!query || chatMutation.isPending) return

    const recentHistory: HistoryMessage[] = messages
      .slice(-4)
      .map((msg) => ({ role: msg.role, content: msg.content }))

    submitQuery(query, recentHistory, true)
  }

  const handleRetry = () => {
    if (!errorState || chatMutation.isPending) return
    submitQuery(errorState.retryQuery, errorState.retryHistory, false)
  }

  const handleClearChat = () => {
    chatMutation.reset()
    setMessages([])
    setInputValue('')
    setErrorState(null)
    setOpenSourcesByMessage({})
    setActiveSourceByMessage({})
  }

  const handleCitationClick = (messageId: string, sourceId: number) => {
    setOpenSourcesByMessage((prev) => ({ ...prev, [messageId]: true }))
    setActiveSourceByMessage((prev) => ({
      ...prev,
      [messageId]: prev[messageId] === sourceId ? null : sourceId,
    }))
  }

  const toggleSources = (messageId: string) => {
    setOpenSourcesByMessage((prev) => ({ ...prev, [messageId]: !prev[messageId] }))
  }

  const hasMessages = messages.length > 0

  return (
    <div className="flex min-h-dvh flex-col bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
      {/* Subtle minimal header: brand mark + Clear chat only */}
      <header className="sticky top-0 z-20 border-b border-zinc-200/70 bg-zinc-50/85 backdrop-blur-md dark:border-zinc-800/70 dark:bg-zinc-950/85">
        <div className="mx-auto flex h-14 w-full max-w-3xl items-center justify-between px-4 sm:px-6">
          <BrandMark label="DocDesk" size="sm" />

          <AnimatePresence>
            {hasMessages && (
              <motion.button
                type="button"
                initial={{ opacity: 0, scale: 0.92 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.92 }}
                transition={{ duration: 0.16 }}
                onClick={handleClearChat}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200/90 bg-white px-3 py-1.5 text-xs font-medium text-zinc-600 transition-colors hover:border-zinc-300 hover:bg-zinc-100 hover:text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:border-zinc-700 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Clear chat</span>
              </motion.button>
            )}
          </AnimatePresence>
        </div>
      </header>

      {/* Main chat scroll area */}
      <main className="flex flex-1 flex-col">
        <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 sm:px-6">
          {!hasMessages ? (
            <motion.div
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
              className="flex flex-1 flex-col items-center justify-center py-16 text-center"
            >
              <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl border border-indigo-200/80 bg-indigo-50 text-indigo-600 shadow-sm dark:border-indigo-500/25 dark:bg-indigo-500/10 dark:text-indigo-400">
                <Sparkles className="h-5 w-5" />
              </div>
              <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 sm:text-3xl dark:text-zinc-100">
                Ask anything about your documents
              </h1>
              <p className="mt-2.5 max-w-md text-sm leading-relaxed text-zinc-500 dark:text-zinc-400">
                DocDesk searches the knowledge base and gives you clear, grounded answers with clickable source citations.
              </p>

              <div className="mt-8 flex w-full max-w-xl flex-wrap items-center justify-center gap-2.5">
                {STARTER_PROMPTS.map((prompt, index) => (
                  <motion.button
                    key={prompt}
                    type="button"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{
                      duration: 0.32,
                      delay: 0.1 + index * 0.06,
                      ease: [0.22, 1, 0.36, 1],
                    }}
                    whileHover={{ y: -1 }}
                    whileTap={{ scale: 0.98 }}
                    onClick={() => handleSend(prompt)}
                    className="rounded-xl border border-zinc-200/90 bg-white px-4 py-2.5 text-left text-xs font-medium text-zinc-700 shadow-xs transition-colors hover:border-indigo-300 hover:bg-indigo-50/50 hover:text-indigo-700 sm:text-[13px] dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:border-indigo-500/50 dark:hover:bg-indigo-500/10 dark:hover:text-indigo-300"
                  >
                    {prompt}
                  </motion.button>
                ))}
              </div>
            </motion.div>
          ) : (
            <div className="flex flex-col gap-6 py-8">
              <AnimatePresence initial={false}>
                {messages.map((message) => {
                  const isUser = message.role === 'user'

                  if (isUser) {
                    return (
                      <motion.div
                        key={message.id}
                        initial={{ opacity: 0, y: 12 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                        className="flex justify-end"
                      >
                        <div className="max-w-[85%] rounded-2xl rounded-br-md bg-indigo-600 px-4 py-3 text-[15px] leading-relaxed text-white shadow-sm shadow-indigo-600/15 sm:max-w-[75%] dark:bg-indigo-500">
                          <p className="whitespace-pre-wrap">{message.content}</p>
                        </div>
                      </motion.div>
                    )
                  }

                  const sources = message.sources ?? []
                  const isSourcesOpen = Boolean(openSourcesByMessage[message.id])
                  const activeSourceId = activeSourceByMessage[message.id] ?? null

                  return (
                    <motion.div
                      key={message.id}
                      initial={{ opacity: 0, y: 12 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                      className="flex justify-start"
                    >
                      <div className="w-full max-w-[96%] sm:max-w-[90%]">
                        <MessageContent
                          content={message.content}
                          sources={sources}
                          activeSourceId={activeSourceId}
                          onCitationClick={(id) => handleCitationClick(message.id, id)}
                        />
                        {sources && sources.length > 0 && (
                          <SourceCards
                            sources={sources}
                            isOpen={isSourcesOpen}
                            onToggleOpen={() => toggleSources(message.id)}
                            activeSourceId={activeSourceId}
                            onSelectSource={(id) =>
                              setActiveSourceByMessage((prev) => ({
                                ...prev,
                                [message.id]: id,
                              }))
                            }
                          />
                        )}
                      </div>
                    </motion.div>
                  )
                })}
              </AnimatePresence>

              <AnimatePresence>
                {chatMutation.isPending && (
                  <ChatLoadingIndicator key="loading-indicator" />
                )}
              </AnimatePresence>

              <AnimatePresence>
                {errorState && (
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
                  >
                    <div className="flex min-w-0 items-center gap-2.5">
                      <AlertCircle className="h-4 w-4 shrink-0" />
                      <span className="truncate">{errorState.message}</span>
                    </div>
                    <button
                      type="button"
                      onClick={handleRetry}
                      className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-medium text-rose-700 shadow-xs ring-1 ring-rose-200 transition-colors hover:bg-rose-100 dark:bg-zinc-900 dark:text-rose-300 dark:ring-rose-500/30 dark:hover:bg-zinc-800"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Retry
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>

              <div ref={scrollEndRef} className="h-2" />
            </div>
          )}
        </div>
      </main>

      <ChatInput
        value={inputValue}
        onChange={setInputValue}
        onSend={() => handleSend()}
        isLoading={chatMutation.isPending}
      />
    </div>
  )
}
