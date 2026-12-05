import { afterEach, describe, expect, mock, spyOn, test } from "bun:test";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Effect, Result } from "effect";
import type { Word, WordDrillStats } from "@voca/contract";
import type { ApiClient } from "../../lib/api";
import { session } from "../../lib/appSession";
import { WordDetailsModal } from "./WordDetailsModal";

const WORD = {
  slug: "WRD000000001",
  term: "食べる",
  reading: "たべる",
  meaning: "to eat",
  example: null,
  notes: null,
  createdAt: "2026-11-01T00:00:00.000Z",
} as unknown as Word;

const drill = (overrides: Partial<Record<keyof WordDrillStats, unknown>>) =>
  ({
    drill: "term_meaning",
    label: "Term → meaning",
    maturity: "learning",
    recallNow: 0.82,
    stabilityDays: 4.2,
    difficulty: 5.1,
    reps: 6,
    lapses: 1,
    leech: false,
    isHard: false,
    accuracy: { overall: 0.83, last10: 0.8, easy: 0.9, hard: null },
    streak: 3,
    medianLatencyMs: 2400,
    attemptsToCorrect: 1.2,
    nextDue: "2026-11-25T04:00:00.000Z",
    intervalDays: 4,
    firstSeen: "2026-11-10T04:00:00.000Z",
    lastReviewed: "2026-11-21T04:00:00.000Z",
    confusedWith: [],
    history: [],
    ...overrides,
  }) as unknown as WordDrillStats;

const STUDIED = drill({});

const UNSTUDIED = drill({
  drill: "meaning_term",
  label: "Meaning → term",
  maturity: "new",
  recallNow: null,
  stabilityDays: null,
  reps: 0,
  lapses: 0,
  accuracy: { overall: null, last10: null, easy: null, hard: null },
});

const answering = (drills: readonly WordDrillStats[]) => {
  const client = { insight: { wordStats: () => Effect.succeed({ word: WORD, drills }) } };

  return spyOn(session, "call").mockImplementation(async (f) =>
    Result.succeed(await Effect.runPromise(f(client as unknown as ApiClient))),
  );
};

afterEach(() => {
  mock.restore();
});

const need = (ok: boolean, what: string) => {
  if (!ok) throw new Error(`not implemented: UI: ${what}`);
};

const openModal = () => render(<WordDetailsModal word={WORD} termLang="ja" meaningLang="en" own={{ deckSlug: "DECK000001" }} onClose={() => {}} />);

const modal = () => screen.getByRole("dialog", { name: "食べる" });

const statsHeading = () => {
  const heading = within(modal()).queryByRole("heading", { name: "Word stats" });

  need(heading !== null, "no \"Word stats\" heading");

  return heading!;
};

const row = (label: RegExp) => within(modal()).findByRole("button", { name: label });

const fill = (control: HTMLElement) => {
  const bar = control.querySelector(".bar > i") as HTMLElement | null;

  need(bar !== null, "the row has no `.bar > i` fill");

  return bar!.style.width;
};

describe("the word modal's stats on the Learner's own deck", () => {
  test("a divider and the Word stats heading sit between the content and the directions", async () => {
    answering([STUDIED, UNSTUDIED]);
    openModal();

    await row(/Term → meaning/);

    const heading = statsHeading();
    const divider = modal().querySelector("hr");

    need(divider !== null, "no divider (`hr`) before the stats");
    expect(divider!.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(modal().textContent!.indexOf("to eat")).toBeLessThan(modal().textContent!.indexOf("Word stats"));
  });

  test("a folded row shows its label, stage badge, a bar filled to recall now and the percentage", async () => {
    answering([STUDIED, UNSTUDIED]);
    openModal();

    const studied = await row(/Term → meaning/);

    expect(studied.getAttribute("aria-expanded")).toBe("false");
    need(studied.querySelector(".badge")?.textContent === "Learning", "the row has no stage badge reading \"Learning\"");
    expect(fill(studied)).toBe("82%");
    expect(studied.textContent).toContain("82%");

    const unstudied = await row(/Meaning → term/);

    expect(unstudied.querySelector(".badge")?.textContent).toBe("New");
    expect(fill(unstudied)).toBe("0%");
    expect(unstudied.textContent).toContain("—");
  });

  test("the rows sit in one list under the heading", async () => {
    answering([STUDIED, UNSTUDIED]);
    openModal();

    const studied = await row(/Term → meaning/);
    const list = studied.closest("ul");

    need(list !== null && list.classList.contains("wstats"), "the rows are not in a `ul.wstats`");
    expect(within(list!).getAllByRole("listitem")).toHaveLength(2);
  });

  test("a direction not studied yet unfolds to its note", async () => {
    const user = userEvent.setup();
    answering([STUDIED, UNSTUDIED]);
    openModal();

    const unstudied = await row(/Meaning → term/);
    await user.click(unstudied);

    expect(unstudied.getAttribute("aria-expanded")).toBe("true");
    need(
      modal().textContent!.includes("Not studied yet. It shows here after its first review."),
      "an unstudied direction does not unfold to \"Not studied yet. It shows here after its first review.\"",
    );
  });

  test("several rows can be open at once", async () => {
    const user = userEvent.setup();
    answering([STUDIED, UNSTUDIED]);
    openModal();

    const studied = await row(/Term → meaning/);
    const unstudied = await row(/Meaning → term/);
    await user.click(studied);
    await user.click(unstudied);

    expect(studied.getAttribute("aria-expanded")).toBe("true");
    expect(unstudied.getAttribute("aria-expanded")).toBe("true");
    expect(modal().textContent).toContain("stability");
    need(modal().textContent!.includes("Not studied yet."), "an unstudied direction has no note when opened");
  });

  test("while the metrics load, placeholder rows sit under the heading", () => {
    spyOn(session, "call").mockImplementation(() => new Promise(() => {}));
    openModal();

    statsHeading();
    expect(within(modal()).getByRole("status")).toBeDefined();
  });

  test("when the metrics fail, the heading stays with the error under it", async () => {
    spyOn(session, "call").mockImplementation(async () => Result.fail(new Error("down")));
    openModal();

    await within(modal()).findByText(/could not be loaded/);

    statsHeading();
    expect(modal().textContent).toContain("The word’s metrics could not be loaded.");
  });
});

describe("the word modal in a Community preview", () => {
  test("shows no divider and no Word stats heading", () => {
    const spy = spyOn(session, "call").mockImplementation(() => Promise.reject(new Error("a preview calls no API")));
    render(<WordDetailsModal word={WORD} termLang="ja" meaningLang="en" onClose={() => {}} />);

    expect(within(modal()).queryByRole("heading", { name: "Word stats" })).toBeNull();
    expect(modal().querySelector("hr")).toBeNull();
    expect(spy).not.toHaveBeenCalled();
  });
});
