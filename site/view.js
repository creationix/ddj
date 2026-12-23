// Shows dd-json in colour, with each value's slot, and links each reference to
// the value it stands for.
import { label, scan } from '/scan.js'

const MAX = 200_000 // Characters past which text is left plain, to stay quick
const escapeHtml = text => text.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c])

/** The text as HTML. Text that doesn't scan comes back uncoloured. */
export function paint(text) {
  if (text.length > MAX) return escapeHtml(text)
  const html = []
  const open = []
  let at = 0
  const plain = to => { html.push(escapeHtml(text.slice(at, to))); at = to }
  try {
    scan(text, {
      atom(start, end, kind, slot) {
        plain(start)
        const data = kind === 'ref' ? ` data-ref="${slot}"` : slot < 0 ? '' : ` data-slot="${slot}" data-n="${slot.toString(36)}"`
        html.push(`<span class="${kind}"${data}>${escapeHtml(text.slice(start, end))}</span>`)
        at = end
      },
      // A container's slot is known only once it closes, so its tag is filled in then
      open(start) {
        plain(start)
        open.push(html.push('') - 1)
      },
      close(start, slot) {
        plain(start)
        html[open.pop()] = `<span data-slot="${slot}">`
        html.push(`<span class="end" data-n="${slot.toString(36)}">${text[start]}</span></span>`)
        at = start + 1
      },
    })
  } catch {
    return escapeHtml(text)
  }
  plain(text.length)
  return html.join('')
}

/** Points out what a reference stands for, and a value's references, under the pointer or on a tap. */
export function linkRefs(box, say = () => {}) {
  let lit = null
  const light = target => {
    const hit = target?.closest?.('[data-ref], [data-slot]')
    const slot = hit && box.contains(hit) ? hit.dataset.ref ?? hit.dataset.slot : null
    if (slot === lit) return
    lit = slot
    for (const old of box.querySelectorAll('.lit')) old.classList.remove('lit')
    if (slot === null) return say('')
    const uses = box.querySelectorAll(`[data-ref="${slot}"]`)
    const value = box.querySelector(`[data-slot="${slot}"]`)
    if (!uses.length || !value) return say('')
    for (const each of [value, ...uses]) each.classList.add('lit')
    const text = value.textContent.replace(/\s+/g, ' ')
    say(`${label(Number(slot))} is ${text.length > 90 ? `${text.slice(0, 90)}…` : text}`)
  }
  box.addEventListener('pointerover', event => light(event.target))
  box.addEventListener('click', event => light(event.target))
  box.addEventListener('pointerleave', event => { if (event.pointerType === 'mouse') light(null) })
  return () => { lit = null; say('') }
}

/** Colours a textarea as it's typed in: its own text is clear, over a <pre> of the same shape. */
export function editable(area) {
  const box = document.createElement('div')
  box.className = 'editor'
  const pre = document.createElement('pre')
  pre.setAttribute('aria-hidden', 'true')
  area.replaceWith(box)
  box.append(pre, area)
  const scroll = () => { pre.scrollTop = area.scrollTop; pre.scrollLeft = area.scrollLeft }
  const repaint = () => {
    pre.innerHTML = `${paint(area.value)}\n`
    scroll()
  }
  area.addEventListener('input', repaint)
  area.addEventListener('scroll', scroll)
  repaint()
  return repaint
}
