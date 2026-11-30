/**
 * Copies text, falling back to a hidden textarea when the async clipboard API is refused
 * (sandboxed frames, http:// pages, some embedded browsers). Resolves true when it worked.
 */
export async function copyText(text) {
  // Skip the async API where the page's permissions policy forbids it (embedded frames); calling it there only logs an error.
  const policy = document.permissionsPolicy || document.featurePolicy;
  const allowed = !policy?.allowsFeature || policy.allowsFeature('clipboard-write');
  try {
    if (allowed && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to the legacy path */
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}
