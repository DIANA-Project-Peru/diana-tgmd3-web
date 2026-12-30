import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react'
import type { DownloadAccessResponse, DriveLinkResponse, DriveStatusResponse } from '../domain/distribution/types.ts'
import { fingerprint } from '../media/fingerprint.ts'
import { useLocalFiles, type LocalFilesApi } from '../state/localFiles.ts'
import { useProfile } from '../state/session.ts'
import { useAsync } from '../state/useAsync.ts'
import { callApi } from './api.ts'
import { DriveContext, type DriveState } from './driveContext.ts'
import { DownloadQueue } from './downloads.ts'
import { driveConfig, forgetToken, getDriveToken, hasToken, onTokenChange } from './google.ts'

// La cola vive fuera de React: una sola por pestaña. El puente le da la carpeta
// y la sesión vigentes; al cambiar de usuario se vacía.
const bridge: { files: LocalFilesApi | null; email: string | null; profileEmail: string } = { files: null, email: null, profileEmail: '' }
const queue = new DownloadQueue({
  folder: () => bridge.files?.folder ?? null,
  access: (case_ids) => callApi<DownloadAccessResponse>('download-access', { case_ids }),
  token: () => getDriveToken({ interactive: false, hint: bridge.email ?? undefined, email: bridge.profileEmail }),
  apiBase: driveConfig().apiBase,
  hash: (file) => fingerprint(file, () => {}, new AbortController().signal),
  ready: async ({ video, csv, videoSha }) => {
    bridge.files?.remember(video, videoSha)
    await bridge.files?.load([video, csv], true)
  },
})

const readStatus = async (): Promise<{ configured: boolean; email: string | null; error: string | null }> => {
  try {
    const data = await callApi<DriveStatusResponse>('drive-status')
    return { configured: data.configured, email: data.link?.google_email ?? null, error: null }
  } catch (e) {
    return { configured: false, email: null, error: e instanceof Error ? e.message : String(e) }
  }
}

export function DownloadsProvider({ children }: { children: ReactNode }) {
  const profile = useProfile()
  const files = useLocalFiles()
  const remote = useAsync(readStatus)
  // Lo que cambia al vincular o desvincular, sin volver a preguntar al servidor.
  const [override, setOverride] = useState<{ email: string | null } | null>(null)
  const authorized = useSyncExternalStore(onTokenChange, hasToken)
  const items = useSyncExternalStore(queue.subscribe, queue.getSnapshot)
  const status = useMemo(() => (remote.data ? { configured: remote.data.configured, email: override ? override.email : remote.data.email } : null), [remote.data, override])

  useEffect(() => { bridge.files = files; bridge.email = status?.email ?? null; bridge.profileEmail = profile.email })
  // Un token de Google y una cola son de una persona: se descartan al cambiar de usuario.
  useEffect(() => () => { queue.reset(); forgetToken() }, [profile.uid])

  const reload = remote.reload
  const value = useMemo<DriveState>(() => ({
    status, statusError: remote.data?.error ?? null, authorized, queue, items,
    refreshStatus: async () => { setOverride(null); await reload() },
    authorize: async () => { await getDriveToken({ interactive: true, hint: status?.email ?? undefined, email: profile.email }) },
    link: async () => {
      const token = await getDriveToken({ interactive: true, forcePrompt: true, email: profile.email })
      const data = await callApi<DriveLinkResponse>('drive-link', { access_token: token })
      setOverride({ email: data.link?.google_email ?? null })
    },
    unlink: async () => {
      await callApi<DriveLinkResponse>('drive-link', { unlink: true })
      forgetToken()
      setOverride({ email: null })
    },
  }), [status, remote.data?.error, authorized, items, reload, profile.email])

  return <DriveContext value={value}>{children}</DriveContext>
}
