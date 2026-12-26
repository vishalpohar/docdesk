import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'

const LOADING_MESSAGES = [
  'Understanding your question...',
  'Searching your documents...',
  'Verifying relevant passages...',
  'Drafting a grounded answer...',
] as const

export function ChatLoadingIndicator() {
  const [messageIndex, setMessageIndex] = useState(0)

  useEffect(() => {
    const timer = window.setInterval(() => {
      setMessageIndex((prev) => (prev + 1) % LOADING_MESSAGES.length)
    }, 2000)
    return () => window.clearInterval(timer)
  }, [])

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -6 }}
      transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
      className="flex items-center gap-3 py-1"
      role="status"
      aria-live="polite"
    >
      {/* Left-aligned compact orbital dot loader */}
      <div className="relative flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-indigo-200/70 bg-indigo-50/80 dark:border-indigo-500/25 dark:bg-indigo-500/10">
        <motion.span
          className="h-2 w-2 rounded-full bg-indigo-600 dark:bg-indigo-400"
          animate={{ scale: [0.85, 1.15, 0.85], opacity: [0.6, 1, 0.6] }}
          transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
        />
        <motion.span
          className="absolute inset-0 rounded-xl border border-indigo-400/50 dark:border-indigo-400/35"
          animate={{ scale: [0.92, 1.18], opacity: [0.55, 0] }}
          transition={{ duration: 1.6, repeat: Infinity, ease: 'easeOut' }}
        />
      </div>

      {/* Crossfading status text directly to the right */}
      <div className="relative h-6 min-w-0 flex-1 overflow-hidden">
        <AnimatePresence mode="wait" initial={false}>
          <motion.span
            key={LOADING_MESSAGES[messageIndex]}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
            className="block truncate text-sm font-medium text-zinc-500 dark:text-zinc-400"
          >
            {LOADING_MESSAGES[messageIndex]}
          </motion.span>
        </AnimatePresence>
      </div>
    </motion.div>
  )
}
