import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { Database } from 'bun:sqlite'

const MAX_BODY_BYTES = 2 * 1024 * 1024
const MAX_TITLE = 200
const MAX_DESCRIPTION = 500
const MAX_LANGUAGE = 50
const MAX_CODE = 500_000
const MAX_DOCS = 100_000
const MAX_TAGS = 24
const MAX_TAG_LENGTH = 40

export interface Snippet {
  id: number
  title: string
  description: string
  language: string
  code: string
  docs: string
  tags: string[]
  isPinned: boolean
  createdAt: string
  updatedAt: string
}

interface SnippetRow {
  id: number
  title: string
  description: string
  language: string
  code: string
  docs: string
  tags: string
  is_pinned: number
  created_at: string
  updated_at: string
}

interface CreateSnippetInput {
  title: string
  description: string
  language: string
  code: string
  docs: string
  tags: string[]
  isPinned: boolean
}

interface ListOptions {
  query?: string
  tag?: string
  language?: string
  tags?: string[]
  languages?: string[]
}

class HttpError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  })
}

function text(data: string): Response {
  return new Response(data, {
    status: 200,
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'no-store',
    },
  })
}

function now(): string {
  return new Date().toISOString()
}

function asInt(value: unknown): number {
  const id = typeof value === 'number' ? value : Number(value)
  if (!Number.isSafeInteger(id) || id < 1) throw new HttpError(404, 'Snippet not found')
  return id
}

function asString(value: unknown, name: string, max: number, required = true): string {
  if (value === undefined || value === null) {
    if (required) throw new HttpError(400, `${name} is required`)
    return ''
  }
  if (typeof value !== 'string') throw new HttpError(400, `${name} must be a string`)
  if (required && !value.trim()) throw new HttpError(400, `${name} is required`)
  if (value.length > max) throw new HttpError(400, `${name} is too long (maximum ${max} characters)`)
  return value
}

function asBoolean(value: unknown, fallback = false): boolean {
  if (value === undefined || value === null) return fallback
  if (typeof value === 'boolean') return value
  if (value === 0 || value === 1) return Boolean(value)
  if (value === '0' || value === 'false') return false
  if (value === '1' || value === 'true') return true
  return Boolean(value)
}

function normalizeTags(input: unknown, language: string): string[] {
  const values = Array.isArray(input)
    ? input
    : typeof input === 'string'
      ? input.split(',')
      : []

  const tags = values
    .map((tag) => String(tag).trim().toLowerCase())
    .filter(Boolean)
    .filter((tag) => tag.length <= MAX_TAG_LENGTH)

  tags.push(language.trim().toLowerCase())

  return [...new Set(tags)].slice(0, MAX_TAGS)
}

function parseStoredTags(value: string): string[] {
  try {
    const parsed = JSON.parse(value)
    return Array.isArray(parsed) ? parsed.filter((tag): tag is string => typeof tag === 'string') : []
  } catch {
    return []
  }
}

function toSnippet(row: SnippetRow): Snippet {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    language: row.language,
    code: row.code,
    docs: row.docs,
    tags: parseStoredTags(row.tags),
    isPinned: Boolean(row.is_pinned),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  }
}

function readCreateInput(body: unknown): CreateSnippetInput {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'Expected a JSON object')
  }

  const value = body as Record<string, unknown>
  const title = asString(value.title, 'title', MAX_TITLE).trim()
  const language = asString(value.language, 'language', MAX_LANGUAGE).trim()
  const code = asString(value.code, 'code', MAX_CODE)
  const description = asString(value.description, 'description', MAX_DESCRIPTION, false)
  const docs = asString(value.docs, 'docs', MAX_DOCS, false)

  return {
    title,
    description,
    language,
    code,
    docs,
    tags: normalizeTags(value.tags, language),
    isPinned: asBoolean(value.isPinned),
  }
}

async function readJson(request: Request): Promise<unknown> {
  const length = Number(request.headers.get('content-length') ?? '0')
  if (Number.isFinite(length) && length > MAX_BODY_BYTES) {
    throw new HttpError(413, 'Request body is too large')
  }

  let raw: string
  try {
    raw = await request.text()
  } catch {
    throw new HttpError(400, 'Could not read the request body')
  }

  if (Buffer.byteLength(raw, 'utf8') > MAX_BODY_BYTES) {
    throw new HttpError(413, 'Request body is too large')
  }
  if (!raw.trim()) throw new HttpError(400, 'Request body is required')

  try {
    return JSON.parse(raw)
  } catch {
    throw new HttpError(400, 'Request body is not valid JSON')
  }
}

export interface AppOptions {
  dataDir?: string
}

export interface SnippetApp {
  fetch(request: Request): Promise<Response>
  close(): void
  readonly dataDir: string
  readonly dbPath: string
}

export function createApp(options: AppOptions = {}): SnippetApp {
  const dataDir = options.dataDir ?? process.env.ACDE_APP_DATA ?? join(process.cwd(), '.data')
  const dbPath = join(dataDir, 'snippet-box.sqlite3')
  let db: Database | null = null

  function getDb(): Database {
    if (db) return db

    mkdirSync(dataDir, { recursive: true })
    db = new Database(dbPath)
    db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS snippets (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        language TEXT NOT NULL,
        code TEXT NOT NULL,
        docs TEXT NOT NULL DEFAULT '',
        tags TEXT NOT NULL DEFAULT '[]',
        is_pinned INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_snippets_pinned_updated
        ON snippets (is_pinned DESC, updated_at DESC);
    `)
    return db
  }

  function findByID(id: number): Snippet | null {
    const row = getDb()
      .prepare('SELECT * FROM snippets WHERE id = ?')
      .get(id) as SnippetRow | null
    return row ? toSnippet(row) : null
  }

  function requireSnippet(id: number): Snippet {
    const snippet = findByID(id)
    if (!snippet) throw new HttpError(404, 'Snippet not found')
    return snippet
  }

  function listSnippets(options: ListOptions = {}): Snippet[] {
    const query = (options.query ?? '').trim().toLowerCase()
    const tag = (options.tag ?? '').trim().toLowerCase()
    const language = (options.language ?? '').trim().toLowerCase()
    const tags = [
      ...(options.tags ?? []),
      ...(tag ? [tag] : []),
    ]
      .map((value) => value.trim().toLowerCase())
      .filter(Boolean)
    const languages = [
      ...(options.languages ?? []),
      ...(language ? [language] : []),
    ]
      .map((value) => value.trim().toLowerCase())
      .filter(Boolean)

    const rows = getDb()
      .prepare(
        'SELECT * FROM snippets ORDER BY is_pinned DESC, updated_at DESC, id DESC',
      )
      .all() as SnippetRow[]

    return rows.map(toSnippet).filter((snippet) => {
      if (tags.length && !tags.some((wanted) => snippet.tags.includes(wanted))) return false
      if (
        languages.length &&
        !languages.includes(snippet.language.toLowerCase())
      ) {
        return false
      }
      if (!query) return true

      const haystack = [
        snippet.title,
        snippet.description,
        snippet.language,
        snippet.code,
        snippet.docs,
        snippet.tags.join(' '),
      ]
        .join('\n')
        .toLowerCase()

      return haystack.includes(query)
    })
  }

  function countTags(): Array<{ name: string; count: number }> {
    const counts = new Map<string, number>()

    for (const snippet of listSnippets()) {
      for (const tag of snippet.tags) {
        counts.set(tag, (counts.get(tag) ?? 0) + 1)
      }
    }

    return [...counts.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name))
  }

  function createSnippet(input: CreateSnippetInput): Snippet {
    const timestamp = now()
    const result = getDb()
      .prepare(
        `INSERT INTO snippets
          (title, description, language, code, docs, tags, is_pinned, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .run(
        input.title,
        input.description,
        input.language,
        input.code,
        input.docs,
        JSON.stringify(input.tags),
        input.isPinned ? 1 : 0,
        timestamp,
        timestamp,
      )

    return requireSnippet(Number(result.lastInsertRowid))
  }

  function updateSnippet(id: number, input: CreateSnippetInput): Snippet {
    requireSnippet(id)
    const result = getDb()
      .prepare(
        `UPDATE snippets
         SET title = ?, description = ?, language = ?, code = ?, docs = ?, tags = ?,
             is_pinned = ?, updated_at = ?
         WHERE id = ?`,
      )
      .run(
        input.title,
        input.description,
        input.language,
        input.code,
        input.docs,
        JSON.stringify(input.tags),
        input.isPinned ? 1 : 0,
        now(),
        id,
      )

    if (result.changes === 0) throw new HttpError(404, 'Snippet not found')
    return requireSnippet(id)
  }

  function setPinned(id: number, isPinned: boolean): Snippet {
    requireSnippet(id)
    const result = getDb()
      .prepare('UPDATE snippets SET is_pinned = ?, updated_at = ? WHERE id = ?')
      .run(isPinned ? 1 : 0, now(), id)

    if (result.changes === 0) throw new HttpError(404, 'Snippet not found')
    return requireSnippet(id)
  }

  function deleteSnippet(id: number): void {
    const result = getDb().prepare('DELETE FROM snippets WHERE id = ?').run(id)
    if (result.changes === 0) throw new HttpError(404, 'Snippet not found')
  }

  async function handle(request: Request): Promise<Response> {
    try {
      const url = new URL(request.url)
      const pathname = url.pathname.replace(/\/+$/, '') || '/'
      const method = request.method.toUpperCase()

      if (pathname === '/api/health') {
        if (method !== 'GET') throw new HttpError(405, 'Method not allowed')
        getDb()
        return json({ ok: true })
      }

      if (pathname === '/api/snippets' || pathname === '/api/snippets/') {
        if (method === 'GET') {
          const snippets = listSnippets({
            query: url.searchParams.get('q') ?? url.searchParams.get('query') ?? '',
            tag: url.searchParams.get('tag') ?? '',
            language: url.searchParams.get('lang') ?? url.searchParams.get('language') ?? '',
          })
          return json({ data: snippets })
        }

        if (method === 'POST') {
          const input = readCreateInput(await readJson(request))
          return json({ data: createSnippet(input) }, 201)
        }

        throw new HttpError(405, 'Method not allowed')
      }

      if (pathname === '/api/snippets/search') {
        if (method !== 'POST' && method !== 'GET') throw new HttpError(405, 'Method not allowed')

        let query = url.searchParams.get('q') ?? ''
        let tags: string[] = []
        let languages: string[] = []

        if (method === 'POST') {
          const body = (await readJson(request)) as Record<string, unknown>
          if (body && typeof body === 'object') {
            query = String(body.query ?? body.q ?? '')
            tags = Array.isArray(body.tags)
              ? body.tags.map((value) => String(value))
              : body.tag
                ? [String(body.tag)]
                : []
            languages = Array.isArray(body.languages)
              ? body.languages.map((value) => String(value))
              : body.language
                ? [String(body.language)]
                : []
          }
        } else {
          const tag = url.searchParams.get('tag')
          const language = url.searchParams.get('lang')
          if (tag) tags = [tag]
          if (language) languages = [language]
        }

        return json({ data: listSnippets({ query, tags, languages }) })
      }

      if (pathname.startsWith('/api/snippets/')) {
        const parts = pathname.split('/').filter(Boolean).slice(2)

        if (parts[0] === 'statistics' && parts[1] === 'count' && parts.length === 2) {
          if (method !== 'GET') throw new HttpError(405, 'Method not allowed')
          return json({ data: countTags() })
        }

        if (parts[0] === 'raw' && parts.length === 2) {
          if (method !== 'GET') throw new HttpError(405, 'Method not allowed')
          return text(requireSnippet(asInt(parts[1])).code)
        }

        const id = asInt(parts[0])

        if (parts.length === 1) {
          if (method === 'GET') return json({ data: requireSnippet(id) })

          if (method === 'PUT') {
            const input = readCreateInput(await readJson(request))
            return json({ data: updateSnippet(id, input) })
          }

          if (method === 'DELETE') {
            deleteSnippet(id)
            return json({ data: {} })
          }

          throw new HttpError(405, 'Method not allowed')
        }

        if (parts.length === 2 && parts[1] === 'pin') {
          if (method !== 'PATCH' && method !== 'PUT') throw new HttpError(405, 'Method not allowed')
          const body = (await readJson(request)) as Record<string, unknown>
          if (!body || typeof body !== 'object' || Array.isArray(body)) {
            throw new HttpError(400, 'Expected a JSON object')
          }
          return json({ data: setPinned(id, asBoolean(body.isPinned)) })
        }
      }

      throw new HttpError(404, 'Not found')
    } catch (error) {
      if (error instanceof HttpError) {
        return json({ error: error.message }, error.status)
      }

      console.error('[snippetbox] unhandled request error:', error)
      return json({ error: 'Internal server error' }, 500)
    }
  }

  return {
    fetch: handle,
    close: () => {
      if (db) {
        db.close(true)
        db = null
      }
    },
    dataDir,
    dbPath,
  }
}

const defaultApp = createApp()

export default {
  fetch: (request: Request) => defaultApp.fetch(request),
}
