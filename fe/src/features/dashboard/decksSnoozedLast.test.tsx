import { describe, expect, test } from "bun:test";
import { render, screen, within } from "@testing-library/react";
import type { DeckSummary } from "@voca/contract";
import { DecksSection } from "./DecksSection";

const deck = (slug: string, title: string, dueCount: number, snoozed = false) =>
  ({
    slug,
    title,
    description: "",
    termLang: "ja",
    meaningLang: "en",
    visibility: "private",
    publishedAt: null,
    forkedFrom: null,
    forkCount: 0,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    snooze: snoozed ? { until: null } : null,
    wordCount: 400,
    dueCount,
  }) as unknown as DeckSummary;

const shown = () =>
  within(screen.getByRole("region", { name: "Decks" }))
    .getAllByRole("link")
    .filter((link) => link.classList.contains("deck-title"))
    .map((link) => link.textContent);

describe("Your decks keeps the server's order, snoozed decks last", () => {
  test("B (100 due), C (5 due), then the snoozed A (300 due)", () => {
    render(
      <DecksSection
        state={{
          kind: "loaded",
          value: [deck("DECK00000B", "B", 100), deck("DECK00000C", "C", 5), deck("DECK00000A", "A", 300, true)],
        }}
      />,
    );

    expect(shown()).toEqual(["B", "C", "A"]);
  });

  test("with 20 unsnoozed and 5 snoozed decks, no snoozed deck is shown", () => {
    const awake = Array.from({ length: 20 }, (_, i) => deck(`DECK0000${String(i).padStart(2, "0")}`, `Deck ${i}`, 40 - i));
    const asleep = Array.from({ length: 5 }, (_, i) => deck(`SNOZ0000${i}0`, `Snoozed ${i}`, 500 - i, true));

    render(<DecksSection state={{ kind: "loaded", value: [...awake, ...asleep] }} />);

    expect(shown()).toEqual(["Deck 0", "Deck 1", "Deck 2"]);
  });

  test("a snoozed deck never shows before an unsnoozed one", () => {
    render(
      <DecksSection
        state={{
          kind: "loaded",
          value: [deck("DECK00000B", "B", 2), deck("DECK00000A", "A", 300, true), deck("DECK00000C", "C", 1, true)],
        }}
      />,
    );

    expect(shown()).toEqual(["B", "A", "C"]);
  });
});
