import { AnimatePresence, motion } from "framer-motion";
import { ChevronDown, FileText } from "lucide-react";
import { useMemo } from "react";
import type { SourceCitation } from "../../types";

interface SourceCardsProps {
  sources: SourceCitation[];
  isOpen: boolean;
  onToggleOpen: () => void;
  activeSourceId: number | null;
  onSelectSource: (id: number | null) => void;
}

interface GroupedSource {
  key: string;
  fileName: string;
  items: SourceCitation[];
}

export function SourceCards({
  sources,
  isOpen,
  onToggleOpen,
  activeSourceId,
  onSelectSource,
}: SourceCardsProps) {
  const groupedSources = useMemo<GroupedSource[]>(() => {
    const map = new Map<string, SourceCitation[]>();
    for (const src of sources) {
      const key = src.doc_id || src.source;
      const existing = map.get(key);
      if (existing) {
        existing.push(src);
      } else {
        map.set(key, [src]);
      }
    }
    return Array.from(map.entries()).map(([key, items]) => ({
      key,
      fileName: items[0].source,
      items,
    }));
  }, [sources]);

  if (!sources.length) return null;

  return (
    <div className="mt-3">
      <button
        type="button"
        onClick={onToggleOpen}
        aria-expanded={isOpen}
        className="inline-flex items-center gap-2 rounded-full border border-zinc-200/90 bg-white px-3 py-1 text-xs font-medium text-zinc-600 transition-colors hover:border-zinc-300 hover:bg-zinc-50 hover:text-zinc-900 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400 dark:hover:border-zinc-700 dark:hover:bg-zinc-800/80 dark:hover:text-zinc-200">
        <FileText className="h-3.5 w-3.5 text-indigo-500 dark:text-indigo-400" />
        <span>
          {groupedSources.length}{" "}
          {groupedSources.length === 1 ? "source" : "sources"}
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 transition-transform duration-200 ${
            isOpen ? "rotate-180" : ""
          }`}
        />
      </button>

      <AnimatePresence initial={false}>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden">
            <div className="mt-2.5 flex flex-col gap-2">
              {groupedSources.map((group) => {
                const hasActiveItem = group.items.some(
                  (item) => item.id === activeSourceId,
                );
                return (
                  <div
                    key={group.key}
                    className={`rounded-xl border px-3.5 py-2.5 transition-colors ${
                      hasActiveItem
                        ? "border-indigo-400/70 bg-indigo-50/40 dark:border-indigo-500/40 dark:bg-indigo-500/5"
                        : "border-zinc-200/80 bg-zinc-50/80 dark:border-zinc-800 dark:bg-zinc-900/60"
                    }`}>
                    <div className="flex items-center gap-2">
                      <FileText className="h-3.5 w-3.5 shrink-0 text-zinc-400 dark:text-zinc-500" />
                      <span className="truncate text-xs font-medium text-zinc-900 dark:text-zinc-100">
                        {group.fileName}
                      </span>
                    </div>

                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {group.items.map((src) => {
                        const isActive = activeSourceId === src.id;
                        return (
                          <button
                            key={src.id}
                            type="button"
                            onClick={() =>
                              onSelectSource(isActive ? null : src.id)
                            }
                            className={`inline-flex items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-medium transition-all ${
                              isActive
                                ? "border-indigo-600 bg-indigo-600 text-white shadow-xs dark:border-indigo-500 dark:bg-indigo-500"
                                : "border-zinc-200 bg-white text-zinc-700 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700 dark:border-zinc-700/80 dark:bg-zinc-800/80 dark:text-zinc-300 dark:hover:border-indigo-500/50 dark:hover:bg-indigo-500/15 dark:hover:text-indigo-300"
                            }`}>
                            <span
                              className={`inline-flex h-4 min-w-4 items-center justify-center rounded px-1 text-[10px] font-semibold ${
                                isActive
                                  ? "bg-white/20 text-white"
                                  : "bg-zinc-100 text-zinc-700 dark:bg-zinc-700 dark:text-zinc-200"
                              }`}>
                              {src.id}
                            </span>
                            <span>
                              {src.page_label
                                ? `page ${src.page_label}`
                                : "Document"}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
