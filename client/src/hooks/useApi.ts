import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  deleteAdminDocument,
  getAdminDocuments,
  getAdminProfile,
  getHealth,
  loginAdmin,
  sendChatQuery,
  updateAdminProfile,
  uploadAdminDocument,
} from '../api/endpoints'
import { setStoredToken } from '../api/client'
import type { ChatRequest, LoginRequest, UpdateProfileRequest } from '../types'

export const queryKeys = {
  health: ['health'] as const,
  adminDocuments: ['admin', 'documents'] as const,
  adminProfile: ['admin', 'profile'] as const,
}

export function useHealthQuery() {
  return useQuery({
    queryKey: queryKeys.health,
    queryFn: getHealth,
    staleTime: 30_000,
  })
}

export function useChatMutation() {
  return useMutation({
    mutationFn: (payload: ChatRequest) => sendChatQuery(payload),
  })
}

export function useAdminLoginMutation() {
  return useMutation({
    mutationFn: (payload: LoginRequest) => loginAdmin(payload),
  })
}

export function useAdminDocumentsQuery(enabled = true) {
  return useQuery({
    queryKey: queryKeys.adminDocuments,
    queryFn: getAdminDocuments,
    enabled,
    staleTime: 15_000,
  })
}

export function useUploadDocumentMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (file: File) => uploadAdminDocument(file),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.adminDocuments })
      queryClient.invalidateQueries({ queryKey: queryKeys.health })
    },
  })
}

export function useDeleteDocumentMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (docId: string) => deleteAdminDocument(docId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: queryKeys.adminDocuments })
      queryClient.invalidateQueries({ queryKey: queryKeys.health })
    },
  })
}

export function useAdminProfileQuery(enabled = true) {
  return useQuery({
    queryKey: queryKeys.adminProfile,
    queryFn: getAdminProfile,
    enabled,
    staleTime: 30_000,
  })
}

export function useUpdateProfileMutation() {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (payload: UpdateProfileRequest) => updateAdminProfile(payload),
    onSuccess: (data) => {
      if (data.access_token) {
        setStoredToken(data.access_token)
      }
      queryClient.invalidateQueries({ queryKey: queryKeys.adminProfile })
    },
  })
}
