interface ConfirmDialogOptions {
  title?: string
  message: string
  confirmLabel?: string
}

export const confirmDialog = (options: ConfirmDialogOptions): Promise<boolean> => {
  const { title = 'Confirm', message, confirmLabel = 'Delete' } = options

  return new Promise(resolve => {
    const previouslyFocused = document.activeElement as HTMLElement | null

    const backdrop = document.createElement('div')
    backdrop.className = 'modal-backdrop show'

    const modal = document.createElement('div')
    modal.className = 'modal d-block'
    modal.setAttribute('role', 'dialog')
    modal.setAttribute('aria-modal', 'true')
    modal.setAttribute('aria-labelledby', 'snippet-confirm-title')
    modal.setAttribute('aria-describedby', 'snippet-confirm-message')

    const dialog = document.createElement('div')
    dialog.className = 'modal-dialog modal-dialog-centered'

    const content = document.createElement('div')
    content.className = 'modal-content'

    const header = document.createElement('div')
    header.className = 'modal-header'
    const heading = document.createElement('h5')
    heading.className = 'modal-title'
    heading.id = 'snippet-confirm-title'
    heading.textContent = title
    header.appendChild(heading)

    const body = document.createElement('div')
    body.className = 'modal-body'
    const copy = document.createElement('p')
    copy.id = 'snippet-confirm-message'
    copy.className = 'mb-0'
    copy.textContent = message
    body.appendChild(copy)

    const footer = document.createElement('div')
    footer.className = 'modal-footer'

    const cancelButton = document.createElement('button')
    cancelButton.type = 'button'
    cancelButton.className = 'btn btn-outline-secondary btn-sm'
    cancelButton.textContent = 'Cancel'

    const confirmButton = document.createElement('button')
    confirmButton.type = 'button'
    confirmButton.className = 'btn btn-danger btn-sm'
    confirmButton.textContent = confirmLabel

    footer.append(cancelButton, confirmButton)
    content.append(header, body, footer)
    dialog.appendChild(content)
    modal.appendChild(dialog)

    const close = (result: boolean) => {
      document.removeEventListener('keydown', onKeyDown)
      backdrop.remove()
      modal.remove()
      document.body.classList.remove('modal-open')
      previouslyFocused?.focus()
      resolve(result)
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close(false)
    }

    cancelButton.addEventListener('click', () => close(false))
    confirmButton.addEventListener('click', () => close(true))
    modal.addEventListener('click', event => {
      if (event.target === modal) close(false)
    })

    document.body.append(backdrop, modal)
    document.body.classList.add('modal-open')
    document.addEventListener('keydown', onKeyDown)
    confirmButton.focus()
  })
}
