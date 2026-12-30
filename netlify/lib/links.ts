import { ROLES } from '../../src/domain/model.ts'
import type {
  DriveLink,
  DriveGrant,
  DriveLinkRequest,
  DriveUnlinkRequest,
  DriveStatusResponse,
  DriveLinkResponse,
} from '../../src/domain/distribution/types.ts'
import { endpoint, Failure } from './api.ts'
import type { Context, Deps } from './api.ts'

export async function linked({ db, user }: Context) {
  const link = (await db.get<DriveLink>('drive_links/' + user.uid))?.data
  return link?.state === 'linked' && link.uid === user.uid ? { google_email: link.google_email } : null
}
export const createDriveStatusHandler = (deps: Deps) =>
  endpoint<unknown, DriveStatusResponse>(
    deps,
    ROLES,
    async (ctx) => ({ ok: true, configured: true, link: await linked(ctx) }),
    true,
  )

async function verify({ env, fetch, now }: Context, body: DriveLinkRequest | DriveUnlinkRequest) {
  if (Object.keys(body).length !== 1) throw new Failure()
  if ('unlink' in body && body.unlink === true) return null
  if (!('access_token' in body) || typeof body.access_token !== 'string' || !body.access_token) throw new Failure()
  const url = new URL(env.GOOGLE_TOKENINFO_URL ?? 'https://oauth2.googleapis.com/tokeninfo')
  url.searchParams.set('access_token', body.access_token)
  const r = await fetch(url.href)
  if (r.status >= 500 || r.status === 429) throw new Failure(503, 'drive_unavailable')
  const info = r.ok && (await r.json())
  if (
    !info ||
    ![info.aud, info.azp].includes(env.GOOGLE_OAUTH_CLIENT_ID) ||
    ![true, 'true'].includes(info.email_verified) ||
    typeof info.sub !== 'string' ||
    !info.sub ||
    typeof info.email !== 'string' ||
    !/^[^@\s]+@[^@\s]+$/.test(info.email) ||
    (info.exp == null && info.expires_in == null) ||
    (info.exp != null && !(Number(info.exp) * 1000 > now())) ||
    (info.expires_in != null && !(Number(info.expires_in) > 0))
  )
    throw new Failure(401, 'unauthenticated', 'Vuelva a vincular su cuenta de Google.')
  return { google_email: String(info.email).toLowerCase(), google_sub: String(info.sub) }
}

export const createDriveLinkHandler = (deps: Deps) =>
  endpoint<DriveLinkRequest | DriveUnlinkRequest, DriveLinkResponse>(deps, ROLES, async (ctx, body) => {
    const {
      db,
      user: { uid },
      now,
    } = ctx
    const account = await verify(ctx, body)
    const transaction = await db.begin()
    try {
      const links = await db.query<DriveLink>('drive_links', transaction)
      if (
        account &&
        links.some(
          ({ data: l }) =>
            l.uid !== uid &&
            l.state === 'linked' &&
            (l.google_email.toLowerCase() === account.google_email || l.google_sub === account.google_sub),
        )
      ) {
        throw new Failure(409, 'conflict', 'Esta cuenta de Google ya está vinculada.')
      }
      const old = links.find((l) => l.data.uid === uid)
      const updated_at = new Date(now()).toISOString()
      const data: DriveLink = {
        uid,
        updated_at,
        linked_at: account ? updated_at : (old?.data.linked_at ?? updated_at),
        google_email: account?.google_email ?? old?.data.google_email ?? '',
        google_sub: account?.google_sub ?? old?.data.google_sub ?? '',
        state: account ? 'linked' : 'unlinked',
      }
      const grants =
        !account || (old && old.data.google_email.toLowerCase() !== account.google_email)
          ? await db.query<DriveGrant>('drive_grants', transaction)
          : []
      await db.commit(
        [
          { path: `drive_links/${uid}`, data, version: old?.version ?? false },
          ...grants
            .filter(
              ({ data: g }) =>
                g.uid === uid &&
                !['external', 'revoked'].includes(g.state) &&
                (!account || g.google_email.toLowerCase() === old?.data.google_email.toLowerCase()),
            )
            .map(({ data: g, version }) => ({
              path: `drive_grants/${g.grant_id}` as const,
              version,
              patch: true,
              data: { state: 'pending_revoke', updated_at },
            })),
        ],
        transaction,
      )
      return { ok: true, link: account ? { google_email: account.google_email } : null }
    } catch (err) {
      await db.rollback(transaction).catch(() => {})
      throw err
    }
  })
