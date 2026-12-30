type Fields = Record<string, Value>
type Value =
  | { nullValue: null }
  | { stringValue: string }
  | { timestampValue: string }
  | { integerValue: string }
  | { doubleValue: number }
  | { booleanValue: boolean }
  | { arrayValue: { values?: Value[] } }
  | { mapValue: { fields?: Fields } }

export function encode(data: object): Fields {
  return Object.fromEntries(Object.entries(data).map(([k, v]) => [k, value(v)]))
}
function value(v: unknown): Value {
  if (v === null) return { nullValue: null }
  if (typeof v === 'string') return { stringValue: v }
  if (typeof v === 'boolean') return { booleanValue: v }
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v }
  if (Array.isArray(v)) return { arrayValue: { values: v.map(value) } }
  if (typeof v === 'object') return { mapValue: { fields: encode(v) } }
  throw Error()
}
export function decode(fields: Fields = {}) {
  return Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, unpack(v)]))
}
function unpack(v: Value): unknown {
  if ('arrayValue' in v) return (v.arrayValue.values ?? []).map(unpack)
  if ('mapValue' in v) return decode(v.mapValue.fields)
  if ('integerValue' in v) return Number(v.integerValue)
  if ('timestampValue' in v) return new Date(v.timestampValue).toISOString()
  return Object.values(v)[0]
}

type Filter =
  | { fieldFilter: { field: { fieldPath: string }; op: 'EQUAL'; value: Value } }
  | { compositeFilter: { op: 'AND' | 'OR'; filters: Filter[] } }

interface Raw {
  name: string
  fields: Fields
  updateTime: string
}
function read<T>(doc: Raw) {
  return { data: decode(doc.fields) as T, version: doc.updateTime }
}
export class Conflict extends Error {}
interface Write {
  path: `${'drive_links' | 'drive_grants' | 'access_jobs'}/${string}`
  data?: object
  version?: string | false
  patch?: boolean
}
export function firestore(
  project: string,
  host: string | undefined,
  request: typeof fetch,
  token: () => Promise<string>,
) {
  const root = `projects/${project}/databases/(default)/documents`
  const base = (host ? 'http://' + host : 'https://firestore.googleapis.com') + '/v1/' + root
  async function call(path: string, body?: object) {
    const response = await request(base + path, {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: 'Bearer ' + (host ? 'owner' : await token()), 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    if (response.status === 404 && !body) return null
    if (!response.ok) {
      const code = (await response.json().catch(() => null))?.error?.status
      if ([409, 412].includes(response.status) || ['FAILED_PRECONDITION', 'ABORTED', 'ALREADY_EXISTS'].includes(code))
        throw new Conflict()
      throw Error()
    }
    return response.json()
  }
  return {
    async get<T>(path: string) {
      const doc = await call('/' + path.split('/').map(encodeURIComponent).join('/'))
      return doc ? read<T>(doc) : null
    },
    async batchGet<T>(paths: string[], transaction?: string) {
      const result = new Map<string, T>()
      const pending = new Set(paths)
      if (pending.size) {
        const rows: { found?: Raw; missing?: string }[] = await call(':batchGet', {
          transaction,
          documents: [...pending].map((p) => root + '/' + p),
        })
        for (const { found, missing } of rows) {
          const path = (found?.name ?? missing)?.slice(root.length + 1)
          if (!path) continue
          pending.delete(path)
          if (found) result.set(path, read<T>(found).data)
        }
        if (pending.size) throw Error()
      }
      return result
    },
    async query<T>(collectionId: string, transaction?: string, options: { select?: string[]; where?: Filter } = {}) {
      const docs: Raw[] = []
      const limit = 200
      for (;;) {
        const last = docs.at(-1)
        const rows: { document?: Raw }[] = await call(':runQuery', {
          transaction,
          structuredQuery: {
            from: [{ collectionId }],
            where: options.where,
            select: options.select && { fields: options.select.map((fieldPath) => ({ fieldPath })) },
            limit,
            orderBy: [{ field: { fieldPath: '__name__' }, direction: 'ASCENDING' }],
            startAt: last && { values: [{ referenceValue: last.name }], before: false },
          },
        })
        const page = rows.flatMap((r) => (r.document ? [r.document] : []))
        docs.push(...page)
        if (page.length < limit) return docs.map((d) => read<T>(d))
      }
    },
    async begin(): Promise<string> {
      return (await call(':beginTransaction', { options: { readWrite: {} } })).transaction
    },
    rollback: (transaction: string) => call(':rollback', { transaction }),
    async commit(changes: Write[], transaction?: string): Promise<string> {
      const writes = changes.map(({ path, data, version, patch }) => {
        const name = root + '/' + path
        return {
          ...(data ? { update: { name, fields: encode(data) } } : { delete: name }),
          updateMask: patch && data ? { fieldPaths: Object.keys(data) } : undefined,
          currentDocument: version === false ? { exists: false } : version ? { updateTime: version } : undefined,
        }
      })
      return (await call(':commit', { writes, transaction })).writeResults[0].updateTime
    },
  }
}
