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

const css = (await Bun.file(new URL("../../styles/console.css", import.meta.url)).text()).replace(/\/\*[\s\S]*?\*\//g, "");

const declares = (selector: string, property: string, values: readonly string[]) =>
  [...css.replace(/@media\s*[^{]+\{(?:[^{}]*\{[^{}]*\})*\s*\}/g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, list]) => list!.split(",").some((entry) => entry.trim() === selector))
    .flatMap(([, , body]) => body!.split(";"))
    .map((declaration) => declaration.split(":"))
    .filter((parts) => parts.length >= 2)
    .some(([name, ...value]) => name!.trim() === property && values.includes(value.join(":").trim()));

const hint = () => screen.getByRole("note");

const text = () => hint().querySelector(".txt") as HTMLElement;

const paragraphs = () => [...text().querySelectorAll(":scope > p")].map((line) => line.textContent);

const lines = () => within(text()).queryAllByRole("listitem").map((item) => item.textContent);

describe("one deck with a backlog", () => {
  test("one sentence with the snooze tip, the title a bold link to its deck", () => {
    render(<BacklogHint decks={[deck("DECK000001", "Japanese N4", 84)]} sessionSize={20} />);

    const link = within(hint()).getByRole("link", { name: "Japanese N4" });

    expect(link.getAttribute("href")).toBe("/app/decks/DECK000001");
    expect(link.querySelector("b")?.textContent).toBe("Japanese N4");
    expect(paragraphs()).toEqual(["Japanese N4 has 84 words due. You can snooze a deck from its page."]);
    expect(within(hint()).queryAllByRole("listitem")).toHaveLength(0);
    expect(within(hint()).queryAllByRole("button")).toHaveLength(0);
  });

  test("the info icon sits before the text", () => {
    render(<BacklogHint decks={[deck("DECK000001", "Japanese N4", 84)]} sessionSize={20} />);

    expect(hint().classList.contains("alert")).toBe(true);
    expect(hint().classList.contains("alert-info")).toBe(true);
    expect(hint().firstElementChild?.tagName.toLowerCase()).toBe("svg");
    expect(hint().firstElementChild?.nextElementSibling).toBe(text());
  });
});

describe("several decks with a backlog", () => {
  test("one hint: a lead line, a bulleted list by due count, then the snooze tip", () => {
    render(
      <BacklogHint
        decks={[deck("DECK000001", "Japanese N4", 84), deck("DECK000002", "DAY 7 N3", 112), deck("DECK000003", "Korean", 84)]}
        sessionSize={10}
      />,
    );

    expect(screen.getAllByRole("note")).toHaveLength(1);
    expect(paragraphs()).toEqual(["3 decks have a lot of words due:", "You can snooze a deck from its page."]);
    expect(lines()).toEqual(["DAY 7 N3 · 112 words due", "Japanese N4 · 84 words due", "Korean · 84 words due"]);
    expect(within(hint()).queryAllByRole("button")).toHaveLength(0);
  });

  test("each deck title is a bold link to that deck's page", () => {
    render(<BacklogHint decks={[deck("DECK000001", "Japanese N4", 84), deck("DECK000002", "DAY 7 N3", 112)]} sessionSize={10} />);

    const links = within(hint()).getAllByRole("link");

    expect(links.map((link) => [link.querySelector("b")?.textContent, link.getAttribute("href")])).toEqual([
      ["DAY 7 N3", "/app/decks/DECK000002"],
      ["Japanese N4", "/app/decks/DECK000001"],
    ]);
  });

  test("8 decks: the lead counts all 8, the list shows the top 5, then and 3 more decks links to My decks", () => {
    render(<BacklogHint decks={many(8)} sessionSize={10} />);

    expect(paragraphs()).toEqual(["8 decks have a lot of words due:", "and 3 more decks", "You can snooze a deck from its page."]);
    expect(lines()).toEqual([
      "Deck 8 · 107 words due",
      "Deck 7 · 106 words due",
      "Deck 6 · 105 words due",
      "Deck 5 · 104 words due",
      "Deck 4 · 103 words due",
    ]);
    expect(within(hint()).getByRole("link", { name: "and 3 more decks" }).getAttribute("href")).toBe("/app/decks");
  });

  test("6 decks end with and 1 more deck", () => {
    render(<BacklogHint decks={many(6)} sessionSize={10} />);

    expect(lines()).toHaveLength(5);
    expect(paragraphs()[1]).toBe("and 1 more deck");
  });

  test("5 decks list all of them, with no more line", () => {
    render(<BacklogHint decks={many(5)} sessionSize={10} />);

    expect(lines()).toHaveLength(5);
    expect(hint().textContent).not.toContain("more deck");
  });
});

describe("the hint is one column of text at every width", () => {
  test("the text stacks its lines beside the icon, with a bulleted list", () => {
    expect(declares(".backlog .txt", "display", ["grid"])).toBe(true);
    expect(declares(".backlog .txt", "min-width", ["0"])).toBe(true);
    expect(declares(".backlog ul", "padding-left", ["18px"])).toBe(true);
    expect(declares(".backlog ul", "list-style", ["disc"])).toBe(true);
    expect(declares(".backlog a", "text-decoration", ["underline"])).toBe(true);
  });

  test("a 60-character deck title shows in full and wraps", () => {
    const title = "A".repeat(60);
    render(<BacklogHint decks={[deck("DECK000001", title, 84), deck("DECK000002", "Korean", 90)]} sessionSize={10} />);

    expect(hint().textContent).toContain(title);
    expect(declares(".backlog .txt", "overflow-wrap", ["anywhere"])).toBe(true);
    for (const selector of [".backlog", ".backlog .txt", ".backlog li", ".backlog a"]) {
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
