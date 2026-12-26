import { useEffect, useState, type FormEvent } from 'react'
import { motion } from 'framer-motion'
import { Calendar, Eye, EyeOff, Loader2, Save, User } from 'lucide-react'
import { useAdminProfileQuery, useUpdateProfileMutation } from '../../hooks/useApi'
import { useAuth } from '../../hooks/useAuth'
import { useToast } from '../ToastProvider'
import { formatDate } from '../../utils/format'

export function ProfileView() {
  const profileQuery = useAdminProfileQuery(true)
  const updateProfileMutation = useUpdateProfileMutation()
  const { updateToken } = useAuth()
  const { toast } = useToast()

  const [username, setUsername] = useState('')
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showCurrentPassword, setShowCurrentPassword] = useState(false)
  const [showNewPassword, setShowNewPassword] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  useEffect(() => {
    if (profileQuery.data?.username) {
      setUsername(profileQuery.data.username)
    }
  }, [profileQuery.data?.username])

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setFormError(null)

    const trimmedUsername = username.trim()
    const currentUsername = profileQuery.data?.username ?? ''
    const isUsernameChanged =
      trimmedUsername.length > 0 && trimmedUsername !== currentUsername
    const isPasswordChanged = newPassword.length > 0

    if (!currentPassword) {
      setFormError('Current password is required to save changes.')
      return
    }

    if (!isUsernameChanged && !isPasswordChanged) {
      setFormError('Change your username or enter a new password to update.')
      return
    }

    if (isUsernameChanged && (trimmedUsername.length < 3 || trimmedUsername.length > 50)) {
      setFormError('Username must be between 3 and 50 characters.')
      return
    }

    if (isPasswordChanged) {
      if (newPassword.length < 6) {
        setFormError('New password must be at least 6 characters long.')
        return
      }
      if (newPassword !== confirmPassword) {
        setFormError('New password and confirmation do not match.')
        return
      }
    }

    updateProfileMutation.mutate(
      {
        username: isUsernameChanged ? trimmedUsername : null,
        current_password: currentPassword,
        new_password: isPasswordChanged ? newPassword : null,
      },
      {
        onSuccess: (data) => {
          if (data.access_token) {
            updateToken(data.access_token)
          }
          setCurrentPassword('')
          setNewPassword('')
          setConfirmPassword('')
          toast({
            type: 'success',
            title: 'Profile updated',
            description: data.message || 'Your account settings have been saved.',
          })
        },
        onError: (err) => {
          const msg =
            err instanceof Error ? err.message : 'Failed to update profile.'
          setFormError(msg)
          toast({
            type: 'error',
            title: 'Update failed',
            description: msg,
          })
        },
      },
    )
  }

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
      className="max-w-2xl space-y-6"
    >
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-zinc-900 sm:text-2xl dark:text-zinc-100">
          Profile
        </h1>
        <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
          Manage your administrator username and password.
        </p>
      </div>

      {/* Account summary card */}
      <div className="rounded-2xl border border-zinc-200/80 bg-white p-5 shadow-xs dark:border-zinc-800 dark:bg-zinc-900">
        {profileQuery.isLoading ? (
          <div className="flex items-center gap-2.5 text-sm text-zinc-500 dark:text-zinc-400">
            <Loader2 className="h-4 w-4 animate-spin text-indigo-500" />
            Loading account details...
          </div>
        ) : profileQuery.isError ? (
          <p className="text-sm text-rose-600 dark:text-rose-400">
            Unable to load profile details.
          </p>
        ) : (
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3.5">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600 dark:bg-indigo-500/15 dark:text-indigo-400">
                <User className="h-5 w-5" />
              </div>
              <div>
                <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  {profileQuery.data?.username}
                </p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  Administrator account
                </p>
              </div>
            </div>
            {profileQuery.data?.created_at && (
              <div className="inline-flex items-center gap-1.5 text-xs text-zinc-500 dark:text-zinc-400">
                <Calendar className="h-3.5 w-3.5" />
                <span>Created {formatDate(profileQuery.data.created_at)}</span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Update credentials form */}
      <form
        onSubmit={handleSubmit}
        className="space-y-5 rounded-2xl border border-zinc-200/80 bg-white p-5 shadow-xs sm:p-6 dark:border-zinc-800 dark:bg-zinc-900"
      >
        <div>
          <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            Update credentials
          </h2>
          <p className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400">
            Enter your current password to verify any change.
          </p>
        </div>

        <div className="space-y-4">
          <div>
            <label
              htmlFor="profile-username"
              className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
            >
              Username
            </label>
            <input
              id="profile-username"
              type="text"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Enter new username"
              className="w-full rounded-xl border border-zinc-200 bg-zinc-50/70 px-3.5 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 transition-all focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/15 focus:outline-none dark:border-zinc-700 dark:bg-zinc-800/60 dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:border-indigo-400 dark:focus:bg-zinc-900"
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="profile-new-password"
                className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
              >
                New password <span className="text-zinc-400">(optional)</span>
              </label>
              <div className="relative">
                <input
                  id="profile-new-password"
                  type={showNewPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Min. 6 characters"
                  className="w-full rounded-xl border border-zinc-200 bg-zinc-50/70 py-2.5 pr-10 pl-3.5 text-sm text-zinc-900 placeholder:text-zinc-400 transition-all focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/15 focus:outline-none dark:border-zinc-700 dark:bg-zinc-800/60 dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:border-indigo-400 dark:focus:bg-zinc-900"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword((prev) => !prev)}
                  aria-label={showNewPassword ? 'Hide new password' : 'Show new password'}
                  className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600 dark:hover:bg-zinc-700 dark:hover:text-zinc-200"
                >
                  {showNewPassword ? (
                    <EyeOff className="h-4 w-4" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
              </div>
            </div>

            <div>
              <label
                htmlFor="profile-confirm-password"
                className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
              >
                Confirm new password
              </label>
              <input
                id="profile-confirm-password"
                type={showNewPassword ? 'text' : 'password'}
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Re-enter new password"
                className="w-full rounded-xl border border-zinc-200 bg-zinc-50/70 px-3.5 py-2.5 text-sm text-zinc-900 placeholder:text-zinc-400 transition-all focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/15 focus:outline-none dark:border-zinc-700 dark:bg-zinc-800/60 dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:border-indigo-400 dark:focus:bg-zinc-900"
              />
            </div>
          </div>

          <div className="border-t border-zinc-200/70 pt-4 dark:border-zinc-800">
            <label
              htmlFor="profile-current-password"
              className="mb-1.5 block text-xs font-medium text-zinc-700 dark:text-zinc-300"
            >
              Current password <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <input
                id="profile-current-password"
                type={showCurrentPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                placeholder="Enter current password to confirm"
                className="w-full rounded-xl border border-zinc-200 bg-zinc-50/70 py-2.5 pr-10 pl-3.5 text-sm text-zinc-900 placeholder:text-zinc-400 transition-all focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/15 focus:outline-none dark:border-zinc-700 dark:bg-zinc-800/60 dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:focus:border-indigo-400 dark:focus:bg-zinc-900"
              />
              <button
                type="button"
                onClick={() => setShowCurrentPassword((prev) => !prev)}
                aria-label={
                  showCurrentPassword ? 'Hide current password' : 'Show current password'
                }
                className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-lg p-1 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-600 dark:hover:bg-zinc-700 dark:hover:text-zinc-200"
              >
                {showCurrentPassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>
        </div>

        {formError && (
          <motion.p
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300"
          >
            {formError}
          </motion.p>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={updateProfileMutation.isPending}
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm shadow-indigo-600/20 transition-colors hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60 dark:bg-indigo-500 dark:hover:bg-indigo-400"
          >
            {updateProfileMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            <span>Save changes</span>
          </button>
        </div>
      </form>
    </motion.div>
  )
}
