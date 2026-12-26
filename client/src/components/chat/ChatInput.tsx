import { useEffect, useRef, type KeyboardEvent } from "react";
import { motion } from "framer-motion";
import { ArrowUp, AudioLines, Mic, MicOff } from "lucide-react";
import { useSpeechRecognition } from "../../hooks/useSpeechRecognition";
import { useToast } from "../ToastProvider";

interface ChatInputProps {
  value: string;
  onChange: (value: string) => void;
  onSend: () => void;
  isLoading: boolean;
}

export function ChatInput({
  value,
  onChange,
  onSend,
  isLoading,
}: ChatInputProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const baseTextRef = useRef<string>("");
  const { toast } = useToast();

  const { isSupported, isListening, toggle, stop } = useSpeechRecognition({
    onTranscript: (transcript, isFinal) => {
      const prefix = baseTextRef.current;
      const separator = prefix && !prefix.endsWith(" ") ? " " : "";
      const next = `${prefix}${separator}${transcript}`;
      onChange(next);
      if (isFinal) {
        baseTextRef.current = next;
      }
    },
    onError: (message) => {
      toast({
        type: "warning",
        title: "Voice input unavailable",
        description: message,
      });
    },
  });

  // Auto-grow textarea
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 168)}px`;
  }, [value]);

  const handleToggleVoice = () => {
    if (!isSupported) return;
    if (!isListening) {
      baseTextRef.current = value;
    }
    toggle();
  };

  const handleSubmit = () => {
    if (!value.trim() || isLoading) return;
    if (isListening) stop();
    baseTextRef.current = "";
    onSend();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      handleSubmit();
    }
  };

  const canSend = value.trim().length > 0 && !isLoading;

  return (
    <div className="sticky bottom-0 z-10 w-full bg-gradient-to-t from-zinc-50 via-zinc-50/95 to-transparent pt-4 pb-5 dark:from-zinc-950 dark:via-zinc-950/95">
      <div className="mx-auto w-full max-w-3xl px-4 sm:px-6">
        <div
          className={`flex items-end gap-2 rounded-2xl border bg-white p-2 shadow-lg shadow-zinc-900/[0.04] transition-all focus-within:ring-2 dark:bg-zinc-900 dark:shadow-black/30 ${
            isListening
              ? "border-blue-400/80 ring-2 ring-blue-500/15 dark:border-blue-500/60"
              : "border-zinc-200/90 focus-within:border-indigo-400 focus-within:ring-indigo-500/15 dark:border-zinc-800 dark:focus-within:border-indigo-500/70"
          }`}>
          <textarea
            ref={textareaRef}
            rows={1}
            value={value}
            onChange={(e) => {
              onChange(e.target.value);
              if (!isListening) {
                baseTextRef.current = e.target.value;
              }
            }}
            onKeyDown={handleKeyDown}
            placeholder={
              isListening
                ? "Listening... speak your question"
                : "Ask anything about your documents..."
            }
            disabled={isLoading}
            className="max-h-44 min-h-[40px] flex-1 resize-none bg-transparent px-2.5 py-2 text-[15px] leading-relaxed text-zinc-900 placeholder:text-zinc-400 focus:outline-none disabled:opacity-60 dark:text-zinc-100 dark:placeholder:text-zinc-500"
          />

          <div className="flex shrink-0 items-center gap-1.5 pb-0.5 pr-0.5">
            {/* Voice Button */}
              <motion.button
                type="button"
                whileHover={
                  isSupported && !isLoading ? { scale: 1.05 } : undefined
                }
                whileTap={
                  isSupported && !isLoading ? { scale: 0.94 } : undefined
                }
                disabled={!isSupported || isLoading}
                onClick={handleToggleVoice}
                title={
                  !isSupported
                    ? "Voice input is not supported in this browser"
                    : isListening
                      ? "Stop recording"
                      : "Voice input"
                }
                aria-label={
                  !isSupported
                    ? "Voice input unsupported"
                    : isListening
                      ? "Stop voice recording"
                      : "Start voice recording"
                }
                className={`flex h-9 w-9 items-center justify-center rounded-xl transition-colors ${
                  !isSupported
                    ? "cursor-not-allowed text-zinc-300 dark:text-zinc-600"
                    : isListening
                      ? "bg-blue-50 text-blue-600 hover:bg-blue-100 dark:bg-blue-500/15 dark:text-blue-400 dark:hover:bg-blue-500/25"
                      : "text-zinc-500 hover:bg-zinc-100 hover:text-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                }`}>
                {!isSupported ? (
                  <MicOff className="h-[18px] w-[18px]" />
                ) : isListening ? (
                  <AudioLines className="h-3.5 w-3.5 fill-current" />
                ) : (
                  <Mic className="h-[18px] w-[18px]" />
                )}
              </motion.button>

            {/* Send Button */}
            <motion.button
              type="button"
              whileHover={canSend ? { scale: 1.05 } : undefined}
              whileTap={canSend ? { scale: 0.92 } : undefined}
              disabled={!canSend}
              onClick={handleSubmit}
              aria-label="Send message"
              className={`flex h-9 w-9 items-center justify-center rounded-xl transition-all ${
                canSend
                  ? "bg-indigo-600 text-white shadow-sm shadow-indigo-600/25 hover:bg-indigo-700 dark:bg-indigo-500 dark:hover:bg-indigo-400"
                  : "cursor-not-allowed bg-zinc-100 text-zinc-400 dark:bg-zinc-800 dark:text-zinc-600"
              }`}>
              <ArrowUp className="h-[18px] w-[18px]" strokeWidth={2.2} />
            </motion.button>
          </div>
        </div>
        <p className="mt-2 text-center text-[11px] text-zinc-400 dark:text-zinc-500">
          Answers are grounded in indexed documents. Verify important details
          against sources.
        </p>
      </div>
    </div>
  );
}
