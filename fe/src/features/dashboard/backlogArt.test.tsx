import { describe, expect, test } from "bun:test";
import { render, screen } from "@testing-library/react";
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

const oneDeck = [deck("DECK000001", "Japanese N4", 84)];

const twoDecks = [deck("DECK000001", "DAY 7 N3", 112), deck("DECK000002", "DAY 8 N3", 112)];

const css = (await Bun.file(new URL("../../styles/console.css", import.meta.url)).text()).replace(/\/\*[\s\S]*?\*\//g, "");

type Block = { readonly prelude: string; readonly body: string };

const topLevelBlocks = (source: string): Block[] => {
  const blocks: Block[] = [];
  let depth = 0;
  let start = 0;
  let open = 0;

  for (let index = 0; index < source.length; index++) {
    const char = source[index];

    if (char === "{") {
      if (depth === 0) open = index;
      depth++;
    }

    if (char === "}") {
      depth--;

      if (depth === 0) {
        blocks.push({ prelude: source.slice(start, open).trim(), body: source.slice(open + 1, index) });
        start = index + 1;
      }
    }
  }

  return blocks;
};

const normalizeMedia = (prelude: string) => prelude.replace(/\s+/g, " ").replace(/\(\s*/g, "(").replace(/\s*\)/g, ")").replace(/\s*:\s*/g, ": ");

const rulesOf = (media: string | null): Block[] =>
  media === null
    ? topLevelBlocks(css).filter((block) => !block.prelude.startsWith("@"))
    : topLevelBlocks(css)
        .filter((block) => normalizeMedia(block.prelude) === `@media ${media}`)
        .flatMap((block) => topLevelBlocks(block.body));

const declarationsOf = (rules: Block[], selector: string): Map<string, string> =>
  new Map(
    rules
      .filter((rule) => rule.prelude.split(",").some((entry) => entry.trim().replace(/\s+/g, " ") === selector))
      .flatMap((rule) => rule.body.split(";"))
      .map((declaration) => declaration.split(":"))
      .filter((parts) => parts.length >= 2)
      .map(([name, ...value]) => [name!.trim(), value.join(":").trim()] as const),
  );

const anywhere = (selector: string, property: string): string[] =>
  topLevelBlocks(css)
    .flatMap((block) => (block.prelude.startsWith("@") ? topLevelBlocks(block.body) : [block]))
    .filter((rule) => rule.prelude.split(",").some((entry) => entry.trim().replace(/\s+/g, " ") === selector))
    .flatMap((rule) => rule.body.split(";"))
    .map((declaration) => declaration.split(":"))
    .filter((parts) => parts.length >= 2 && parts[0]!.trim() === property)
    .map(([, ...value]) => value.join(":").trim());

const LARGE = "(min-width: 1024px)";

const hint = () => screen.getByRole("note");

const art = () => hint().querySelector(":scope > .art") as HTMLElement | null;

const svg = () => art()!.querySelector("svg") as SVGSVGElement;

const shapes = (selector: string) => [...svg().querySelectorAll(selector)];

describe("the backlog hint's illustration", () => {
  test.each([
    ["one deck", oneDeck, 10],
    ["several decks", twoDecks, 10],
  ] as const)("with %s, it is the last thing in the hint, after the text", (_, decks, size) => {
    render(<BacklogHint decks={decks} sessionSize={size} />);

    expect(art()).not.toBeNull();
    expect(hint().lastElementChild).toBe(art());
    expect(art()!.previousElementSibling?.classList.contains("txt")).toBe(true);
    expect(hint().firstElementChild?.nextElementSibling?.classList.contains("txt")).toBe(true);
  });

  test("is hidden from screen readers and holds nothing to click or focus", () => {
    render(<BacklogHint decks={twoDecks} sessionSize={10} />);

    expect(art()!.getAttribute("aria-hidden")).toBe("true");
    expect(svg().getAttribute("aria-hidden")).toBe("true");
    expect(svg().getAttribute("focusable")).toBe("false");
    expect(art()!.querySelectorAll("a, button, input, select, textarea, [tabindex], [href], [onclick]")).toHaveLength(0);
    expect(art()!.textContent).toBe("");
  });

  test("is one fixed picture, anchored to the bottom-right and scaled to cover the box", () => {
    render(<BacklogHint decks={oneDeck} sessionSize={10} />);

    expect(svg().getAttribute("viewBox")).toBe("0 0 640 152");
    expect(svg().getAttribute("preserveAspectRatio")).toBe("xMaxYMax slice");
  });

  test("draws the Voca mark, three outlined cards, one tinted card and four dots", () => {
    render(<BacklogHint decks={oneDeck} sessionSize={10} />);

    const mark = shapes("g[transform='translate(490 -14) scale(3)']");
    expect(mark).toHaveLength(1);
    expect(mark[0]!.querySelectorAll(":scope > rect")).toHaveLength(2);
    expect(mark[0]!.querySelectorAll(":scope > path")).toHaveLength(1);

    const outlined = shapes("g[fill='none'] > rect");
    expect(outlined).toHaveLength(3);

    const tinted = shapes("g[mask] > rect");
    expect(tinted).toHaveLength(1);
    expect(tinted[0]!.getAttribute("fill")).toBe("#002f43");
    expect(Number(tinted[0]!.getAttribute("fill-opacity"))).toBe(0.07);

    expect(shapes("circle")).toHaveLength(4);
  });

  test("fades in from the text side", () => {
    render(<BacklogHint decks={oneDeck} sessionSize={10} />);

    const stops = shapes("linearGradient stop");
    expect(stops.map((stop) => [Number(stop.getAttribute("offset")), Number(stop.getAttribute("stop-opacity") ?? "1")])).toEqual([
      [0, 0],
      [0.35, 1],
    ]);

    const group = shapes("g[mask]")[0]!;
    const maskId = svg().querySelector("mask")!.getAttribute("id");
    expect(group.getAttribute("mask")).toBe(`url(#${maskId})`);
  });

  test("uses only the hint's navy at low opacity: no lime, no other colour, no text, no motion", () => {
    render(<BacklogHint decks={oneDeck} sessionSize={10} />);

    const colours = new Set(
      [...svg().querySelectorAll("*")]
        .flatMap((element) => [element.getAttribute("fill"), element.getAttribute("stroke"), element.getAttribute("stop-color")])
        .filter((colour): colour is string => colour !== null && colour !== "none" && !colour.startsWith("url(")),
    );
    expect([...colours].sort()).toEqual(["#002f43", "#e6eef1", "#fff"]);

    const opacities = [...svg().querySelectorAll("[fill='#002f43'], [stroke='#002f43']")].map((element) =>
      Number(element.getAttribute("fill-opacity") ?? element.getAttribute("stroke-opacity") ?? "1"),
    );
    expect(opacities.length).toBeGreaterThan(0);
    expect(opacities.every((opacity) => opacity <= 0.2)).toBe(true);

    expect(svg().querySelectorAll("text, animate, animateTransform, animateMotion, set, image, foreignObject")).toHaveLength(0);
  });
});

describe("the illustration shows only on screens 1024 px wide and wider", () => {
  test("narrower, the art is not displayed and the box has no minimum height", () => {
    render(<BacklogHint decks={oneDeck} sessionSize={10} />);

    expect(art()).not.toBeNull();
    expect(declarationsOf(rulesOf(null), ".backlog .art").get("display")).toBe("none");
    expect(declarationsOf(rulesOf(null), ".backlog").has("min-height")).toBe(false);
  });

  test("from 1024 px, the art fills the space right of the text, bleeding to the box's right and bottom edges", () => {
    render(<BacklogHint decks={oneDeck} sessionSize={10} />);

    const large = declarationsOf(rulesOf(LARGE), ".backlog .art");
    expect(large.get("display")).toBe("block");
    expect(large.get("flex")).toBe("1 1 0");
    expect(large.get("min-width")).toBe("0");
    expect(large.get("align-self")).toBe("stretch");
    expect(large.get("margin")).toBe("-12px -14px -12px 0");

    const picture = declarationsOf(rulesOf(null), ".backlog .art svg");
    expect(picture.get("display")).toBe("block");
    expect(picture.get("width")).toBe("100%");
    expect(picture.get("height")).toBe("100%");
  });

  test("from 1024 px, the box is at least 128 px tall, crops the art, and the text keeps its column", () => {
    render(<BacklogHint decks={oneDeck} sessionSize={10} />);

    const box = declarationsOf(rulesOf(LARGE), ".backlog");
    expect(box.get("min-height")).toBe("128px");
    expect(box.get("overflow")).toBe("hidden");

    const text = declarationsOf(rulesOf(LARGE), ".backlog .txt");
    expect(text.get("flex")).toBe("0 1 auto");
    expect(text.get("max-width")).toBe("420px");
  });

  test("the art never sits on top of the text and never moves", () => {
    render(<BacklogHint decks={oneDeck} sessionSize={10} />);

    for (const selector of [".backlog .art", ".backlog .art svg"]) {
      expect(anywhere(selector, "position")).toEqual([]);
      expect(anywhere(selector, "animation")).toEqual([]);
      expect(anywhere(selector, "transition")).toEqual([]);
      expect(anywhere(selector, "z-index")).toEqual([]);
    }
    expect(anywhere(".backlog .art", "display").sort()).toEqual(["block", "none"]);
  });
});
