import { describe, expect, test } from "bun:test";
import { render, screen, within } from "@testing-library/react";
import type { DeckSummary } from "@voca/contract";
import { BacklogHint } from "./BacklogHint";

const deck = (slug: string, title: string, dueCount: number) =>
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
    snooze: null,
    wordCount: 400,
    dueCount,
  }) as unknown as DeckSummary;

const many = (count: number) =>
  Array.from({ length: count }, (_, index) => deck(`DECK00000${index + 1}`, `Deck ${index + 1}`, 100 + index));

const need = (ok: boolean, what: string) => {
  if (!ok) throw new Error(`not implemented: UI: ${what}`);
};

const css = (await Bun.file(new URL("../../styles/console.css", import.meta.url)).text()).replace(/\/\*[\s\S]*?\*\//g, "");

const declares = (selector: string, property: string, values: readonly string[]) =>
  [...css.replace(/@media\s*[^{]+\{(?:[^{}]*\{[^{}]*\})*\s*\}/g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, list]) => list!.split(",").some((entry) => entry.trim() === selector))
    .flatMap(([, , body]) => body!.split(";"))
    .map((declaration) => declaration.split(":"))
    .filter((parts) => parts.length >= 2)
    .some(([name, ...value]) => name!.trim() === property && values.includes(value.join(":").trim()));

const hint = () => screen.getByRole("note");

const lines = () => {
  const items = within(hint()).queryAllByRole("listitem");

  need(items.length > 0, "the hint lists no deck as a list item");

  return items.map((item) => item.textContent);
};

describe("one deck with a backlog", () => {
  test("names the deck, links it to its page, and puts the snooze tip on its own line", () => {
    render(<BacklogHint decks={[deck("DECK000001", "Japanese N4", 84)]} sessionSize={20} />);

    const link = within(hint()).queryByRole("link", { name: "Japanese N4" });

    need(link !== null, "the deck title is not a link");
    expect(link?.getAttribute("href")).toBe("/app/decks/DECK000001");
    expect(hint().textContent).toContain("Japanese N4 has 84 words due.");
    expect(hint().lastElementChild?.textContent).toBe("You can snooze a deck from its page.");
    expect(within(hint()).queryAllByRole("button")).toHaveLength(0);
  });
});

describe("several decks with a backlog", () => {
  test("one hint: a lead line, one deck per line by due count, then the snooze tip", () => {
    render(
      <BacklogHint
        decks={[deck("DECK000001", "Japanese N4", 84), deck("DECK000002", "DAY 7 N3", 112), deck("DECK000003", "Korean", 84)]}
        sessionSize={10}
      />,
    );

    expect(screen.getAllByRole("note")).toHaveLength(1);
    need(hint().firstElementChild?.textContent === "3 decks have a lot of words due:", "no lead line \"3 decks have a lot of words due:\"");
    expect(lines()).toEqual(["DAY 7 N3 · 112 words due", "Japanese N4 · 84 words due", "Korean · 84 words due"]);
    expect(hint().lastElementChild?.textContent).toBe("You can snooze a deck from its page.");
    expect(within(hint()).queryAllByRole("button")).toHaveLength(0);
  });

  test("each deck title opens that deck's page", () => {
    render(<BacklogHint decks={[deck("DECK000001", "Japanese N4", 84), deck("DECK000002", "DAY 7 N3", 112)]} sessionSize={10} />);

    const links = within(hint()).queryAllByRole("link");

    need(links.length === 2, "the deck titles are not links");
    expect(links.map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["DAY 7 N3", "/app/decks/DECK000002"],
      ["Japanese N4", "/app/decks/DECK000001"],
    ]);
  });

  test("8 decks: the lead counts all 8, lists the top 5, and ends with and 3 more decks linking to My decks", () => {
    render(<BacklogHint decks={many(8)} sessionSize={10} />);

    need(hint().firstElementChild?.textContent === "8 decks have a lot of words due:", "no lead line \"8 decks have a lot of words due:\"");
    expect(lines()).toEqual([
      "Deck 8 · 107 words due",
      "Deck 7 · 106 words due",
      "Deck 6 · 105 words due",
      "Deck 5 · 104 words due",
      "Deck 4 · 103 words due",
      "and 3 more decks",
    ]);
    expect(within(hint()).getByRole("link", { name: "and 3 more decks" }).getAttribute("href")).toBe("/app/decks");
  });

  test("6 decks end with and 1 more deck", () => {
    render(<BacklogHint decks={many(6)} sessionSize={10} />);

    expect(lines().at(-1)).toBe("and 1 more deck");
    expect(lines()).toHaveLength(6);
  });

  test("5 decks list all of them, with no more line", () => {
    render(<BacklogHint decks={many(5)} sessionSize={10} />);

    expect(lines()).toHaveLength(5);
    expect(hint().textContent).not.toContain("more deck");
  });
});

describe("the hint is one column of text at every width", () => {
  test("the hint is a .backlog that stacks its lines, with a list flush to its left edge", () => {
    render(<BacklogHint decks={many(2)} sessionSize={10} />);

    need(hint().classList.contains("backlog"), "the hint has no `.backlog` class");
    need(
      declares(".backlog", "display", ["grid", "block"]) || declares(".backlog", "flex-direction", ["column"]),
      "`.backlog` does not stack its lines (display: grid or block, or flex-direction: column)",
    );
    need(declares(".backlog ul", "padding", ["0"]), "`.backlog ul` has no padding: 0");
    need(declares(".backlog ul", "list-style", ["none"]), "`.backlog ul` has no list-style: none");
  });

  test("a 60-character deck title shows in full and wraps", () => {
    const title = "A".repeat(60);
    render(<BacklogHint decks={[deck("DECK000001", title, 84), deck("DECK000002", "Korean", 90)]} sessionSize={10} />);

    expect(hint().textContent).toContain(title);
    need(declares(".backlog", "overflow-wrap", ["anywhere"]), "`.backlog` has no overflow-wrap: anywhere");
    for (const selector of [".backlog", ".backlog li", ".backlog a"]) {
      expect(declares(selector, "text-overflow", ["ellipsis"])).toBe(false);
      expect(declares(selector, "overflow", ["hidden"])).toBe(false);
      expect(declares(selector, "white-space", ["nowrap"])).toBe(false);
    }
  });

  test("no deck with a backlog shows nothing", () => {
    const { container } = render(<BacklogHint decks={[deck("DECK000001", "Japanese N4", 60)]} sessionSize={20} />);

    expect(container.textContent).toBe("");
  });
});
