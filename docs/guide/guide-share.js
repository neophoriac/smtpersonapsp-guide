// Shared clipboard behavior for guide and map selections. The host owns the URL.
function mountAtlasLinkSharing({ signal, dialog, getAddress, getName, onStatus }) {
  const input = dialog.querySelector('[data-atlas-share-url]');
  const context = dialog.querySelector('[data-atlas-share-context]');
  const localNote = dialog.querySelector('[data-atlas-share-local]');
  const busy = new Map();
  let version = 0;
  let feedbackTimer;
  let trigger;
  let restoreFocus = true;

  function reset() {
    version++;
    clearTimeout(feedbackTimer);
    onStatus('');
    for (const button of busy.keys()) {
      button.removeAttribute('aria-disabled');
      button.removeAttribute('aria-busy');
    }
    busy.clear();
    if (dialog.open) { restoreFocus = false; dialog.close(); }
  }

  async function copy(button) {
    const address = getAddress();
    if (!address || signal.aborted || busy.has(button)) return;
    reset();
    const request = version;
    trigger = button;
    restoreFocus = true;
    busy.set(button, request);
    // Keep keyboard focus while a permission prompt or clipboard write is pending.
    button.setAttribute('aria-disabled', 'true');
    button.setAttribute('aria-busy', 'true');
    const current = () => !signal.aborted && request === version && getAddress() === address;
    const local = new URL(address, location.href).protocol === 'file:';
    try {
      await navigator.clipboard.writeText(address);
      if (!current()) return;
      onStatus(local ? 'Local link copied' : 'Link copied');
      feedbackTimer = setTimeout(() => { if (current()) onStatus(''); }, 2500);
    } catch {
      if (!current()) return;
      context.textContent = getName();
      input.value = address;
      input.setAttribute('aria-label', `Link to ${getName()}`);
      localNote.hidden = !local;
      dialog.showModal();
      input.focus({ preventScroll: true });
      input.select();
    } finally {
      if (busy.get(button) === request) {
        button.removeAttribute('aria-disabled');
        button.removeAttribute('aria-busy');
        busy.delete(button);
      }
    }
  }

  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    event.stopPropagation();
    dialog.close();
  }, { signal });
  dialog.addEventListener('close', () => {
    if (!restoreFocus || signal.aborted || !trigger?.isConnected || trigger.disabled) return;
    if (trigger.getClientRects().length && !trigger.closest('[hidden], [inert]')
      && getComputedStyle(trigger).visibility !== 'hidden') trigger.focus({ preventScroll: true });
  }, { signal });
  signal.addEventListener('abort', reset, { once: true });
  return { copy, reset };
}

export { mountAtlasLinkSharing };
