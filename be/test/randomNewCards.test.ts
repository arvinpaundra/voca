import { afterAll, beforeEach, describe, expect, test } from "bun:test"
import { Effect } from "effect"
import type { Drill, Question } from "@voca/contract"
import { at, call, makeIdentityRuntime } from "./identity.ts"
import { seedCard, seedDeck, signedIn, wordList, type SeededWord } from "./seed.ts"
import { resetDb } from "./setup.ts"

const rt = makeIdentityRuntime()
afterAll(() => rt.dispose())
beforeEach(() => rt.runPromise(Effect.andThen(resetDb, at("2026-11-14T00:00:00Z"))))

const BOTH: ReadonlyArray<Drill> = ["term_meaning", "meaning_term"]

const DUE = "2026-11-13T04:00:00Z"

const MAX_STARTS = 200

const start = (token: string, deckSlug: string, size: 10 | 20) =>
  call(
    (c) =>
      c.study.start({
        payload: {
          scope: { kind: "deck", deckSlug: deckSlug as never },
          drills: BOTH as never,
          size,
          mode: "easy"
        }
      }),
    token
  )

const cardOf = (question: Question) => `${String(question.wordSlug)}:${question.drill}`

const cardsOf = (questions: ReadonlyArray<Question>) => questions.map(cardOf)

const cardsIn = (words: ReadonlyArray<SeededWord>) =>
  words.flatMap((word) => BOTH.map((drill) => `${word.slug}:${drill}`))

const setOf = (cards: ReadonlyArray<string>) => [...cards].sort().join(",")

describe("new cards are drawn at random from the whole deck", () => {
  test("100 new words and 2 drills: sessions are not always the first 10 words, and can differ", () =>
    rt.runPromise(
      Effect.gen(function* () {
        const { id, token } = yield* signedIn("ABCDEFGH")
        const deck = yield* seedDeck(id, wordList(100))
        const firstTen = setOf(cardsIn(deck.words.slice(0, 10)))

        const sessions: Array<ReadonlyArray<string>> = []

        for (let i = 0; i < 5; i++) {
          const session = yield* start(token, deck.deckSlug, 20)

          sessions.push(cardsOf(session.questions))
        }

        for (const cards of sessions) {
          expect(cards).toHaveLength(20)
          expect(new Set(cards).size).toBe(20)
        }

        const sets = new Set(sessions.map(setOf))

        expect(sets.size).toBeGreaterThan(1)
        expect([...sets].some((set) => set !== firstTen)).toBe(true)
      })
    ))

  test("a new card can come from the deck's last word", () =>
    rt.runPromise(
      Effect.gen(function* () {
        const { id, token } = yield* signedIn("ABCDEFGH")
        const deck = yield* seedDeck(id, wordList(100))
        const last = deck.words[deck.words.length - 1]!.slug

        let seen = false

        for (let i = 0; i < MAX_STARTS && !seen; i++) {
          const session = yield* start(token, deck.deckSlug, 20)

          seen = session.questions.some((question) => String(question.wordSlug) === last)
        }

        expect(seen).toBe(true)
      })
    ))

  test("a session never asks the same card twice on its first attempt", () =>
    rt.runPromise(
      Effect.gen(function* () {
        const { id, token } = yield* signedIn("ABCDEFGH")
        const deck = yield* seedDeck(id, wordList(100))

        const session = yield* start(token, deck.deckSlug, 20)

        expect(session.questions.every((question) => question.attempt === 1)).toBe(true)
        expect(new Set(cardsOf(session.questions)).size).toBe(session.questions.length)
      })
    ))

  test("5 due cards and new cards left: a size-20 session holds the 5 due cards and 15 new ones", () =>
    rt.runPromise(
      Effect.gen(function* () {
        const { id, token } = yield* signedIn("ABCDEFGH")
        const deck = yield* seedDeck(id, wordList(100))
        const dueWords = deck.words.slice(40, 45)

        yield* Effect.forEach(dueWords, (word) => seedCard(id, word.id, "term_meaning", { due: DUE }))

        const session = yield* start(token, deck.deckSlug, 20)
        const cards = cardsOf(session.questions)
        const due = dueWords.map((word) => `${word.slug}:term_meaning`)

        expect(cards).toHaveLength(20)
        expect(new Set(cards).size).toBe(20)
        expect(cards).toEqual(expect.arrayContaining(due))
        expect(cards.filter((card) => !due.includes(card))).toHaveLength(15)
      })
    ))

  test("10 new words and 2 drills: a size-20 session holds all 20 cards", () =>
    rt.runPromise(
      Effect.gen(function* () {
        const { id, token } = yield* signedIn("ABCDEFGH")
        const deck = yield* seedDeck(id, wordList(10))

        const session = yield* start(token, deck.deckSlug, 20)

        expect(session.size).toBe(20)
        expect(setOf(cardsOf(session.questions))).toBe(setOf(cardsIn(deck.words)))
      })
    ))
})
