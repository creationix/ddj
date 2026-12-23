// Reads dd-json strictly, and says which slot each value fills. The library's
// decode() is lenient: it takes broken input without complaint, so the site
// checks what's typed with this first. It has no DOM in it, or dependencies.

/** @typedef {{start:number,end:number,type:'string'|'number'|'object'|'array',uses:number}} Slot */
/**
 * @typedef {object} Handlers
 * @property {(start:number,end:number,kind:'key'|'string'|'number'|'word'|'ref',slot:number)=>void} [atom]
 *   For a reference, slot is the one it points to. For a word (true, false or null) it's -1.
 * @property {(at:number)=>void} [open]
 * @property {(at:number,slot:number)=>void} [close]
 */

const STRING = /"(?:[^"\\\u0000-\u001f]|\\(?:["\\/bfnrt]|u[0-9a-fA-F]{4}))*"/y
const NUMBER = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y
const REF = /@[0-9a-z]+/y
const WORD = /true|false|null/y
const SPACE = /(?:[ \t\r\n]|\u001b\[[0-9;]*m)*/y

export const label = slot => `@${slot.toString(36)}`

/** How a mistake is reported: what's wrong, and the line and column. */
export class ScanError extends Error {
  constructor(message, text, at) {
    const before = text.slice(0, at).split('\n')
    super(`Line ${before.length}, column ${before.at(-1).length + 1}: ${message}`)
    this.at = at
  }
}

/**
 * @param {string} text
 * @param {Handlers} [on]
 * @returns {{slots:Slot[], refs:number, inexact:number}} inexact counts the numbers JavaScript can't hold exactly
 */
export function scan(text, on = {}) {
  /** @type {Slot[]} */
  const slots = []
  let pos = 0
  let refs = 0
  let inexact = 0

  const fail = (message, at = pos) => { throw new ScanError(message, text, at) }
  const match = pattern => {
    pattern.lastIndex = pos
    const found = pattern.exec(text)
    if (found) pos = pattern.lastIndex
    return found && found[0]
  }
  const found = () => pos < text.length ? `found ${JSON.stringify(String.fromCodePoint(text.codePointAt(pos)))}` : 'the document ends'
  const push = (start, type) => slots.push({ start, end: pos, type, uses: 0 }) - 1

  function reference(start, isKey) {
    const raw = match(REF)
    if (!raw) fail('a reference is @ and then a number in base 36, such as @1a')
    const slot = parseInt(raw.slice(1), 36)
    const target = slots[slot]
    if (!target) fail(`${raw} points to a value that isn't there yet`, start)
    if (isKey && target.type !== 'string') fail(`${raw} is used as a key, but it isn't a string`, start)
    target.uses++
    refs++
    on.atom?.(start, pos, 'ref', slot)
    return target
  }

  function string(isKey) {
    const start = pos
    if (!match(STRING)) fail("this string isn't closed, or has a character JSON doesn't allow")
    const slot = push(start, 'string')
    on.atom?.(start, pos, isKey ? 'key' : 'string', slot)
  }

  function key() {
    let start = pos
    let end
    if (text[pos] === '@') ({ start, end } = reference(pos, true))
    else if (text[pos] === '"') { string(true); end = pos }
    else fail(`expected a key, but ${found()}`)
    if (text.slice(start, end) === '"__proto__"') fail('dd-json can\'t keep a key named "__proto__"')
  }

  function items(close, item) {
    const start = pos
    on.open?.(start)
    pos++
    match(SPACE)
    if (text[pos] !== close) {
      for (;;) {
        item()
        match(SPACE)
        if (text[pos] === close) break
        if (text[pos] !== ',') fail(`expected , or ${close} but ${found()}`)
        pos++
        match(SPACE)
      }
    }
    pos++
    const slot = push(start, close === ']' ? 'array' : 'object')
    on.close?.(pos - 1, slot)
  }

  function value() {
    const start = pos
    switch (text[pos]) {
      case '@': return void reference(start, false)
      case '"': return string(false)
      case '[': return items(']', value)
      case '{': return items('}', () => {
        key()
        match(SPACE)
        if (text[pos] !== ':') fail(`expected : after a key, but ${found()}`)
        pos++
        match(SPACE)
        value()
      })
    }
    if (match(WORD)) return on.atom?.(start, pos, 'word', -1)
    const raw = match(NUMBER)
    if (!raw) fail(`expected a value, but ${found()}`)
    const number = Number(raw)
    if (!Number.isFinite(number)) fail(`${raw} is too large for a JavaScript number`, start)
    if (/^-?\d{16,}$/.test(raw) && BigInt(raw) !== BigInt(number)) inexact++
    const slot = push(start, 'number')
    on.atom?.(start, pos, 'number', slot)
  }

  match(SPACE)
  value()
  match(SPACE)
  if (pos < text.length) fail(`the document is over, but ${found()}`)
  return { slots, refs, inexact }
}
