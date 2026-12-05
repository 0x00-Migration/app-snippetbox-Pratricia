import { afterEach, describe, expect, test } from 'bun:test'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApp, type SnippetApp } from '../server'

const temporaryDirectories: string[] = []
const openApps: SnippetApp[] = []

function makeApp(): { app: SnippetApp; dir: string } {
  const dir = mkdtempSync(join(tmpdir(), 'snippet-box-test-'))
  temporaryDirectories.push(dir)
  const app = createApp({ dataDir: dir })
  openApps.push(app)
  return { app, dir }
}

async function call(
  app: SnippetApp,
  method: string,
  path: string,
  body?: unknown,
  rawBody?: string,
): Promise<{ status: number; json?: any; text?: string }> {
  const init: RequestInit = { method }
  if (rawBody !== undefined) {
    init.body = rawBody
    init.headers = { 'content-type': 'application/json' }
  } else if (body !== undefined) {
    init.body = JSON.stringify(body)
    init.headers = { 'content-type': 'application/json' }
  }

  const response = await app.fetch(new Request(`http://acde.local${path}`, init))
  const responseText = await response.text()
  const contentType = response.headers.get('content-type') ?? ''

  if (contentType.includes('application/json')) {
    return { status: response.status, json: JSON.parse(responseText), text: responseText }
  }
  return { status: response.status, text: responseText }
}

const reactSnippet = {
  title: 'React data hook',
  description: 'Fetch data with loading state',
  language: 'JavaScript',
  code: 'const useData = () => fetch("/api")\n',
  docs: 'A small hook.',
  tags: ['react', 'ui'],
  isPinned: false,
}

afterEach(() => {
  for (const app of openApps.splice(0)) app.close()
  for (const dir of temporaryDirectories.splice(0)) {
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 })
  }
})

describe('Snippet Box backend', () => {
  test('health check and unknown routes', async () => {
    const { app } = makeApp()

    const health = await call(app, 'GET', '/api/health')
    expect(health.status).toBe(200)
    expect(health.json).toEqual({ ok: true })

    const missing = await call(app, 'GET', '/api/does-not-exist')
    expect(missing.status).toBe(404)
    expect(missing.json.error).toBeTruthy()
  })

  test('creates, reads, updates, pins, searches, filters and deletes snippets', async () => {
    const { app } = makeApp()

    const created = await call(app, 'POST', '/api/snippets', reactSnippet)
    expect(created.status).toBe(201)
    expect(created.json.data.title).toBe(reactSnippet.title)
    expect(created.json.data.tags).toContain('javascript')
    expect(created.json.data.tags).toContain('react')
    expect(created.json.data.isPinned).toBe(false)
    const id = created.json.data.id as number

    const second = await call(app, 'POST', '/api/snippets', {
      title: 'Cleanup files',
      description: 'Remove old temporary files',
      language: 'Python',
      code: 'for path in paths:\n    path.unlink()\n',
      tags: ['files', 'automation'],
    })
    expect(second.status).toBe(201)
    const secondId = second.json.data.id as number

    const list = await call(app, 'GET', '/api/snippets')
    expect(list.status).toBe(200)
    expect(list.json.data).toHaveLength(2)

    const one = await call(app, 'GET', `/api/snippets/${id}`)
    expect(one.status).toBe(200)
    expect(one.json.data.code).toContain('useData')

    const raw = await call(app, 'GET', `/api/snippets/raw/${id}`)
    expect(raw.status).toBe(200)
    expect(raw.text).toContain('fetch("/api")')

    const updated = await call(app, 'PUT', `/api/snippets/${id}`, {
      ...reactSnippet,
      title: 'React data hook v2',
      code: 'export const useData = () => null\n',
      tags: ['react', 'hooks'],
    })
    expect(updated.status).toBe(200)
    expect(updated.json.data.title).toBe('React data hook v2')
    expect(updated.json.data.tags).toEqual(['react', 'hooks', 'javascript'])

    const pinned = await call(app, 'PATCH', `/api/snippets/${id}/pin`, { isPinned: true })
    expect(pinned.status).toBe(200)
    expect(pinned.json.data.isPinned).toBe(true)

    const search = await call(app, 'GET', '/api/snippets?q=data%20hook')
    expect(search.status).toBe(200)
    expect(search.json.data.map((snippet: any) => snippet.id)).toEqual([id])

    const tagFilter = await call(app, 'GET', '/api/snippets?tag=files')
    expect(tagFilter.status).toBe(200)
    expect(tagFilter.json.data.map((snippet: any) => snippet.id)).toEqual([secondId])

    const languageFilter = await call(app, 'GET', '/api/snippets?lang=python')
    expect(languageFilter.status).toBe(200)
    expect(languageFilter.json.data.map((snippet: any) => snippet.id)).toEqual([secondId])

    const combined = await call(app, 'GET', '/api/snippets?q=cleanup&tag=files')
    expect(combined.status).toBe(200)
    expect(combined.json.data.map((snippet: any) => snippet.id)).toEqual([secondId])

    const postSearch = await call(app, 'POST', '/api/snippets/search', {
      query: 'cleanup',
      tags: ['files'],
      languages: [],
    })
    expect(postSearch.status).toBe(200)
    expect(postSearch.json.data.map((snippet: any) => snippet.id)).toEqual([secondId])

    const multiFilter = await call(app, 'POST', '/api/snippets/search', {
      query: '',
      tags: ['react', 'files'],
      languages: ['javascript', 'python'],
    })
    expect(multiFilter.status).toBe(200)
    expect(multiFilter.json.data).toHaveLength(2)

    const statistics = await call(app, 'GET', '/api/snippets/statistics/count')
    expect(statistics.status).toBe(200)
    expect(statistics.json.data).toContainEqual({ name: 'files', count: 1 })
    expect(statistics.json.data).toContainEqual({ name: 'javascript', count: 1 })

    const deleted = await call(app, 'DELETE', `/api/snippets/${secondId}`)
    expect(deleted.status).toBe(200)

    const gone = await call(app, 'GET', `/api/snippets/${secondId}`)
    expect(gone.status).toBe(404)
  })

  test('data survives closing and reopening the database', async () => {
    const { app, dir } = makeApp()

    const created = await call(app, 'POST', '/api/snippets', {
      ...reactSnippet,
      isPinned: true,
    })
    expect(created.status).toBe(201)
    const id = created.json.data.id as number

    app.close()
    openApps.splice(openApps.indexOf(app), 1)
    expect(existsSync(join(dir, 'snippet-box.sqlite3'))).toBe(true)

    const reopened = createApp({ dataDir: dir })
    openApps.push(reopened)

    const list = await call(reopened, 'GET', '/api/snippets')
    expect(list.status).toBe(200)
    expect(list.json.data).toHaveLength(1)
    expect(list.json.data[0].id).toBe(id)
    expect(list.json.data[0].isPinned).toBe(true)

    const updated = await call(reopened, 'PUT', `/api/snippets/${id}`, {
      ...reactSnippet,
      title: 'Persisted after reopen',
      isPinned: true,
    })
    expect(updated.status).toBe(200)

    reopened.close()
    openApps.splice(openApps.indexOf(reopened), 1)

    const reopenedAgain = createApp({ dataDir: dir })
    openApps.push(reopenedAgain)
    const again = await call(reopenedAgain, 'GET', `/api/snippets/${id}`)
    expect(again.status).toBe(200)
    expect(again.json.data.title).toBe('Persisted after reopen')
  })

  test('rejects invalid input without throwing', async () => {
    const { app } = makeApp()

    const missingTitle = await call(app, 'POST', '/api/snippets', {
      language: 'JavaScript',
      code: 'console.log(1)',
    })
    expect(missingTitle.status).toBe(400)
    expect(missingTitle.json.error).toContain('title')

    const emptyBody = await call(app, 'POST', '/api/snippets', undefined)
    expect(emptyBody.status).toBe(400)

    const malformed = await call(app, 'POST', '/api/snippets', undefined, '{not-json')
    expect(malformed.status).toBe(400)

    const tooLarge = await call(
      app,
      'POST',
      '/api/snippets',
      undefined,
      JSON.stringify({ title: 'Big', language: 'Text', code: 'x'.repeat(2 * 1024 * 1024 + 10) }),
    )
    expect(tooLarge.status).toBe(413)

    const badId = await call(app, 'GET', '/api/snippets/not-a-number')
    expect(badId.status).toBe(404)

    const wrongMethod = await call(app, 'PATCH', '/api/snippets')
    expect(wrongMethod.status).toBe(405)

    const stillHealthy = await call(app, 'GET', '/api/health')
    expect(stillHealthy.status).toBe(200)
  })
})
