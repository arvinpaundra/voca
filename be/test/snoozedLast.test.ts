import { afterAll, beforeEach, describe, expect, test } from "bun:test"
import { Effect } from "effect"
import { SqlClient } from "effect/sql"
import type { DeckSort } from "@voca/contract"
import { at, call, makeIdentityRuntime } from "./identity.ts"
import { seedDeck, signedIn } from "./seed.ts"
import { resetDb } from "./setup.ts"

// GET /decks lists every deck whose snooze is still on after every other deck, in every sort, with a search or a
// language filter, and across pages. Within each group the sort applies as before. The clock is 2026-11-14T10:00Z.

const rt = makeIdentityRuntime()
afterAll(() => rt.dispose())
beforeEach(() => rt.runPromise(Effect.andThen(resetDb, at("2026-11-14T10:00:00Z"))))

const DUE = "2026-11-13T12:00:00Z"
const FIRST_CREATED = Date.parse("2026-11-01T00:00:00Z")

type ListQuery = { q?: string; termLang?: string; sort?: DeckSort; cursor?: string; limit?: number }

const list = (token: string, query: ListQuery = {}) => call((c) => c.library.listDecks({ query }), token)

type Snooze = "none" | "open" | "ahead" | "ended"

type DeckSeed = {
  readonly title: string
  readonly due?: number
  readonly words?: number
  readonly snooze?: Snooze
  readonly termLang?: string
  readonly createdAt?: string
}

const snoozeColumns = (snooze: Snooze): { at: Date | null; until: Date | null } => {
  switch (snooze) {
    case "none":
      return { at: null, until: null }

    case "open":
      return { at: new Date("2026-11-10T00:00:00Z"), until: null }

    case "ahead":
      return { at: new Date("2026-11-10T00:00:00Z"), until: new Date("2026-11-20T04:00:00Z") }

    case "ended":
      return { at: new Date("2026-11-10T00:00:00Z"), until: new Date("2026-11-13T04:00:00Z") }
  }
}

/** A deck with `words` words (at least `due`), the first `due` of them with a card due now, and its snooze. */
const deckOf = (ownerId: bigint, seed: DeckSeed) =>
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient
    const due = seed.due ?? 0
    const words = Math.max(seed.words ?? 0, due)
    const deck = yield* seedDeck(ownerId, [], { title: seed.title, termLang: seed.termLang ?? "ja" })

    const createdAt = new Date(seed.createdAt ?? "2026-11-01T00:00:00Z")
    const snooze = snoozeColumns(seed.snooze ?? "none")

    yield* sql`
      UPDATE decks
      SET created_at = ${createdAt}, updated_at = ${createdAt},
          snoozed_at = ${snooze.at}, snoozed_until = ${snooze.until}
      WHERE id = ${deck.deckId}`

    yield* sql`
      INSERT INTO words (slug, deck_id, term, reading, meaning, term_key, reading_key, meaning_key, created_at)
      SELECT substr(md5(${deck.deckSlug} || '-' || i), 1, 12), ${deck.deckId}, 'term ' || i, NULL, 'meaning ' || i,
             'term ' || i, '', 'meaning ' || i, ${createdAt}
      FROM generate_series(1, ${words}) AS i`

    yield* sql`
      INSERT INTO cards (word_id, drill, learner_id, stability, difficulty, due, last_review, reps, lapses, is_hard)
      SELECT w.id, 'term_meaning', ${ownerId}, 10, 5, ${new Date(DUE)}, ${new Date("2026-11-01T00:00:00Z")}, 3, 0, false
      FROM words w
      WHERE w.deck_id = ${deck.deckId}
      ORDER BY w.id
      LIMIT ${due}`

    return deck
  })

/** Follows `nextCursor` to the end; every page keeps the same query. */
const allPages = (token: string, query: ListQuery) =>
  Effect.gen(function* () {
    const pages = []
    let cursor: string | undefined

    do {
      const page = yield* list(token, cursor === undefined ? query : { ...query, cursor })
      pages.push(page)
      cursor = page.nextCursor ?? undefined
    } while (cursor !== undefined)

    return pages
  })

const titles = (page: { readonly items: ReadonlyArray<{ readonly title: string }> }) =>
  page.items.map((deck) => deck.title)

const snoozedFlags = (pages: ReadonlyArray<{ readonly items: ReadonlyArray<{ readonly snooze?: unknown }> }>) =>
  pages.flatMap((page) => page.items.map((deck) => deck.snooze !== undefined && deck.snooze !== null))

/** Decks A (300 due, snoozed until unsnoozed), B (100 due) and C (5 due). */
const abc = (ownerId: bigint) =>
  Effect.gen(function* () {
    const a = yield* deckOf(ownerId, { title: "A", due: 300, snooze: "open" })
    yield* deckOf(ownerId, { title: "B", due: 100 })
    yield* deckOf(ownerId, { title: "C", due: 5 })

    return a
  })

/** 20 unsnoozed and 5 snoozed decks, interleaved in creation time, words and due counts. */
const twentyFive = (ownerId: bigint, termLang = "ja") =>
  Effect.forEach(
    Array.from({ length: 25 }, (_, i) => i),
    (i) =>
      deckOf(ownerId, {
        title: `Deck ${String(i).padStart(2, "0")}`,
        due: (i * 7) % 11,
        words: 12 + ((i * 5) % 13),
        snooze: i % 5 === 0 ? (i % 2 === 0 ? "open" : "ahead") : "none",
        termLang,
        createdAt: new Date(FIRST_CREATED + i * 60_000).toISOString()
      })
  )

describe("GET /decks with snoozed decks", () => {
  test("Most due lists B, C, then the snoozed A", () =>
    rt.runPromise(
      Effect.gen(function* () {
        const { id, token } = yield* signedIn("AAAAAAA1")
        yield* abc(id)

        const page = yield* list(token, { sort: "due" })

        expect(titles(page)).toEqual(["B", "C", "A"])
      })
    ))

  test("A–Z puts the snoozed A last", () =>
    rt.runPromise(
      Effect.gen(function* () {
        const { id, token } = yield* signedIn("AAAAAAA1")
        yield* abc(id)

        const page = yield* list(token, { sort: "title" })

        expect(titles(page)).toEqual(["B", "C", "A"])
      })
    ))

  test.each([undefined, "recent", "title", "words", "due"] as const)(
    "sort %p: the first 15 are unsnoozed, and no snoozed deck comes before an unsnoozed one across pages",
    (sort) =>
      rt.runPromise(
        Effect.gen(function* () {
          const { id, token } = yield* signedIn("AAAAAAA1")
          yield* twentyFive(id)

          const pages = yield* allPages(token, sort === undefined ? { limit: 15 } : { sort, limit: 15 })
          const flags = snoozedFlags(pages)

          expect(pages[0]!.items).toHaveLength(15)
          expect(flags.slice(0, 15).every((snoozed) => !snoozed)).toBe(true)
          expect(flags).toEqual([...Array(20).fill(false), ...Array(5).fill(true)])
          expect(new Set(pages.flatMap(titles)).size).toBe(25)
        })
      )
  )

  test("within each group the sort applies as before", () =>
    rt.runPromise(
      Effect.gen(function* () {
        const { id, token } = yield* signedIn("AAAAAAA1")
        yield* twentyFive(id)

        const pages = yield* allPages(token, { sort: "title", limit: 15 })
        const listed = pages.flatMap(titles)
        const snoozed = new Set(["Deck 00", "Deck 05", "Deck 10", "Deck 15", "Deck 20"])
        const awake = listed.filter((title) => !snoozed.has(title))

        expect(listed.slice(0, 20)).toEqual(awake)
        expect(awake).toEqual([...awake].sort())
        expect(listed.slice(20)).toEqual(["Deck 00", "Deck 05", "Deck 10", "Deck 15", "Deck 20"])
      })
    ))

  test("a search matching one snoozed and one unsnoozed deck lists the unsnoozed one first", () =>
    rt.runPromise(
      Effect.gen(function* () {
        const { id, token } = yield* signedIn("AAAAAAA1")
        yield* deckOf(id, { title: "Kanji radicals", due: 50, snooze: "ahead" })
        yield* deckOf(id, { title: "Kanji verbs", due: 2 })
        yield* deckOf(id, { title: "Numbers", due: 9 })

        const due = yield* list(token, { q: "kanji", sort: "due" })
        const title = yield* list(token, { q: "kanji", sort: "title" })

        expect(titles(due)).toEqual(["Kanji verbs", "Kanji radicals"])
        expect(titles(title)).toEqual(["Kanji verbs", "Kanji radicals"])
      })
    ))

  test("a language filter keeps the snoozed decks last across pages", () =>
    rt.runPromise(
      Effect.gen(function* () {
        const { id, token } = yield* signedIn("AAAAAAA1")
        yield* twentyFive(id, "ko")
        yield* deckOf(id, { title: "Other", due: 900 })

        const pages = yield* allPages(token, { termLang: "ko", sort: "due", limit: 15 })

        expect(snoozedFlags(pages)).toEqual([...Array(20).fill(false), ...Array(5).fill(true)])
      })
    ))

  test("after unsnoozing A, A is first under Most due", () =>
    rt.runPromise(
      Effect.gen(function* () {
        const sql = yield* SqlClient.SqlClient
        const { id, token } = yield* signedIn("AAAAAAA1")
        const a = yield* abc(id)

        yield* sql`UPDATE decks SET snoozed_at = NULL, snoozed_until = NULL WHERE id = ${a.deckId}`
        const page = yield* list(token, { sort: "due" })

        expect(titles(page)).toEqual(["A", "B", "C"])
      })
    ))

  test("a deck whose timed snooze ended yesterday sorts with the unsnoozed decks", () =>
    rt.runPromise(
      Effect.gen(function* () {
        const { id, token } = yield* signedIn("AAAAAAA1")
        yield* deckOf(id, { title: "Ended", due: 300, snooze: "ended" })
        yield* deckOf(id, { title: "Ahead", due: 400, snooze: "ahead" })
        yield* deckOf(id, { title: "Plain", due: 100 })

        const page = yield* list(token, { sort: "due" })

        expect(titles(page)).toEqual(["Ended", "Plain", "Ahead"])
      })
    ))
})
