import { afterAll, beforeEach, describe, expect, test } from "bun:test"
import { Effect } from "effect"
import type { Drill, Question } from "@voca/contract"
import { at, call, makeIdentityRuntime } from "./identity.ts"
import { seedCard, seedDeck, signedIn, wordList } from "./seed.ts"
import { resetDb } from "./setup.ts"

// A session's size counts cards: one word in one drill. A word can come once in each selected drill.
// The clock is 2026-11-14T00:00Z; today's study day ends 2026-11-14T04:00Z (UTC, dayStartHour 4).

const rt = makeIdentityRuntime()
afterAll(() => rt.dispose())
beforeEach(() => rt.runPromise(Effect.andThen(resetDb, at("2026-11-14T00:00:00Z"))))

const BOTH: ReadonlyArray<Drill> = ["term_meaning", "meaning_term"]

const LATER = "2026-11-25T00:00:00Z"

type Size = 7 | 10 | 15 | 20

const start = (token: string, deckSlug: string, size: Size, drills: ReadonlyArray<Drill> = BOTH) =>
  call(
    (c) =>
      c.study.start({
        payload: {
          scope: { kind: "deck", deckSlug: deckSlug as never },
          drills: drills as never,
          size,
          mode: "easy"
        }
      }),
    token
  )

const startHard = (token: string, size: Size, drills: ReadonlyArray<Drill> = BOTH) =>
  call(
    (c) =>
      c.study.start({
        payload: {
          scope: { kind: "hard" },
          drills: drills as never,
          size,
          mode: "easy"
        }
      }),
    token
  )

const active = (token: string) => call((c) => c.study.active(), token)

const answer = (token: string, sessionSlug: string, question: Question, chosenWordSlug: string) =>
  call(
    (c) =>
      c.study.answer({
        params: { sessionSlug: sessionSlug as never },
        payload: {
          position: question.position,
          chosenWordSlug: chosenWordSlug as never,
          latencyMs: 2000
        }
      }),
    token
  )

const answerRight = (token: string, sessionSlug: string, question: Question) =>
  answer(token, sessionSlug, question, String(question.wordSlug))

const answerWrong = (token: string, sessionSlug: string, question: Question) => {
  const wrong = question.options.find((option) => option.wordSlug !== question.wordSlug)!

  return answer(token, sessionSlug, question, String(wrong.wordSlug))
}

const cardOf = (question: Question) => `${String(question.wordSlug)}:${question.drill}`

const cardsOf = (questions: ReadonlyArray<Question>) => questions.map(cardOf)

describe("POST /sessions: the size counts cards", () => {
  test("10 new words and 2 drills: a size-20 session holds 20 cards, each word once in each drill", () =>
    rt.runPromise(
      Effect.gen(function* () {
        const { id, token } = yield* signedIn("ABCDEFGH")
        const deck = yield* seedDeck(id, wordList(10))

        const session = yield* start(token, deck.deckSlug, 20)

        const expected = deck.words.flatMap((word) => BOTH.map((drill) => `${word.slug}:${drill}`))

        expect(session.size).toBe(20)
        expect(session.questions).toHaveLength(20)
        expect(new Set(cardsOf(session.questions))).toEqual(new Set(expected))
        expect(session.questions.every((question) => question.attempt === 1)).toBe(true)
      })
    ))

  test("6 new words and 2 drills: a size-20 session holds the 12 cards there are", () =>
    rt.runPromise(
      Effect.gen(function* () {
        const { id, token } = yield* signedIn("ABCDEFGH")
        const deck = yield* seedDeck(id, wordList(6))

        const session = yield* start(token, deck.deckSlug, 20)

        expect(session.size).toBe(12)
        expect(session.questions).toHaveLength(12)
        expect(new Set(cardsOf(session.questions)).size).toBe(12)
      })
    ))

  test("a word due in both drills brings both cards, ahead of any new card, most overdue first", () =>
    rt.runPromise(
      Effect.gen(function* () {
        const { id, token } = yield* signedIn("ABCDEFGH")
        const deck = yield* seedDeck(id, wordList(10))
        const [w0, w1, w2, w3, w4, w5, w6] = deck.words

        yield* seedCard(id, w0!.id, "term_meaning", { due: "2026-11-01T04:00:00Z" })
        yield* seedCard(id, w0!.id, "meaning_term", { due: "2026-11-02T04:00:00Z" })

        for (const [i, word] of [w1, w2, w3, w4, w5, w6].entries()) {
          yield* seedCard(id, word!.id, "term_meaning", { due: `2026-11-0${i + 3}T04:00:00Z` })
        }

        const session = yield* start(token, deck.deckSlug, 7)

        expect(new Set(cardsOf(session.questions))).toEqual(
          new Set([
            `${w0!.slug}:term_meaning`,
            `${w0!.slug}:meaning_term`,
            ...[w1, w2, w3, w4, w5].map((word) => `${word!.slug}:term_meaning`)
          ])
        )
      })
    ))

  test("a word due in one drill can also come as a new card in the other", () =>
    rt.runPromise(
      Effect.gen(function* () {
        const { id, token } = yield* signedIn("ABCDEFGH")
        const deck = yield* seedDeck(id, wordList(4))
        const [w0] = deck.words

        yield* seedCard(id, w0!.id, "term_meaning", { due: "2026-11-01T04:00:00Z" })

        const session = yield* start(token, deck.deckSlug, 10)

        expect(session.size).toBe(8)
        expect(cardsOf(session.questions)).toContain(`${w0!.slug}:term_meaning`)
        expect(cardsOf(session.questions)).toContain(`${w0!.slug}:meaning_term`)
      })
    ))
})

describe("a session of cards: retries, cleared count and completion", () => {
  test("a wrong answer brings back only that card; nothing else is asked twice", () =>
    rt.runPromise(
      Effect.gen(function* () {
        const { id, token } = yield* signedIn("ABCDEFGH")
        const deck = yield* seedDeck(id, wordList(10))
        const session = yield* start(token, deck.deckSlug, 20)
        const slug = String(session.slug)
        const [first] = session.questions

        const wrong = yield* answerWrong(token, slug, first!)

        expect(wrong.retry).toMatchObject({ wordSlug: first!.wordSlug, drill: first!.drill, attempt: 2 })

        const resumed = yield* active(token)
        const pending = cardsOf(resumed!.questions)

        expect(pending).toHaveLength(20)
        expect(new Set(pending).size).toBe(20)
      })
    ))

  test("cleared counts cards: both drills of one word answered right count 2, and all 20 complete it", () =>
    rt.runPromise(
      Effect.gen(function* () {
        const { id, token } = yield* signedIn("ABCDEFGH")
        const deck = yield* seedDeck(id, wordList(10))
        const session = yield* start(token, deck.deckSlug, 20)
        const slug = String(session.slug)
        const [w0] = deck.words
        const ofW0 = session.questions.filter((question) => String(question.wordSlug) === w0!.slug)
        const rest = session.questions.filter((question) => String(question.wordSlug) !== w0!.slug)

        expect(ofW0.map((question) => question.drill).sort()).toEqual(["meaning_term", "term_meaning"])

        for (const question of ofW0) {
          yield* answerRight(token, slug, question)
        }

        expect(yield* active(token)).toMatchObject({ size: 20, cleared: 2 })

        const results = []

        for (const question of rest) {
          results.push(yield* answerRight(token, slug, question))
        }

        expect(results.at(-1)!.completed).toBe(true)
        expect(results.slice(0, -1).some((result) => result.completed)).toBe(false)
      })
    ))
})

describe("a Hard Words session counts cards too", () => {
  test("a word hard in both drills comes in both, due cards first", () =>
    rt.runPromise(
      Effect.gen(function* () {
        const { id, token } = yield* signedIn("ABCDEFGH")
        const deck = yield* seedDeck(id, wordList(8))
        const [w0, w1, w2] = deck.words

        yield* seedCard(id, w0!.id, "term_meaning", { due: "2026-11-02T04:00:00Z", hard: true })
        yield* seedCard(id, w0!.id, "meaning_term", { due: "2026-11-03T04:00:00Z", hard: true })
        yield* seedCard(id, w1!.id, "meaning_term", { due: "2026-11-01T04:00:00Z", hard: true })
        yield* seedCard(id, w2!.id, "term_meaning", { due: LATER, hard: true })
        yield* seedCard(id, w2!.id, "meaning_term", { due: LATER })

        const session = yield* startHard(token, 7)

        expect(session.size).toBe(4)
        expect(new Set(cardsOf(session.questions))).toEqual(
          new Set([
            `${w0!.slug}:term_meaning`,
            `${w0!.slug}:meaning_term`,
            `${w1!.slug}:meaning_term`,
            `${w2!.slug}:term_meaning`
          ])
        )
      })
    ))

  test("over the size, the most overdue hard cards are kept", () =>
    rt.runPromise(
      Effect.gen(function* () {
        const { id, token } = yield* signedIn("ABCDEFGH")
        const deck = yield* seedDeck(id, wordList(8))

        for (const [i, word] of deck.words.entries()) {
          yield* seedCard(id, word.id, "term_meaning", { due: `2026-11-0${i + 1}T04:00:00Z`, hard: true })
          yield* seedCard(id, word.id, "meaning_term", { due: `2026-11-0${i + 1}T05:00:00Z`, hard: true })
        }

        const session = yield* startHard(token, 7)

        const kept = deck.words
          .slice(0, 4)
          .flatMap((word) => BOTH.map((drill) => `${word.slug}:${drill}`))
          .slice(0, 7)

        expect(new Set(cardsOf(session.questions))).toEqual(new Set(kept))
      })
    ))
})
