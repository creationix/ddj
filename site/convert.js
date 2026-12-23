// The converter. Everything happens in the page: no document leaves it.
import { decode, encode, format } from '/lib/dd-json.ts'
import { label, scan } from '/scan.js'
import { editable, linkRefs, paint } from '/view.js'

const $ = id => document.getElementById(id)
const input = $('input')
const status = $('status')
const MAX_FILE = 20_000_000
const MAX_LINK = 8_000 // Characters of a link
const MAX_SHOWN = 200_000
const MAX_ROWS = 500
const STORE = 'ddj-converter'
const EXAMPLE = `[
  { "color": "red", "fruits": ["apple", "strawberry"], "origin": { "farm": "Hilltop", "organic": true } },
  { "color": "green", "fruits": ["apple", "pear"], "origin": { "farm": "Hilltop", "organic": true } },
  { "color": "yellow", "fruits": ["apple", "banana"], "origin": { "farm": "Riverside", "organic": false } }
]`

let name = 'document'
/** @type {{value:unknown,ddj:string,inexact:number}|null} */
let result = null

const repaint = editable(input)
const resetRefs = linkRefs($('output'), text => { $('said').textContent = text })
const view = () => document.querySelector('[name=view]:checked').value
const size = text => new TextEncoder().encode(text).length
const plural = (n, word) => `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`

function fail(message) {
  status.textContent = message
  status.classList.add('error')
}

function update() {
  result = null
  status.classList.remove('error')
  try {
    if (!input.value.trim()) throw new Error('Type or paste JSON or dd-json, or open a file')
    const { inexact } = scan(input.value)
    const value = decode(input.value)
    const ddj = encode(value)
    const [before, after] = [size(JSON.stringify(value)), size(ddj)]
    result = { value, ddj, inexact }
    status.textContent = `${plural(before, 'byte')} as compact JSON, ${after.toLocaleString()} as dd-json (${Math.round(after / before * 100)}%)`
  } catch (error) {
    result = null
    fail(error instanceof RangeError ? 'This document is too large or too deeply nested to convert here' : error.message)
  }
  show()
  remember()
}

/** What the view, Copy and Save give. The Repeats view gives the dd-json it's about. */
function text() {
  const indent = $('indent').checked && view() !== 'repeats'
  if (view() === 'json') return JSON.stringify(result.value, null, indent ? 2 : 0)
  return indent ? format(result.ddj).trimEnd() : result.ddj
}

function show() {
  const repeats = view() === 'repeats'
  resetRefs()
  $('result').hidden = !result
  $('output').hidden = repeats
  $('repeats').hidden = !repeats
  $('indent-row').hidden = repeats
  $('inexact').hidden = !result?.inexact
  $('save').textContent = view() === 'json' ? 'Save .json' : 'Save .ddj'
  for (const id of ['copy', 'save', 'share']) $(id).disabled = !result
  if (!result) return
  if (result.inexact) $('inexact').textContent = `${plural(result.inexact, 'number')} in this document had more digits than JavaScript keeps, and lost some.`
  if (repeats) return showRepeats()
  const whole = text()
  if (whole.length > MAX_SHOWN) $('output').textContent = `${whole.slice(0, MAX_SHOWN)}\n… Copy or save to get the rest`
  else $('output').innerHTML = paint(whole)
}

function showRepeats() {
  const rows = scan(result.ddj).slots
    .map((slot, index) => ({ ...slot, index }))
    .filter(slot => slot.uses)
    .sort((a, b) => b.uses - a.uses || a.index - b.index)
  const body = $('repeats').tBodies[0]
  body.replaceChildren()
  const add = (...cells) => {
    const row = body.insertRow()
    for (const cell of cells) row.insertCell().textContent = cell
    return row
  }
  for (const { index, uses, start, end } of rows.slice(0, MAX_ROWS)) {
    const value = result.ddj.slice(start, Math.min(end, start + 200))
    add(label(index), uses.toLocaleString(), end - start > 200 ? `${value}…` : value)
  }
  if (!rows.length) add('', '', 'Nothing repeats in this document')
  if (rows.length > MAX_ROWS) add('', '', `${(rows.length - MAX_ROWS).toLocaleString()} more, used less often`)
}

// What's in the box outlives a reload, as when the site is updated
const state = () => ({ view: view(), indent: $('indent').checked, input: input.value })
function remember() {
  try { sessionStorage.setItem(STORE, JSON.stringify(state())) } catch {}
}
function restore(saved) {
  for (const radio of document.querySelectorAll('[name=view]')) radio.checked = radio.value === saved.view
  if (!document.querySelector('[name=view]:checked')) document.querySelector('[name=view]').checked = true
  $('indent').checked = saved.indent !== false
  input.value = String(saved.input ?? '')
  repaint()
}

function toBase64Url(text) {
  let binary = ''
  for (const byte of new TextEncoder().encode(text)) binary += String.fromCharCode(byte)
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
const fromBase64Url = text => new TextDecoder().decode(
  Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)))

/** A link holds the document after its #, which browsers don't send to the server. */
function fromLink() {
  if (!location.hash.startsWith('#d=')) return false
  try {
    restore(JSON.parse(fromBase64Url(location.hash.slice(3))))
    history.replaceState(null, '', location.pathname)
    return true
  } catch { return false }
}

async function openFile(file) {
  if (!file) return
  if (file.size > MAX_FILE) return fail('Files up to 20 MB can be opened here. The ddj command takes larger ones.')
  try {
    input.value = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
  } catch { return fail(`${file.name} isn't a text file`) }
  repaint()
  name = file.name.replace(/\.[^.]*$/, '') || 'document'
  update()
}

async function copy(button, value) {
  const was = button.dataset.label ??= button.textContent
  try {
    await navigator.clipboard.writeText(value)
    button.textContent = 'Copied'
  } catch {
    button.textContent = "Couldn't copy"
  }
  setTimeout(() => { button.textContent = was }, 1500)
}

let timer = 0
input.addEventListener('input', () => {
  clearTimeout(timer)
  timer = setTimeout(update, input.value.length > 100_000 ? 600 : 100)
})
for (const radio of document.querySelectorAll('[name=view]')) radio.addEventListener('change', () => { show(); remember() })
$('indent').addEventListener('change', () => { show(); remember() })
$('open').addEventListener('click', () => $('file').click())
$('file').addEventListener('change', event => { void openFile(event.target.files[0]); event.target.value = '' })
$('copy').addEventListener('click', event => { void copy(event.currentTarget, text()) })
$('share').addEventListener('click', event => {
  const data = toBase64Url(JSON.stringify(state()))
  if (data.length > MAX_LINK) return fail('This document is too large for a link. Save the file instead.')
  void copy(event.currentTarget, `${location.origin}/convert#d=${data}`)
})
$('save').addEventListener('click', () => {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([text()], { type: 'application/octet-stream' }))
  link.download = `${name}.${view() === 'json' ? 'json' : 'ddj'}`
  link.click()
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
})

const drop = $('drop')
addEventListener('dragover', event => { event.preventDefault(); drop.classList.add('dropping') })
addEventListener('dragleave', event => { if (!event.relatedTarget) drop.classList.remove('dropping') })
addEventListener('drop', event => {
  event.preventDefault()
  drop.classList.remove('dropping')
  void openFile(event.dataTransfer.files[0])
})
addEventListener('hashchange', () => { if (fromLink()) update() })

// A new version of the site waits while someone is typing, or has a document too large to keep
const updates = window.appUpdate
const kept = () => { try { return JSON.parse(sessionStorage.getItem(STORE)).input === input.value } catch { return false } }
updates?.addEventListener('updatefound', event => { if (document.activeElement === input || !kept()) event.preventDefault() })
input.addEventListener('blur', () => { if (updates?.waiting) { remember(); if (kept()) void updates.reload() } })

if (!fromLink()) {
  let saved = null
  try { saved = JSON.parse(sessionStorage.getItem(STORE)) } catch {}
  restore(saved ?? { view: 'ddj', input: EXAMPLE })
}
update()
