export type ChatRole = 'user' | 'assistant'

export interface HistoryMessage {
  role: ChatRole
  content: string
}

export type RetrievalMode = 'dense' | 'hybrid' | 'hybrid+rerank'

export interface ChatRequest {
  query: string
  history: HistoryMessage[]
  top_k?: number
  score_threshold?: number
  source?: string | null
  mode?: RetrievalMode
}

export interface SourceCitation {
  id: number
  doc_id: string | null
  source: string
  page_label: string
  pdf_page: number | null
  score: number
  rerank_score: number | null
  preview: string
}

export interface ChatResponse {
  answer: string
  sources: SourceCitation[]
  top_score: number
}

export interface ChatMessage {
  id: string
  role: ChatRole
  content: string
  sources?: SourceCitation[]
  topScore?: number
  createdAt: number
}

export interface HealthResponse {
  status: string
  chunks: number
}

export interface LoginRequest {
  username: string
  password: string
}

export interface TokenResponse {
  access_token: string
  token_type: 'bearer'
}

export interface DocumentInfo {
  doc_id: string
  source_file: string
  file_type: string
  file_hash: string
  chunk_count: number
  file_url?: string | null
  uploaded_at: string
}

export interface UploadResponse {
  status: 'indexed' | 'skipped_unchanged'
  document: {
    doc_id?: string
    source_file?: string
    file_type?: string
    file_hash?: string
    chunk_count?: number
    [key: string]: unknown
  }
}

export interface DeleteResponse {
  status: 'deleted'
  doc_id: string
}

export interface AdminProfile {
  id: number
  username: string
  created_at: string
}

export interface UpdateProfileRequest {
  username?: string | null
  current_password: string
  new_password?: string | null
}

export interface UpdateProfileResponse {
  message: string
  username: string
  access_token: string | null
}

export type ToastType = 'success' | 'error' | 'info' | 'warning'

export interface ToastItem {
  id: string
  type: ToastType
  title: string
  description?: string
}
