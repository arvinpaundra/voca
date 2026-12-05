import { describe, expect, mock, spyOn, test } from "bun:test";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Effect } from "effect";
import { wordLabels } from "@voca/contract";
import type { DeckDetail, DeckSlug, Word, WordWithCards } from "@voca/contract";
import type { ReactNode } from "react";
import type { ApiClient } from "../lib/api";
import { session } from "../lib/appSession";
import { CsvImportModal } from "./deck/CsvImportModal";
import { DeckView } from "./deck/DeckView";
import { DeleteWordModal } from "./deck/DeleteWordModal";
import { WordDetailsModal } from "./deck/WordDetailsModal";
import { WordModal } from "./deck/WordModal";
import { DeckModal } from "./decks/DeckModal";
import { DeleteDeckModal } from "./decks/DeleteDeckModal";
import { DeleteDecksModal } from "./decks/DeleteDecksModal";
import { ImportDecksModal } from "./decks/ImportDecksModal";
import { SnoozeModal } from "./decks/SnoozeModal";
import { DangerZoneSection } from "./settings/DangerZoneSection";

type User = ReturnType<typeof userEvent.setup>;

type Answer = (request: any) => Effect.Effect<unknown, unknown>;

const need = (ok: boolean, what: string) => {
  if (!ok) throw new Error(`not implemented: MC: ${what}`);
};

const DECK = "DECK000003";

const deck = {
  slug: DECK,
  title: "Japanese N4 verbs",
  description: "Verbs from the JLPT N4 list.",
  termLang: "ja",
  meaningLang: "en",
  visibility: "private",
  publishedAt: null,
  forkedFrom: null,
  forkCount: 0,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  snooze: null,
  wordCount: 1,
  dueCount: 0,
} as unknown as DeckDetail;

const EAT = {
  slug: "WRD000000001",
  term: "食べる",
  reading: "たべる",
  meaning: "to eat",
  example: null,
  notes: null,
  createdAt: "2026-11-01T00:00:00.000Z",
} as unknown as Word;

const listedEat = { ...EAT, cards: [] } as unknown as WordWithCards;

const labels = wordLabels("ja");

const fakeApi = (answers: Record<string, Answer> = {}) => {
  const calls: string[] = [];

  const client = new Proxy(
    {},
    {
      get: (_, group: string) =>
        new Proxy(
          {},
          {
            get: (__, endpoint: string) => (request: unknown) => {
              const name = `${group}.${endpoint}`;
              calls.push(name);

              return answers[name]?.(request) ?? Effect.never;
            },
          },
        ),
    },
  );

  spyOn(session, "call").mockImplementation((f) =>
    Effect.runPromise(Effect.result(f(client as unknown as ApiClient) as Effect.Effect<unknown, unknown>)) as never,
  );

  return { calls };
};

const csv = (content: string, name = "words.csv") => new File([content], name, { type: "text/csv" });

const dialog = () => screen.queryByRole("dialog", { hidden: true });

const prompt = () => screen.queryByRole("alertdialog", { name: "Discard changes?" });

const clickOutside = (user: User, element: HTMLElement) => user.click(element);

const modals: ReadonlyArray<{ name: string; element: (onClose: () => void) => ReactNode }> = [
  {
    name: "word details",
    element: (onClose) => <WordDetailsModal word={EAT} termLang="ja" meaningLang="en" onClose={onClose} />,
  },
  {
    name: "add words",
    element: (onClose) => <WordModal open deck={deck} labels={labels} onClose={onClose} onSaved={() => {}} />,
  },
  {
    name: "edit word",
    element: (onClose) => (
      <WordModal open deck={deck} labels={labels} word={listedEat} onClose={onClose} onSaved={() => {}} />
    ),
  },
  {
    name: "delete word",
    element: (onClose) => <DeleteWordModal word={listedEat} onClose={onClose} onDeleted={() => {}} />,
  },
  {
    name: "Import CSV",
    element: (onClose) => <CsvImportModal open deckSlug={deck.slug} onClose={onClose} onImported={() => {}} />,
  },
  {
    name: "new deck",
    element: (onClose) => <DeckModal open onClose={onClose} onSaved={() => {}} />,
  },
  {
    name: "edit deck",
    element: (onClose) => <DeckModal open deck={deck} onClose={onClose} onSaved={() => {}} />,
  },
  {
    name: "delete deck",
    element: (onClose) => <DeleteDeckModal deck={deck} onClose={onClose} onDeleted={() => {}} />,
  },
  {
    name: "delete decks",
    element: (onClose) => (
      <DeleteDecksModal deckSlugs={[deck.slug as DeckSlug]} onClose={onClose} onDeleted={() => {}} />
    ),
  },
  {
    name: "Import decks",
    element: (onClose) => <ImportDecksModal open onClose={onClose} />,
  },
  {
    name: "snooze",
    element: (onClose) => <SnoozeModal open count={1} onSnooze={() => {}} onClose={onClose} />,
  },
];

describe("every modal closes on a click outside it", () => {
  for (const modal of modals) {
    test(`${modal.name}, unchanged, closes at once and changes no data`, async () => {
      const user = userEvent.setup();
      const { calls } = fakeApi();
      const onClose = mock(() => {});
      render(modal.element(onClose));

      const before = [...calls];
      await clickOutside(user, dialog()!);

      need(onClose.mock.calls.length > 0, `${modal.name} does not close on a click outside it`);
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(prompt()).toBeNull();
      expect(calls).toEqual(before);
    });
  }

  test("delete account closes at once and deletes nothing", async () => {
    const user = userEvent.setup();
    const { calls } = fakeApi();
    render(<DangerZoneSection email="mika@example.com" />);

    await user.click(screen.getByRole("button", { name: "Delete account" }));
    await user.type(screen.getByLabelText(/to confirm/), "mika@example.com");
    await clickOutside(user, screen.getByRole("dialog", { name: "Delete your account?" }));

    expect(screen.queryByRole("dialog", { name: "Delete your account?" })).toBeNull();
    expect(prompt()).toBeNull();
    expect(calls).toEqual([]);
  });
});

const changes: ReadonlyArray<{
  name: string;
  element: (onClose: () => void) => ReactNode;
  change: (user: User) => Promise<void>;
}> = [
  {
    name: "add words",
    element: (onClose) => <WordModal open deck={deck} labels={labels} onClose={onClose} onSaved={() => {}} />,
    change: (user) => user.type(screen.getByLabelText("Word"), "猫"),
  },
  {
    name: "edit word",
    element: (onClose) => (
      <WordModal open deck={deck} labels={labels} word={listedEat} onClose={onClose} onSaved={() => {}} />
    ),
    change: (user) => user.type(screen.getByLabelText("Meaning"), "!"),
  },
  {
    name: "new deck",
    element: (onClose) => <DeckModal open onClose={onClose} onSaved={() => {}} />,
    change: (user) => user.type(screen.getByLabelText("Title"), "Kanji"),
  },
  {
    name: "edit deck",
    element: (onClose) => <DeckModal open deck={deck} onClose={onClose} onSaved={() => {}} />,
    change: (user) => user.type(screen.getByLabelText("Description"), " With examples."),
  },
  {
    name: "Import CSV with a file chosen",
    element: (onClose) => <CsvImportModal open deckSlug={deck.slug} onClose={onClose} onImported={() => {}} />,
    change: (user) => user.upload(screen.getByLabelText("CSV file"), csv("term,meaning\n猫,cat\n")),
  },
  {
    name: "Import decks with a file chosen",
    element: (onClose) => <ImportDecksModal open onClose={onClose} />,
    change: (user) => user.upload(screen.getByLabelText("CSV files"), csv("term,meaning\n猫,cat\n")),
  },
  {
    name: "Import decks with a language picked",
    element: (onClose) => <ImportDecksModal open onClose={onClose} />,
    change: (user) => user.selectOptions(screen.getByLabelText("Term language"), "ja"),
  },
];

describe("a form with unsaved changes asks Discard changes? first", () => {
  for (const form of changes) {
    test(`${form.name}: a click outside, the close button and Escape each ask, and the form stays open`, async () => {
      const user = userEvent.setup();
      const { calls } = fakeApi();
      const onClose = mock(() => {});
      render(form.element(onClose));

      await form.change(user);
      const before = [...calls];
      const opened = dialog()!;

      await clickOutside(user, opened);
      need(prompt() !== null, `${form.name}: an outside click opens no Discard changes? prompt`);
      await user.click(within(prompt()!).getByRole("button", { name: "Keep editing" }));

      await user.click(within(opened).getByRole("button", { name: "Close" }));
      need(prompt() !== null, `${form.name}: the close button opens no Discard changes? prompt`);
      await user.click(within(prompt()!).getByRole("button", { name: "Keep editing" }));

      within(opened).getByRole("button", { name: "Cancel" }).focus();
      await user.keyboard("{Escape}");
      need(prompt() !== null, `${form.name}: Escape opens no Discard changes? prompt`);

      expect(onClose).not.toHaveBeenCalled();
      expect(calls).toEqual(before);
    });

    test(`${form.name}: Cancel closes without asking`, async () => {
      const user = userEvent.setup();
      fakeApi();
      const onClose = mock(() => {});
      render(form.element(onClose));

      await form.change(user);
      await user.click(within(dialog()!).getByRole("button", { name: "Cancel" }));

      expect(prompt()).toBeNull();
      expect(onClose).toHaveBeenCalledTimes(1);
    });
  }
});

describe("what counts as unsaved changes", () => {
  test("an edited deck changed back to how it opened closes on an outside click without asking", async () => {
    const user = userEvent.setup();
    fakeApi();
    const onClose = mock(() => {});
    render(<DeckModal open deck={deck} onClose={onClose} onSaved={() => {}} />);

    await user.type(screen.getByLabelText("Title"), "!");
    await user.type(screen.getByLabelText("Title"), "{Backspace}");
    await clickOutside(user, dialog()!);

    need(onClose.mock.calls.length > 0, "an edit deck form changed back does not close on an outside click");
    expect(prompt()).toBeNull();
  });

  test("an edited word changed back to how it opened closes on an outside click without asking", async () => {
    const user = userEvent.setup();
    fakeApi();
    const onClose = mock(() => {});
    render(<WordModal open deck={deck} labels={labels} word={listedEat} onClose={onClose} onSaved={() => {}} />);

    await user.type(screen.getByLabelText("Meaning"), "!");
    await user.type(screen.getByLabelText("Meaning"), "{Backspace}");
    await clickOutside(user, dialog()!);

    need(onClose.mock.calls.length > 0, "an edit word form changed back does not close on an outside click");
    expect(prompt()).toBeNull();
  });

  test("Import CSV showing its result closes on an outside click without asking", async () => {
    const user = userEvent.setup();
    fakeApi({ "library.importCsv": () => Effect.succeed({ imported: 1, skippedDuplicates: 0 }) });
    const onClose = mock(() => {});
    render(<CsvImportModal open deckSlug={deck.slug} onClose={onClose} onImported={() => {}} />);

    await user.upload(screen.getByLabelText("CSV file"), csv("term,meaning\n猫,cat\n"));
    const importButton = await screen.findByRole("button", { name: "Import" });
    await waitFor(() => expect((importButton as HTMLButtonElement).disabled).toBe(false));
    await user.click(importButton);
    await screen.findByRole("button", { name: "Done" });

    await clickOutside(user, dialog()!);

    need(onClose.mock.calls.length > 0, "Import CSV showing Done does not close on an outside click");
    expect(prompt()).toBeNull();
  });
});

describe("the Discard changes? prompt over a form", () => {
  const twoWords = async (user: User, onClose: () => void) => {
    render(<WordModal open deck={deck} labels={labels} onClose={onClose} onSaved={() => {}} />);

    await user.type(screen.getByLabelText("Word"), "食べる");
    await user.type(screen.getByLabelText("Meaning"), "to eat");
    await user.click(screen.getByRole("button", { name: "Add another" }));
    await user.type(screen.getByLabelText("Word"), "飲む");
  };

  test("Keep editing returns to Add words with both words and the open word intact", async () => {
    const user = userEvent.setup();
    const { calls } = fakeApi();
    const onClose = mock(() => {});
    await twoWords(user, onClose);

    await clickOutside(user, dialog()!);
    need(prompt() !== null, "an outside click on Add words with text opens no Discard changes? prompt");
    await user.click(within(prompt()!).getByRole("button", { name: "Keep editing" }));

    expect(prompt()).toBeNull();
    expect(onClose).not.toHaveBeenCalled();
    expect((screen.getByLabelText("Word") as HTMLInputElement).value).toBe("飲む");
    expect(screen.getByRole("button", { name: "食べる · to eat" })).toBeDefined();
    expect(calls).toEqual([]);
  });

  test("Discard closes Add words and saves nothing", async () => {
    const user = userEvent.setup();
    const { calls } = fakeApi();
    const onClose = mock(() => {});
    await twoWords(user, onClose);

    await clickOutside(user, dialog()!);
    need(prompt() !== null, "an outside click on Add words with text opens no Discard changes? prompt");
    await user.click(within(prompt()!).getByRole("button", { name: "Discard" }));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(calls).toEqual([]);
  });
});

describe("closing while saving", () => {
  test("a click outside an edit word form that is saving leaves it open, and the save completes", async () => {
    const user = userEvent.setup();
    let finish = (_: unknown) => {};
    const saved = new Promise((resolve) => {
      finish = resolve;
    });
    const { calls } = fakeApi({ "library.updateWord": () => Effect.promise(() => saved) });
    const onClose = mock(() => {});
    const onSaved = mock(() => {});
    render(<WordModal open deck={deck} labels={labels} word={listedEat} onClose={onClose} onSaved={onSaved} />);

    await user.type(screen.getByLabelText("Meaning"), "!");
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(calls).toContain("library.updateWord"));

    await clickOutside(user, dialog()!);

    expect(onClose).not.toHaveBeenCalled();
    expect(prompt()).toBeNull();

    finish({ ...EAT, meaning: "to eat!" });

    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("the page under a modal", () => {
  test("the deck page keeps its scroll position after word details closes from an outside click", async () => {
    const user = userEvent.setup();
    fakeApi({
      "library.listWords": () => Effect.succeed({ items: [listedEat], nextCursor: null }),
      "insight.deckStats": () =>
        Effect.succeed({
          maturity: { new: 1, learning: 0, mature: 0 },
          dueToday: 0,
          overdue: 0,
          forecast: [],
          trueRetention: null,
          calibration: null,
          reviewsPerDay: [],
        }),
      "me.get": () => Effect.succeed({ settings: { timezone: "UTC" } }),
    });
    render(<DeckView deck={deck} />);

    await user.click(await screen.findByRole("button", { name: "Open 食べる" }));
    const details = await screen.findByRole("dialog", { name: "食べる" });
    window.scrollTo(0, 640);

    await clickOutside(user, details);

    need(screen.queryByRole("dialog", { name: "食べる" }) === null, "word details does not close on a click outside it");
    expect(window.scrollY).toBe(640);
  });
});
