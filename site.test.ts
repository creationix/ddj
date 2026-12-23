import { expect, test } from "bun:test";
import { decode, encode, format } from "./dd-json";
// @ts-ignore: plain JavaScript
import { scan } from "./site/scan.js";

test("the site's copies are current", () => {
  const { exitCode, stderr } = Bun.spawnSync([process.execPath, "scripts/sync-site.ts", "--check"], { cwd: import.meta.dir });
  expect(stderr.toString()).toBe("");
  expect(exitCode).toBe(0);
});

test("scan numbers values as the README's worked example does", () => {
  const text = '{"name":"Alice","friends":[{@0:"Bob"},{@0:@1}]}';
  const { slots, refs } = scan(text);
  expect(slots.map((slot: any) => text.slice(slot.start, slot.end))).toEqual([
    '"name"', '"Alice"', '"friends"', '"Bob"', '{@0:"Bob"}', "{@0:@1}", '[{@0:"Bob"},{@0:@1}]', text,
  ]);
  expect(refs).toBe(3);
});

test("scan agrees with decode about what every slot holds", () => {
  const item = { id: 1000, tags: ["alpha", "beta", null], ok: true, at: -1.5e30 };
  const value = Array.from({ length: 60 }, (_, i) => ({ ...item, id: 1000 + (i % 7), copy: item }));
  const text = encode(value);
  for (const form of [text, format(text), `\u001b[31m${text}\u001b[0m`]) {
    const { slots } = scan(form);
    // A reference to each slot, after the document, decodes to the value scan found there
    const all = decode(`[${form},${slots.map((_: unknown, i: number) => `@${i.toString(36)}`)}]`) as unknown[];
    expect(all[0]).toEqual(value);
    slots.forEach((slot: any, i: number) => {
      const found = all[i + 1];
      expect(Array.isArray(found) ? "array" : typeof found).toBe(slot.type);
      if (slot.type === "string") expect(JSON.parse(form.slice(slot.start, slot.end))).toBe(found);
    });
  }
});

for (const [text, message] of [
  ["", "Line 1, column 1: expected a value, but the document ends"],
  ["[1 2]", "column 4: expected , or ]"],
  ["[1,]", "column 4: expected a value"],
  ['{"a":1', "column 7: expected , or }"],
  ["{\n  a: 1\n}", "Line 2, column 3: expected a key"],
  ["[@0]", "@0 points to a value that isn't there yet"],
  ["[1,{@0:2}]", "@0 is used as a key"],
  ["[01]", "column 3"],
  ['["a]', "isn't closed"],
  ["[] []", "the document is over"],
  ["1e999", "too large"],
  ['{"__proto__":1}', "__proto__"],
]) {
  test(`scan refuses ${JSON.stringify(text)}`, () => expect(() => scan(text)).toThrow(message));
}

test("scan counts numbers that lose digits", () => {
  expect(scan("[9007199254740993,9007199254740992,12]").inexact).toBe(1);
});
