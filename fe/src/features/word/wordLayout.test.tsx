import { describe, expect, test } from "bun:test";
import { render, screen, within } from "@testing-library/react";
import { DateTime } from "effect";
import type { WordDrillStats } from "@voca/contract";
import { DrillPanel } from "./DrillPanel";

const NOW = DateTime.makeUnsafe("2026-11-18T12:00:00.000Z");

const PHONE = "(max-width: 640px)";

const stats = (overrides: Partial<Record<keyof WordDrillStats, unknown>> = {}) =>
  ({
    drill: "term_meaning",
    label: "Term → Meaning",
    maturity: "learning",
    recallNow: 0.82,
    stabilityDays: 12.4,
    difficulty: 5.6,
    reps: 14,
    lapses: 4,
    leech: false,
    isHard: false,
    accuracy: { overall: 0.78, last10: 0.9, easy: 0.84, hard: 0.61 },
    streak: 5,
    medianLatencyMs: 2100,
    attemptsToCorrect: 1.3,
    nextDue: "2026-11-21T09:00:00.000Z",
    intervalDays: 12,
    firstSeen: "2026-10-03T09:00:00.000Z",
    lastReviewed: "2026-11-18T09:04:00.000Z",
    confusedWith: [],
    history: [
      { at: "2026-11-18T09:04:00.000Z", correct: true, rating: 3, latencyMs: 1800, predictedRecall: 0.86, intervalDays: 12 },
      { at: "2026-11-14T08:12:00.000Z", correct: false, rating: 1, latencyMs: 4200, predictedRecall: 0.71, intervalDays: 1 },
      { at: "2026-11-09T19:40:00.000Z", correct: true, rating: 2, latencyMs: 6000, predictedRecall: null, intervalDays: 5 },
    ],
    ...overrides,
  }) as unknown as WordDrillStats;

const need = (ok: boolean, what: string) => {
  if (!ok) throw new Error(`not implemented: UI: ${what}`);
};

const css = (await Bun.file(new URL("../../styles/console.css", import.meta.url)).text()).replace(/\/\*[\s\S]*?\*\//g, "");

type Rule = { media: string | null; selectors: readonly string[]; body: string };

const rulesOf = (text: string, media: string | null): readonly Rule[] =>
  [...text.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, list, body]) => ({
    media,
    selectors: list!.split(",").map((entry) => entry.trim()),
    body: body!,
  }));

const mediaBlocks = [...css.matchAll(/@media\s*([^{]+)\{((?:[^{}]*\{[^{}]*\})*)\s*\}/g)];

const rules: readonly Rule[] = [
  ...rulesOf(css.replace(/@media\s*[^{]+\{(?:[^{}]*\{[^{}]*\})*\s*\}/g, ""), null),
  ...mediaBlocks.flatMap(([, query, inner]) => rulesOf(inner!, query!.trim())),
];

const declares = (media: string | null, selectors: readonly string[], property: string, values: readonly string[]) =>
  rules
    .filter((rule) => rule.media === media && rule.selectors.some((selector) => selectors.includes(selector)))
    .flatMap((rule) => rule.body.split(";"))
    .map((declaration) => declaration.split(":"))
    .filter((parts) => parts.length >= 2)
    .some(([name, ...value]) => name!.trim() === property && values.includes(value.join(":").trim()));

const effortCard = () => screen.getByRole("region", { name: "Effort" });

const historyCard = () => screen.getByRole("region", { name: "History" });

describe("Effort and fluency: every number in a row starts on the same line", () => {
  test("the strip is marked .fluency", () => {
    render(<DrillPanel stats={stats()} timezone="UTC" now={NOW} onToggleHard={() => {}} />);

    const strip = effortCard().querySelector("dl.kpis");

    need(strip?.classList.contains("fluency") === true, "the Effort and fluency strip is not a `dl.kpis.fluency`");
  });

  test("three columns aligned to the top on desktop, two on a phone", () => {
    const strip = [".fluency", ".kpis.fluency"];

    need(
      declares(null, strip, "grid-template-columns", ["repeat(3, minmax(0, 1fr))"]),
      "`.fluency` has no grid-template-columns: repeat(3, minmax(0, 1fr))",
    );
    need(declares(null, strip, "align-items", ["start"]), "`.fluency` has no align-items: start");
    need(
      declares(PHONE, strip, "grid-template-columns", ["repeat(2, minmax(0, 1fr))"]),
      `\`.fluency\` has no grid-template-columns: repeat(2, minmax(0, 1fr)) under @media ${PHONE}`,
    );
    expect(declares(null, [".kpi > dd.v"], "order", ["-1"])).toBe(true);
  });

  test("accuracy keeps its label, with N% last 10 as a second line", () => {
    render(<DrillPanel stats={stats()} timezone="UTC" now={NOW} onToggleHard={() => {}} />);

    const accuracy = within(effortCard())
      .getAllByRole("term")
      .find((term) => term.textContent?.startsWith("accuracy"));
    const second = accuracy?.querySelector(".sub");

    need(second?.textContent === "90% last 10", "the accuracy label has no `.sub` line reading \"90% last 10\"");
    expect(accuracy?.textContent).toBe("accuracy90% last 10");
    need(declares(null, [".kpi .l .sub"], "display", ["block"]), "`.kpi .l .sub` has no display: block");
  });

  test("with no last 10, the label is accuracy alone", () => {
    render(
      <DrillPanel
        stats={stats({ accuracy: { overall: 0.78, last10: null, easy: 0.84, hard: 0.61 } })}
        timezone="UTC"
        now={NOW}
        onToggleHard={() => {}}
      />,
    );

    const terms = within(effortCard()).getAllByRole("term").map((term) => term.textContent);

    expect(terms).toContain("accuracy");
  });
});

describe("Effort and fluency: four facts, one per line", () => {
  const facts = () =>
    [...effortCard().querySelectorAll(".legend")].map((line) => [
      line.firstElementChild?.textContent,
      line.lastElementChild?.textContent,
    ]);

  test("easy and hard mode accuracy, first seen and last reviewed", () => {
    render(<DrillPanel stats={stats()} timezone="UTC" now={NOW} onToggleHard={() => {}} />);

    need(facts()[0]?.[0] === "Easy mode accuracy", "the first fact is not \"Easy mode accuracy\"");
    expect(facts()).toEqual([
      ["Easy mode accuracy", "84%"],
      ["Hard mode accuracy", "61%"],
      ["First seen", "3 Oct"],
      ["Last reviewed", "18 Nov"],
    ]);
  });

  test("a mode with no answers reads No answers yet", () => {
    render(
      <DrillPanel
        stats={stats({ accuracy: { overall: 0.78, last10: 0.9, easy: 0.84, hard: null } })}
        timezone="UTC"
        now={NOW}
        onToggleHard={() => {}}
      />,
    );

    need(facts()[1]?.[0] === "Hard mode accuracy", "there is no \"Hard mode accuracy\" line");
    expect(facts()[0]).toEqual(["Easy mode accuracy", "84%"]);
    expect(facts()[1]).toEqual(["Hard mode accuracy", "No answers yet"]);
    expect(effortCard().textContent).not.toContain("—");
  });
});

describe("History on a phone: one two-line block per attempt", () => {
  const phoneRows = () => {
    const list = historyCard().querySelector("ul.hist-m");

    need(list !== null, "History has no `ul.hist-m` list for phones");

    return [...list!.querySelectorAll("li")];
  };

  test("newest first, two lines each, no column header", () => {
    render(<DrillPanel stats={stats()} timezone="UTC" now={NOW} onToggleHard={() => {}} />);

    const rows = phoneRows();
    expect(rows).toHaveLength(3);
    expect(rows.map((row) => row.children.length)).toEqual([2, 2, 2]);
    expect(rows.some((row) => row.classList.contains("head"))).toBe(false);

    const [first, second, third] = rows.map((row) => [...row.children].map((line) => line.textContent ?? ""));

    expect(first![0]).toContain("18 Nov 09:04");
    expect(first![0]).toContain("Right · Good");
    expect(first![1]).toBe("1.8s · recall 86% · next in 12d");

    expect(second![0]).toContain("14 Nov 08:12");
    expect(second![0]).toContain("Wrong · Again");
    expect(second![1]).toBe("4.2s · recall 71% · next in 1d");

    expect(third![0]).toContain("Right · Hard");
    expect(third![1]).toBe("6.0s · recall — · next in 5d");
  });

  test("the desktop table stays, with its header and six columns", () => {
    render(<DrillPanel stats={stats()} timezone="UTC" now={NOW} onToggleHard={() => {}} />);

    const rows = [...historyCard().querySelectorAll("ul.hist li")];

    expect(rows[0]?.classList.contains("head")).toBe(true);
    expect(rows.map((row) => row.children.length)).toEqual([6, 6, 6, 6]);
  });

  test("a phone shows only the blocks, a desktop only the table", () => {
    need(declares(PHONE, [".hist"], "display", ["none"]), `\`.hist\` is not display: none under @media ${PHONE}`);
    need(declares(null, [".hist-m"], "display", ["none"]), "`.hist-m` is not display: none outside the phone query");
    need(declares(PHONE, [".hist-m"], "display", ["grid", "block"]), `\`.hist-m\` is not shown under @media ${PHONE}`);
  });
});
