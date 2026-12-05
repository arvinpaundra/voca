import { describe, expect, mock, test } from "bun:test";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { Drill } from "@voca/contract";
import { SessionWords, type SessionWordItem } from "./SessionWords";
import { toggledHard, withCard } from "./sessionCards";

const DIRECTION: Record<Drill, string> = {
  term_meaning: "Word → Meaning",
  meaning_term: "Meaning → Word",
  term_reading: "Word → Kana",
  reading_term: "Kana → Word",
};

const card = (
  wordSlug: string,
  term: string,
  meaning: string,
  drill: Drill,
  extra: Partial<SessionWordItem> = {},
): SessionWordItem => ({
  wordSlug,
  drill,
  direction: DIRECTION[drill],
  term,
  meaning,
  lang: "ja",
  correct: true,
  leech: false,
  hard: false,
  ...extra,
});

const nomuMeaning = card("NOMU", "飲む", "to drink", "term_meaning", { correct: false, leech: true });
const taberuMeaning = card("TABERU", "食べる", "to eat", "term_meaning");
const ikuWord = card("IKU", "行く", "to go", "meaning_term", { correct: false, hard: true });
const taberuWord = card("TABERU", "食べる", "to eat", "meaning_term");
const nomuWord = card("NOMU", "飲む", "to drink", "meaning_term");

const sessionCards = [nomuMeaning, taberuMeaning, ikuWord, taberuWord, nomuWord];

describe("the cards of a finished session", () => {
  test("one row per card, in the order first asked: the same word in a second drill gets its own row", () => {
    const rows = [taberuMeaning, nomuMeaning, taberuWord].reduce(withCard, []);

    expect(rows).toEqual([taberuMeaning, nomuMeaning, taberuWord]);
  });

  test("a retry of a card keeps the row of its first attempt", () => {
    const retried = { ...taberuWord, correct: true };

    const rows = [taberuWord, taberuMeaning, retried].reduce(withCard, []);

    expect(rows).toEqual([taberuWord, taberuMeaning]);
  });

  test("marking one card hard leaves the same word's other card as it was", () => {
    const marked = toggledHard(sessionCards, taberuWord);

    expect(marked).toEqual([nomuMeaning, taberuMeaning, ikuWord, { ...taberuWord, hard: true }, nomuWord]);
  });

  test("unmarking a hard card clears only that card", () => {
    const unmarked = toggledHard(sessionCards, ikuWord);

    expect(unmarked).toEqual([nomuMeaning, taberuMeaning, { ...ikuWord, hard: false }, taberuWord, nomuWord]);
  });
});

describe("SessionWords", () => {
  test("Cards in this session: one row per card with its direction under the meaning, and no drill list", () => {
    render(<SessionWords items={sessionCards} onToggleHard={() => {}} />);

    const list = screen.getByRole("region", { name: "Cards in this session" });
    const heading = within(list).getByRole("heading", { level: 2 });

    expect(heading.textContent).toBe("Cards in this session");
    expect(list.querySelector(".card-head")?.textContent).toBe("Cards in this session");

    const rows = [...list.querySelectorAll("li")];

    expect(rows.map((row) => row.querySelector(".w-term")?.textContent)).toEqual([
      "飲む",
      "食べる",
      "行く",
      "食べる",
      "飲む",
    ]);
    expect(rows.map((row) => row.querySelector(".w-body .w-meaning")?.textContent)).toEqual([
      "to drink",
      "to eat",
      "to go",
      "to eat",
      "to drink",
    ]);
    expect(rows.map((row) => row.querySelector(".w-body .w-deck")?.textContent)).toEqual([
      "Word → Meaning",
      "Word → Meaning",
      "Meaning → Word",
      "Meaning → Word",
      "Meaning → Word",
    ]);
  });

  test("Mark hard on the second 食べる row hands over that row's card", async () => {
    const onToggleHard = mock((_item: SessionWordItem) => {});
    render(<SessionWords items={sessionCards} onToggleHard={onToggleHard} />);

    const list = screen.getByRole("region", { name: "Cards in this session" });

    expect(within(list).getByRole("heading", { level: 2 }).textContent).toBe("Cards in this session");

    const rows = [...list.querySelectorAll("li")];

    await userEvent.click(within(rows[3]!).getByRole("button", { name: "Mark 食べる hard" }));

    expect(onToggleHard).toHaveBeenCalledTimes(1);
    expect(onToggleHard.mock.calls[0]![0]).toEqual(taberuWord);
  });
});
