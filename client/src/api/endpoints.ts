import { apiDownload, apiRequest } from './client'
import type {
  AdminProfile,
  ChatRequest,
  ChatResponse,
  DeleteResponse,
  DocumentInfo,
  HealthResponse,
  LoginRequest,
  TokenResponse,
  UpdateProfileRequest,
  UpdateProfileResponse,
  UploadResponse,
} from '../types'

export function getHealth() {
  return apiRequest<HealthResponse>('/api/health')
}

export function sendChatQuery(payload: ChatRequest) {
  return apiRequest<ChatResponse>('/api/chat', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function loginAdmin(payload: LoginRequest) {
  return apiRequest<TokenResponse>('/api/admin/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function getAdminDocuments() {
  return apiRequest<DocumentInfo[]>('/api/admin/documents', {
    auth: true,
  })
}

export function uploadAdminDocument(file: File) {
  const formData = new FormData()
  formData.append('file', file)
  return apiRequest<UploadResponse>('/api/admin/documents/upload', {
    method: 'POST',
    auth: true,
    body: formData,
  })
}

export function downloadAdminDocument(docId: string, filename: string) {
  return apiDownload(
    `/api/admin/documents/${encodeURIComponent(docId)}/download`,
    filename,
  )
}

export function deleteAdminDocument(docId: string) {
  return apiRequest<DeleteResponse>(
    `/api/admin/documents/${encodeURIComponent(docId)}`,
    {
      method: 'DELETE',
      auth: true,
    },
  )
}

export function getAdminProfile() {
  return apiRequest<AdminProfile>('/api/admin/profile', {
    auth: true,
  })
}

export function updateAdminProfile(payload: UpdateProfileRequest) {
  return apiRequest<UpdateProfileResponse>('/api/admin/profile', {
    method: 'PATCH',
    auth: true,
    suppressAuthRedirectOn401: true,
    body: JSON.stringify(payload),
  })
}
