---
description: How dd-json numbers its values, and what each @ reference points to.
---

# The dd-json format

<!-- Made from README.md by scripts/sync-site.ts: change it there. -->

dd-json is a strict superset of JSON. Every valid JSON document is valid dd-json. The only extension is `@` references — strings, numbers, objects, and arrays use standard JSON syntax.

- **`@` references** — `@0`, `@1`, ..., `@a` (10), `@z` (35), `@10` (36) — base-36 scope index
- **Whitespace-tolerant** — the decoder skips whitespace and ANSI escape codes, so pretty-printed and syntax-highlighted output round-trips cleanly

## Implicit scope

Both encoder and decoder maintain a scope table — an ordered list of values, indexed from 0. The core rule is simple:

> **Inline value → gets a slot. `@` reference → no slot. `null`, `true`, `false` → no slot.**

That's the entire protocol. Here's what that means in practice:

**Gets a scope slot** (advances the index):
- Strings written inline
- Numbers written inline
- Objects `{...}` written inline
- Arrays `[...]` written inline

**Does NOT get a scope slot:**
- `@N` references (they look up an existing slot, they don't create one)
- `null`, `true`, `false` (always written as literals, never referenced)

**Ordering rule:** Children get their slots before their parent. A string inside an object gets a lower index than the object itself. This is natural depth-first order — values are added to the scope as they finish parsing.

**Why this matters:** The encoder and decoder must agree on exactly which values occupy which slots. If the encoder writes a value inline — even a repeat it chose not to deduplicate — that burns a slot. The decoder will see it, push it, and advance its index. If either side counts differently, every subsequent `@` reference points to the wrong value.

## Worked example

Input:

```json
{"name":"Alice","friends":[{"name":"Bob"},{"name":"Alice"}]}
```

Encoding trace:

```text
{                        → (start object, no slot yet)
  "name"                 → string, gets slot 0
  "Alice"                → string, gets slot 1
  "friends"              → string, gets slot 2
  [                      → (start array, no slot yet)
    {                    → (start object)
      @0                 → reference to slot 0 ("name") — no new slot
      "Bob"              → string, gets slot 3
    }                    → object done, gets slot 4
    {                    → (start object)
      @0                 → reference to slot 0 ("name") — no new slot
      @1                 → reference to slot 1 ("Alice") — no new slot
    }                    → object done, gets slot 5
  ]                      → array done, gets slot 6
}                        → root object done, gets slot 7
```

Output: `{"name":"Alice","friends":[{@0:"Bob"},{@0:@1}]}`

The decoder builds the same table as it parses, so `@0` always means `"name"` and `@1` always means `"Alice"`.
