import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { explain, groups, jobs, models, type Run, stairs, tool, value, wins, zone } from "../src/data";
import summary from "../src/summary.json";

const recordings = models.map((m) => ({ m, runs: JSON.parse(readFileSync(`public/runs/${m.slug}.json`, "utf8")) as Run[][] }));

describe("the counts", () => {
  // Published at taubench.com for the banking test, as percentages: right on one try, right on all four.
  const published: Record<string, [number, number]> = {
    "qwen3-8-max": [55.2, 35.1],
    "claude-opus-5": [48.7, 32.0],
    "grok-4-5": [47.9, 32.0],
    "gpt-5-5": [44.6, 29.9],
    "claude-opus-4-7": [40.2, 24.7],
    "claude-opus-4-8": [39.7, 22.7],
    "kimi-k3": [37.1, 17.5],
    "glm-5-2": [37.1, 13.4],
    inkling: [25.0, 11.3],
  };
  it.each(recordings)("match the published score for $m.name", ({ m, runs }) => {
    expect(runs).toHaveLength(97);
    const all = runs.flat();
    expect(Math.abs((all.filter((r) => r.ok).length / all.length) * 100 - published[m.slug][0])).toBeLessThan(0.5);
    expect(Math.abs((runs.filter((t) => t.every((r) => r.ok)).length / 97) * 100 - published[m.slug][1])).toBeLessThan(0.1);
    expect(runs.map((t) => t.map((r) => (r.ok ? "1" : "0")).join(""))).toEqual(m.marks);
  });
  it("adds up every failure once", () => {
    const failed = recordings.flatMap((r) => r.runs.flat()).filter((r) => !r.ok);
    expect(failed).toHaveLength(summary.failed);
    expect(Object.values(summary.causes).reduce((a, b) => a + b, 0)).toBe(summary.failed);
    expect(failed.filter((r) => r.handoff)).toHaveLength(summary.handed);
  });
  it("works out the next try the long way round", () => {
    // Go through every ordering of four tries and look at what follows a clean start.
    const orders = [0, 1, 2, 3]
      .flatMap((a) => [0, 1, 2, 3].flatMap((b) => [0, 1, 2, 3].flatMap((c) => [0, 1, 2, 3].map((d) => [a, b, c, d]))))
      .filter((o) => new Set(o).size === 4);
    for (const n of [1, 2, 3]) {
      let clean = 0;
      let next = 0;
      for (const m of models)
        for (const mark of m.marks)
          for (const o of orders)
            if (o.slice(0, n).every((i) => mark[i] === "1")) {
              clean++;
              if (mark[o[n]] === "1") next++;
            }
      expect(next / clean).toBeCloseTo(summary.after[n - 1], 3);
    }
  });
});

describe("the page's words", () => {
  it("explains every failure without gaps", () => {
    for (const r of recordings.flatMap((x) => x.runs.flat())) {
      // Email addresses may hold an underscore, and one agent did mistype one.
      expect(explain(r).replace(/\S+@\S+/g, "")).not.toMatch(/undefined|null|NaN|_/);
      expect(r.ok).toBe(!r.cause);
    }
  });
  it("reads values like a person would", () => {
    expect(value("amount", "150.72")).toBe("$150.72");
    expect(value("amount", "140")).toBe("$140");
    expect(value("card_design", "CLASSIC")).toBe("classic");
    expect(value("eligible", "True")).toBe("yes");
    expect(value("shipping", "nothing")).toBe("left blank");
    expect(tool("order_debit_card")).toBe("Order debit card");
  });
  it("sorts the staircase and keeps every job in one group", () => {
    for (const m of models) {
      const n = stairs(m).map((s) => wins(s.mark));
      expect([...n].sort((a, b) => b - a)).toEqual(n);
      expect(groups(m).reduce((t, g) => t + g.list.length, 0)).toBe(jobs.length);
      expect(m.marks.filter((k) => zone(k) === "every").length / 97).toBeCloseTo(m.every, 3);
    }
  });
});
