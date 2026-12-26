import {
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  Database,
  Download,
  FileText,
  Layers,
  Loader2,
  Search,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { downloadAdminDocument } from "../../api/endpoints";
import { ConfirmModal } from "../ConfirmModal";
import { useToast } from "../ToastProvider";
import {
  useAdminDocumentsQuery,
  useDeleteDocumentMutation,
  useHealthQuery,
  useUploadDocumentMutation,
} from "../../hooks/useApi";
import type { DocumentInfo } from "../../types";
import { formatDateTime, getFileTypeBadgeClasses } from "../../utils/format";

const ACCEPTED_EXTENSIONS = [".pdf", ".txt", ".csv", ".docx", ".xlsx", ".json"];
const ACCEPTED_ATTR = ACCEPTED_EXTENSIONS.join(",");

function isSupportedFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  return ACCEPTED_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

export function DocumentsView() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [uploadProgress, setUploadProgress] = useState<{
    current: number;
    total: number;
    fileName: string;
  } | null>(null);
  const [isUploadingBatch, setIsUploadingBatch] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [docToDelete, setDocToDelete] = useState<DocumentInfo | null>(null);

  const { toast } = useToast();
  const healthQuery = useHealthQuery();
  const documentsQuery = useAdminDocumentsQuery(true);
  const uploadMutation = useUploadDocumentMutation();
  const deleteMutation = useDeleteDocumentMutation();

  const documents = documentsQuery.data ?? [];

  const filteredDocuments = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return documents;
    return documents.filter(
      (doc) =>
        doc.source_file.toLowerCase().includes(q) ||
        doc.file_type.toLowerCase().includes(q),
    );
  }, [documents, searchQuery]);

  const totalChunksFromDocs = useMemo(
    () => documents.reduce((sum, doc) => sum + (doc.chunk_count || 0), 0),
    [documents],
  );
  const totalChunks = healthQuery.data?.chunks ?? totalChunksFromDocs;

  const processUploads = async (fileList: File[]) => {
    if (!fileList.length) return;

    const validFiles: File[] = [];
    const invalidFiles: string[] = [];

    for (const file of fileList) {
      if (isSupportedFile(file)) {
        validFiles.push(file);
      } else {
        invalidFiles.push(file.name);
      }
    }

    if (invalidFiles.length > 0) {
      toast({
        type: "warning",
        title: `Skipped ${invalidFiles.length} unsupported ${invalidFiles.length === 1 ? "file" : "files"}`,
        description: `Allowed: ${ACCEPTED_EXTENSIONS.join(", ")}`,
      });
    }

    if (!validFiles.length) return;

    setIsUploadingBatch(true);
    let indexedCount = 0;
    let skippedCount = 0;
    let failedCount = 0;

    for (let i = 0; i < validFiles.length; i++) {
      const file = validFiles[i];
      setUploadProgress({
        current: i + 1,
        total: validFiles.length,
        fileName: file.name,
      });

      try {
        const res = await uploadMutation.mutateAsync(file);
        if (res.status === "skipped_unchanged") {
          skippedCount++;
        } else {
          indexedCount++;
        }
      } catch (err) {
        failedCount++;
        toast({
          type: "error",
          title: `Failed: ${file.name}`,
          description:
            err instanceof Error ? err.message : "Could not upload document.",
        });
      }
    }

    setIsUploadingBatch(false);
    setUploadProgress(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }

    const summaryParts: string[] = [];
    if (indexedCount > 0) summaryParts.push(`${indexedCount} indexed`);
    if (skippedCount > 0) summaryParts.push(`${skippedCount} unchanged`);
    if (failedCount > 0) summaryParts.push(`${failedCount} failed`);

    if (summaryParts.length > 0) {
      toast({
        type: failedCount > 0 && indexedCount === 0 ? "error" : "success",
        title:
          validFiles.length === 1 ? "Upload complete" : "Batch upload complete",
        description: summaryParts.join(" · "),
      });
    }
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    if (files.length > 0) {
      void processUploads(files);
    }
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (event.currentTarget.contains(event.relatedTarget as Node)) return;
    setIsDragging(false);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
    const files = Array.from(event.dataTransfer.files ?? []);
    if (files.length > 0) {
      void processUploads(files);
    }
  };

  const handleDownload = async (doc: DocumentInfo) => {
    setDownloadingId(doc.doc_id);
    try {
      if (doc.file_url) {
        // Open Cloudinary URL directly in a new tab (or trigger browser download)
        const anchor = document.createElement("a");
        anchor.href = doc.file_url;
        anchor.target = "_blank";
        anchor.rel = "noopener noreferrer";
        anchor.download = doc.source_file;
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();

        toast({
          type: "success",
          title: "Download started",
          description: `Opening "${doc.source_file}".`,
        });
        return;
      }

      // Fallback to backend download endpoint if file_url is missing
      const savedName = await downloadAdminDocument(
        doc.doc_id,
        doc.source_file,
      );
      toast({
        type: "success",
        title: "Download started",
        description: `Saving "${savedName}".`,
      });
    } catch (err) {
      toast({
        type: "error",
        title: "Download failed",
        description:
          err instanceof Error ? err.message : "Could not download document.",
      });
    } finally {
      setDownloadingId(null);
    }
  };

  const handleConfirmDelete = () => {
    if (!docToDelete) return;
    const target = docToDelete;
    deleteMutation.mutate(target.doc_id, {
      onSuccess: () => {
        toast({
          type: "success",
          title: "Document deleted",
          description: `"${target.source_file}" has been removed from the index.`,
        });
        setDocToDelete(null);
      },
      onError: (err) => {
        toast({
          type: "error",
          title: "Delete failed",
          description:
            err instanceof Error ? err.message : "Could not delete document.",
        });
      },
    });
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
      className="space-y-6">
      {/* Page heading */}
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-zinc-900 sm:text-2xl dark:text-zinc-100">
          Documents
        </h1>
        <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
          Upload, inspect, and manage the files indexed in your RAG knowledge
          base.
        </p>
      </div>

      {/* Quick stats row */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:max-w-xl">
        <div className="rounded-2xl border border-zinc-200/80 bg-white p-4 shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
              Total documents
            </span>
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600 dark:bg-indigo-500/10 dark:text-indigo-400">
              <FileText className="h-3.5 w-3.5" />
            </div>
          </div>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            {documentsQuery.isLoading ? "—" : documents.length}
          </p>
        </div>

        <div className="rounded-2xl border border-zinc-200/80 bg-white p-4 shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
              Indexed chunks
            </span>
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-400">
              <Layers className="h-3.5 w-3.5" />
            </div>
          </div>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-100">
            {healthQuery.isLoading && documentsQuery.isLoading
              ? "—"
              : totalChunks.toLocaleString()}
          </p>
        </div>
      </div>

      {/* Drag-and-drop upload zone */}
      <motion.div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        animate={{
          scale: isDragging ? 1.008 : 1,
        }}
        transition={{ duration: 0.18 }}
        className={`relative rounded-2xl border-2 border-dashed p-6 text-center transition-colors sm:p-8 ${
          isDragging
            ? "border-indigo-500 bg-indigo-50/70 dark:border-indigo-400 dark:bg-indigo-500/10"
            : "border-zinc-200 bg-white hover:border-zinc-300 dark:border-zinc-800 dark:bg-zinc-900/70 dark:hover:border-zinc-700"
        }`}>
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept={ACCEPTED_ATTR}
          onChange={handleFileChange}
          disabled={isUploadingBatch}
          className="sr-only"
          aria-label="Upload documents"
        />

        <AnimatePresence mode="wait" initial={false}>
          {isUploadingBatch ? (
            <motion.div
              key="uploading"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className="flex flex-col items-center py-2">
              <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
                <Loader2 className="h-5 w-5 animate-spin" />
              </div>
              <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                Uploading {uploadProgress?.current ?? 1} of{" "}
                {uploadProgress?.total ?? 1}:{" "}
                {uploadProgress?.fileName ?? "document"}
              </p>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                Chunking text and updating vector embeddings.
              </p>
              <div className="mt-4 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
                <motion.div
                  className="h-full w-1/2 rounded-full bg-indigo-600 dark:bg-indigo-400"
                  initial={{ width: 0 }}
                  animate={{
                    width: `${uploadProgress ? Math.round((uploadProgress.current / uploadProgress.total) * 100) : 10}%`,
                  }}
                  transition={{
                    duration: 0.3,
                  }}
                />
              </div>
            </motion.div>
          ) : (
            <motion.div
              key="idle"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className="flex flex-col items-center">
              <div
                className={`mb-3 flex h-11 w-11 items-center justify-center rounded-2xl transition-colors ${
                  isDragging
                    ? "bg-indigo-600 text-white dark:bg-indigo-500"
                    : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
                }`}>
                <UploadCloud className="h-5 w-5" />
              </div>
              <p className="text-sm font-medium text-zinc-900 dark:text-zinc-100">
                {isDragging
                  ? "Drop file to index"
                  : "Drag and drop documents here"}
              </p>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
                Supports PDF, TXT, CSV, DOCX, XLSX, and JSON
              </p>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="mt-4 inline-flex items-center gap-2 rounded-xl bg-zinc-900 px-4 py-2 text-xs font-medium text-white shadow-xs transition-colors hover:bg-zinc-800 dark:bg-zinc-100 dark:text-zinc-900 dark:hover:bg-white">
                <UploadCloud className="h-3.5 w-3.5" />
                Choose files
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>

      {/* Document list card */}
      <div className="rounded-2xl border border-zinc-200/80 bg-white shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
        <div className="flex flex-col gap-3 border-b border-zinc-200/80 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-zinc-800">
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            Uploaded documents
          </h2>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Filter by name or type..."
              className="w-full rounded-xl border border-zinc-200 bg-zinc-50/70 py-1.5 pr-3 pl-8.5 text-xs text-zinc-900 placeholder:text-zinc-400 transition-all focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/15 focus:outline-none dark:border-zinc-700 dark:bg-zinc-800/60 dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:border-indigo-400 dark:focus:bg-zinc-900"
            />
          </div>
        </div>

        {documentsQuery.isLoading ? (
          <div className="flex flex-col items-center justify-center py-14 text-sm text-zinc-500 dark:text-zinc-400">
            <Loader2 className="mb-2 h-5 w-5 animate-spin text-indigo-500" />
            Loading documents...
          </div>
        ) : documentsQuery.isError ? (
          <div className="py-12 text-center text-sm text-rose-600 dark:text-rose-400">
            Failed to load documents. Please try refreshing the page.
          </div>
        ) : filteredDocuments.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-4 py-14 text-center">
            <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-zinc-100 text-zinc-400 dark:bg-zinc-800 dark:text-zinc-500">
              <Database className="h-5 w-5" />
            </div>
            <p className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
              {searchQuery
                ? "No matching documents"
                : "No documents uploaded yet"}
            </p>
            <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">
              {searchQuery
                ? "Try a different search term."
                : "Upload your first document above to start answering questions."}
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-zinc-200/70 dark:divide-zinc-800/80">
            <AnimatePresence initial={false}>
              {filteredDocuments.map((doc) => {
                const isDownloading = downloadingId === doc.doc_id;
                return (
                  <motion.li
                    key={doc.doc_id}
                    layout
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0, height: 0 }}
                    transition={{ duration: 0.18 }}
                    className="group flex flex-col gap-3 px-4 py-3.5 transition-colors hover:bg-zinc-50/80 sm:flex-row sm:items-center sm:justify-between dark:hover:bg-zinc-800/40">
                    <div className="flex min-w-0 items-start gap-3 sm:items-center">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-zinc-100 text-zinc-500 dark:bg-zinc-800 dark:text-zinc-400">
                        <FileText className="h-4 w-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="truncate text-sm font-medium text-zinc-900 dark:text-zinc-100">
                            {doc.source_file}
                          </span>
                          <span
                            className={`inline-flex shrink-0 items-center rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase ${getFileTypeBadgeClasses(doc.file_type)}`}>
                            {doc.file_type}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-zinc-500 dark:text-zinc-400">
                          <span>
                            {doc.chunk_count}{" "}
                            {doc.chunk_count === 1 ? "chunk" : "chunks"}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{formatDateTime(doc.uploaded_at)}</span>
                        </div>
                      </div>
                    </div>

                    {/* Action buttons: always visible on mobile (< md), hover-revealed on desktop (md+) */}
                    <div className="flex shrink-0 items-center justify-end gap-1.5 opacity-100 transition-opacity duration-150 md:opacity-0 md:group-hover:opacity-100 md:focus-within:opacity-100">
                      <button
                        type="button"
                        disabled={isDownloading}
                        onClick={() => void handleDownload(doc)}
                        aria-label={`Download ${doc.source_file}`}
                        title="Download"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-zinc-700 transition-colors hover:border-zinc-300 hover:bg-zinc-100 hover:text-zinc-900 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-200 dark:hover:bg-zinc-700">
                        {isDownloading ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Download className="h-3.5 w-3.5" />
                        )}
                        <span className="md:sr-only lg:not-sr-only">
                          Download
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setDocToDelete(doc)}
                        aria-label={`Delete ${doc.source_file}`}
                        title="Delete"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 bg-white px-2.5 py-1.5 text-xs font-medium text-rose-600 transition-colors hover:border-rose-200 hover:bg-rose-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-rose-400 dark:hover:border-rose-500/30 dark:hover:bg-rose-500/10">
                        <Trash2 className="h-3.5 w-3.5" />
                        <span className="md:sr-only lg:not-sr-only">
                          Delete
                        </span>
                      </button>
                    </div>
                  </motion.li>
                );
              })}
            </AnimatePresence>
          </ul>
        )}
      </div>

      <ConfirmModal
        isOpen={Boolean(docToDelete)}
        title="Delete document?"
        description={
          docToDelete
            ? `This will permanently remove "${docToDelete.source_file}" and its ${docToDelete.chunk_count} indexed chunks from DocDesk.`
            : ""
        }
        confirmLabel="Delete document"
        isLoading={deleteMutation.isPending}
        onConfirm={handleConfirmDelete}
        onClose={() => !deleteMutation.isPending && setDocToDelete(null)}
      />
    </motion.div>
  );
}
