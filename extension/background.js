/* Jober Autofill — service worker.
   Keeps the badge in sync with the stored application and offers a context-menu
   shortcut. All filling happens in the page via scripting.executeScript. */

chrome.runtime.onInstalled.addListener(async () => {
  chrome.contextMenus.create({
    id: 'jober-fill',
    title: 'Fill this application with Jober',
    contexts: ['page', 'editable'],
  });
  await refreshBadge();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && (changes.joberToken || changes.joberOrigin)) void refreshBadge();
});

async function refreshBadge() {
  const { joberToken } = await chrome.storage.local.get('joberToken');
  await chrome.action.setBadgeBackgroundColor({ color: '#D4AF37' });
  await chrome.action.setBadgeText({ text: joberToken ? '●' : '' });
}

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== 'jober-fill' || !tab?.id) return;
  const { joberOrigin, joberToken } = await chrome.storage.local.get(['joberOrigin', 'joberToken']);
  if (!joberOrigin || !joberToken) return;
  try {
    const res = await fetch(`${joberOrigin}/api/autofill/${joberToken}/payload`, { cache: 'no-store' });
    if (!res.ok) return;
    const payload = await res.json();
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['filler.js'] });
    const [{ result }] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      args: [payload],
      func: (p) => (typeof window.__joberFiller === 'function' ? window.__joberFiller()(p) : null),
    });
    if (result?.filled && payload.reportUrl) {
      await fetch(payload.reportUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filled: result.filled, missed: result.missed, url: tab.url }),
      }).catch(() => {});
    }
  } catch {
    /* the popup surfaces errors; the context menu stays silent */
  }
});
