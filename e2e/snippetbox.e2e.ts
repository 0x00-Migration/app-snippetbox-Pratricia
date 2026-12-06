import { expect, test, type Acde, type AppWindow, type Locator } from 'acdev/test'

const stamp = Date.now().toString()
const titleA = `E2E Alpha ${stamp}`
const titleB = `E2E Beta ${stamp}`
const titleAEdited = `${titleA} edited`
const tagA = `e2e-alpha-${stamp}`
const tagB = `e2e-beta-${stamp}`
const codeA = 'const answer = 42;'
const codeAEdited = 'const answer = 43;'
const codeB = 'print(42)'

async function fillEditor(
  app: AppWindow,
  title: string,
  language: string,
  tags: string,
  code: string,
  description = ''
): Promise<void> {
  await app.getByLabel('Title').fill(title)
  await app.getByLabel('Short description').fill(description)
  await app.getByLabel('Language').fill(language)
  await app.getByLabel('Tags').fill(tags)
  await app.locator('#code').fill(code)
}

function cardWith(app: AppWindow, title: string): Locator {
  return app.locator('.card').filter({ hasText: title }).first()
}

async function waitForSnippetboxWindow(acde: Acde, timeout = 60_000): Promise<AppWindow> {
  const deadline = Date.now() + timeout
  while (Date.now() < deadline) {
    const existing = (await acde.webs()).find(web => web.app === 'snippetbox')
    if (existing) return acde.window({ app: 'snippetbox' })
    await new Promise(resolve => setTimeout(resolve, 500))
  }
  return acde.window({ app: 'snippetbox' })
}

async function clearAllSnippets(app: AppWindow): Promise<void> {
  await app.evaluate(`(async () => {
    const response = await fetch('/api/snippets')
    const body = await response.json()
    await Promise.all(body.data.map(snippet =>
      fetch('/api/snippets/' + snippet.id, { method: 'DELETE' })
    ))
  })()`)
}

async function createSnippetThroughApi(
  app: AppWindow,
  snippet: {
    title: string
    description: string
    language: string
    code: string
    tags: string[]
  }
): Promise<void> {
  const payload = JSON.stringify(snippet)
  const result = await app.evaluate<string>(
    `fetch('/api/snippets', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: ${JSON.stringify(payload)}
    }).then(response => response.text())`
  )
  expect(result).toContain(snippet.title)
}

async function deleteFromDetail(app: AppWindow, title: string): Promise<void> {
  await expect(app.getByRole('heading', { name: title })).toBeVisible()
  await app.getByRole('button', { name: 'Delete' }).click()

  const dialog = app.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await dialog.getByRole('button', { name: 'Delete' }).click()

  await expect(
    app
      .getByRole('heading', { name: 'All snippets' })
      .or(app.getByRole('heading', { name: "You currently don't have any snippets" }))
  ).toBeVisible()
}

test(
  'Snippet Box core flow: create, highlight, search, tag filter, pin, edit, delete, persist',
  { timeout: 900_000 },
  async ({ app, acde }) => {
    // Host app tests provide `app`; a VM test runs inside the Dopame desktop,
    // where the fixture is null. The app may already be open from a previous
    // VM run, in which case `open()` is not needed.
    let appWindow = app
    if (!appWindow) {
      const existing = (await acde.webs()).find(web => web.app === 'snippetbox')
      if (existing) {
        appWindow = acde.window({ app: 'snippetbox' })
      } else {
        try {
          appWindow = await acde.open('snippetbox')
        } catch {
          // A VM may open the package asynchronously even when open() returns null.
          appWindow = await waitForSnippetboxWindow(acde)
        }
      }
    }

    // The VM shares one tester HOME across runs. Clear old e2e leftovers through
    // the API so tag counts and pinned cards are deterministic; the features
    // themselves are exercised through the visible UI below.
    await clearAllSnippets(appWindow)

    const nav = appWindow.getByRole('navigation')
    const editorLink = nav.getByRole('link', { name: 'Editor', exact: true })
    const snippetsLink = nav.getByRole('link', { name: 'Snippets', exact: true })
    const homeLink = nav.getByRole('link', { name: 'Home', exact: true })

    // Start from Home so a previous VM run left on the edit route cannot keep
    // the Editor's local form state.
    await homeLink.click()

    // Create A with a language, a unique tag and code that highlight.js marks up.
    await editorLink.click()
    await expect(appWindow.getByRole('heading', { name: 'Add new snippet' })).toBeVisible()
    await fillEditor(appWindow, titleA, 'javascript', `${tagA},alpha`, codeA, 'First e2e snippet')
    await appWindow.getByRole('button', { name: 'Create snippet' }).click()

    await expect(appWindow.getByRole('heading', { name: titleA })).toBeVisible()
    await expect(appWindow.locator('pre code.hljs')).toBeVisible()
    expect(await appWindow.locator('pre code.hljs span').count()).toBeGreaterThan(0)

    // Pin A from the detail page.
    await appWindow.getByRole('button', { name: 'Pin snippet' }).click()
    await expect(appWindow.getByRole('button', { name: 'Unpin snippet' })).toBeVisible()

    // B is a fixture for the tag-filter exclusion assertion; the create UI is
    // already covered by A.
    await createSnippetThroughApi(appWindow, {
      title: titleB,
      description: 'Second e2e snippet',
      language: 'python',
      code: codeB,
      tags: [tagB, 'beta'],
    })

    // The library lists both snippets.
    await snippetsLink.click()
    await expect(appWindow.getByRole('heading', { name: 'All snippets' })).toBeVisible()
    await expect(appWindow.getByRole('heading', { name: titleA })).toBeVisible()
    await expect(appWindow.getByRole('heading', { name: titleB })).toBeVisible()

    // Keyword search finds A (and not B).
    await homeLink.click()
    const search = appWindow.getByLabel('Search snippets')
    await search.fill(titleA)
    await search.press('Enter')
    await expect(appWindow.getByRole('heading', { name: titleA })).toBeVisible()
    await expect(appWindow.getByRole('heading', { name: titleB })).toHaveCount(0)
    await search.press('Escape')

    // Tag filter shows only A.
    await snippetsLink.click()
    await appWindow.getByRole('button', { name: `Filter by ${tagA}` }).click()
    await expect(appWindow.getByRole('heading', { name: titleA })).toBeVisible()
    await expect(appWindow.getByRole('heading', { name: titleB })).toHaveCount(0)
    await appWindow.getByRole('button', { name: 'Clear filters' }).click()
    await expect(appWindow.getByRole('heading', { name: titleB })).toBeVisible()

    // Pinned A appears on Home.
    await homeLink.click()
    await expect(appWindow.getByRole('heading', { name: 'Pinned snippets' })).toBeVisible()
    await expect(cardWith(appWindow, titleA).getByRole('button', { name: 'Unpin snippet' })).toBeVisible()

    // Reload the page and verify the snippets and pinned state survive.
    await appWindow.reload({ timeout: 60_000 })
    await expect(appWindow.getByRole('heading', { name: 'Pinned snippets' })).toBeVisible({
      timeout: 30_000,
    })
    await expect(cardWith(appWindow, titleA).getByRole('button', { name: 'Unpin snippet' })).toBeVisible({
      timeout: 30_000,
    })
    await snippetsLink.click()
    await expect(appWindow.getByRole('heading', { name: titleA })).toBeVisible()
    await expect(appWindow.getByRole('heading', { name: titleB })).toBeVisible()

    // Edit A and verify the updated title, description and code.
    await cardWith(appWindow, titleA).getByRole('link', { name: 'View' }).click()
    await expect(appWindow.getByRole('button', { name: 'Edit' })).toBeVisible()
    await appWindow.getByRole('button', { name: 'Edit' }).click()
    await expect(appWindow.getByRole('heading', { name: 'Edit snippet' })).toBeVisible()
    await appWindow.getByLabel('Title').fill(titleAEdited)
    await appWindow.getByLabel('Short description').fill('Updated e2e description')
    await appWindow.locator('#code').fill(codeAEdited)
    await appWindow.getByRole('button', { name: 'Update snippet' }).click()

    await expect(appWindow.getByRole('heading', { name: titleAEdited })).toBeVisible()
    await expect(appWindow.getByText('Updated e2e description')).toBeVisible()
    const renderedCode = await appWindow.locator('pre code.hljs').evaluate(element =>
      (element.textContent ?? '')
        .replace(/\s+([;,)])/g, '$1')
        .replace(/([({])\s+/g, '$1')
    )
    expect(renderedCode).toContain('const answer = 43;')

    // Delete cancel keeps the snippet.
    await appWindow.getByRole('button', { name: 'Delete' }).click()
    const firstDialog = appWindow.getByRole('dialog')
    await expect(firstDialog).toBeVisible()
    await firstDialog.getByRole('button', { name: 'Cancel' }).click()
    await expect(appWindow.getByRole('heading', { name: titleAEdited })).toBeVisible()

    // Delete confirm removes it.
    await deleteFromDetail(appWindow, titleAEdited)
    await expect(appWindow.getByRole('heading', { name: titleAEdited })).toHaveCount(0)
    await expect(appWindow.getByRole('heading', { name: titleB })).toBeVisible()

    // B is a fixture; remove it through the same API cleanup so the VM is left empty.
    await clearAllSnippets(appWindow)
  }
)
