import { createContext, useContext } from 'react'
import type { DownloadQueue, Item } from './downloads.ts'

export interface DriveState {
  /** null mientras se consulta. */
  status: { configured: boolean; email: string | null } | null
  statusError: string | null
  authorized: boolean
  refreshStatus(): Promise<void>
  /** Vincula (o cambia) la cuenta de Google. Desde un clic. */
  link(): Promise<void>
  unlink(): Promise<void>
  /** Pide el token de Drive si hace falta. Desde un clic. */
  authorize(): Promise<void>
  queue: DownloadQueue
  items: Item[]
}

export const DriveContext = createContext<DriveState | null>(null)
export function useDrive(): DriveState {
  const value = useContext(DriveContext)
  if (!value) throw new Error('Falta DownloadsProvider')
  return value
}
