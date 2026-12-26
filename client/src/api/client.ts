export const API_BASE_URL = (
  import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000'
).replace(/\/+$/, '')

export const AUTH_TOKEN_KEY = 'docdesk_admin_token'

export class ApiError extends Error {
  status: number
  detail: string

  constructor(status: number, detail: string) {
    super(detail)
    this.name = 'ApiError'
    this.status = status
    this.detail = detail
  }
}

type UnauthorizedHandler = () => void

let onUnauthorized: UnauthorizedHandler | null = null

export function setUnauthorizedHandler(handler: UnauthorizedHandler | null) {
  onUnauthorized = handler
}

export function getStoredToken(): string | null {
  try {
    return localStorage.getItem(AUTH_TOKEN_KEY)
  } catch {
    return null
  }
}

export function setStoredToken(token: string) {
  try {
    localStorage.setItem(AUTH_TOKEN_KEY, token)
  } catch {
    // Ignore storage quota errors
  }
}

export function clearStoredToken() {
  try {
    localStorage.removeItem(AUTH_TOKEN_KEY)
  } catch {
    // Ignore storage errors
  }
}

interface RequestOptions extends RequestInit {
  auth?: boolean
  /**
   * When true, a 401 response will NOT trigger the global logout handler.
   * Useful for endpoints like PATCH /api/admin/profile where 401 can mean
   * "Current password is incorrect" rather than an expired JWT.
   */
  suppressAuthRedirectOn401?: boolean
}

async function parseErrorDetail(response: Response): Promise<string> {
  try {
    const data = await response.json()
    if (typeof data?.detail === 'string') return data.detail
    if (Array.isArray(data?.detail)) {
      return data.detail
        .map((item: { msg?: string }) => item?.msg || 'Validation error')
        .join(', ')
    }
    if (typeof data?.message === 'string') return data.message
  } catch {
    // Fallback below
  }
  return response.statusText || `Request failed (${response.status})`
}

export async function apiRequest<T>(
  path: string,
  options: RequestOptions = {},
): Promise<T> {
  const { auth = false, suppressAuthRedirectOn401 = false, headers, body, ...rest } = options

  const requestHeaders = new Headers(headers)

  if (body && !(body instanceof FormData) && !requestHeaders.has('Content-Type')) {
    requestHeaders.set('Content-Type', 'application/json')
  }

  if (auth) {
    const token = getStoredToken()
    if (token) {
      requestHeaders.set('Authorization', `Bearer ${token}`)
    }
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...rest,
    headers: requestHeaders,
    body,
  })

  if (!response.ok) {
    const detail = await parseErrorDetail(response)

    if (response.status === 401 && auth && !suppressAuthRedirectOn401) {
      clearStoredToken()
      onUnauthorized?.()
    }

    throw new ApiError(response.status, detail)
  }

  return response.json() as Promise<T>
}

export async function apiDownload(
  path: string,
  fallbackFilename: string,
): Promise<string> {
  const token = getStoredToken()
  const headers = new Headers()
  if (token) {
    headers.set('Authorization', `Bearer ${token}`)
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: 'GET',
    headers,
  })

  if (!response.ok) {
    const detail = await parseErrorDetail(response)
    if (response.status === 401) {
      clearStoredToken()
      onUnauthorized?.()
    }
    throw new ApiError(response.status, detail)
  }

  const contentDisposition = response.headers.get('Content-Disposition')
  let filename = fallbackFilename
  if (contentDisposition) {
    const utf8Match = contentDisposition.match(/filename\*=UTF-8''([^;]+)/i)
    const plainMatch = contentDisposition.match(/filename="?([^";]+)"?/i)
    if (utf8Match?.[1]) {
      filename = decodeURIComponent(utf8Match[1])
    } else if (plainMatch?.[1]) {
      filename = plainMatch[1]
    }
  }

  const blob = await response.blob()
  const objectUrl = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = objectUrl
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)

  return filename
}
