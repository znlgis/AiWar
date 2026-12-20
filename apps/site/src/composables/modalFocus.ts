/** 在打开的模态内收集可用键盘聚焦的控件，并让 Tab / Shift+Tab 在首尾回环。 */
const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

export function focusableIn(root: HTMLElement | null): HTMLElement[] {
  if (!root) return []
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(el => !el.hasAttribute('hidden') && el.getAttribute('aria-hidden') !== 'true')
}

export function trapTab(event: KeyboardEvent, root: HTMLElement | null): void {
  if (event.key !== 'Tab') return
  const list = focusableIn(root)
  if (!root || list.length === 0) { event.preventDefault(); root?.focus(); return }
  const active = document.activeElement instanceof HTMLElement ? document.activeElement : null
  const first = list[0]!
  const last = list[list.length - 1]!
  if (!active || !root.contains(active)) { event.preventDefault(); (event.shiftKey ? last : first).focus(); return }
  if (event.shiftKey && active === first) { event.preventDefault(); last.focus() }
  else if (!event.shiftKey && active === last) { event.preventDefault(); first.focus() }
}
