import { Effect, Random } from "effect"
import { OPTIONS_PER_QUESTION, type Drill, type Mode } from "@voca/contract"
import { DeckTooSmallError } from "./errors.ts"
import { scoreFor } from "./similarity.ts"
import { appliesTo, answerKey, type StudyWord } from "./words.ts"

/** One card: one word asked in one drill. */
export interface Pick {
  readonly word: StudyWord
  readonly drill: Drill
}

/** A card's key in the due index: one card per word and drill. */
export const cardKey = (wordId: bigint, drill: Drill): string => `${wordId}:${drill}`

const dueCardsOf = (input: {
  readonly words: ReadonlyArray<StudyWord>
  readonly dueAt: ReadonlyMap<string, number>
  readonly drills: ReadonlyArray<Drill>
  readonly dueBefore: number
}): Array<{ readonly pick: Pick; readonly due: number }> => {
  const due: Array<{ readonly pick: Pick; readonly due: number }> = []

  for (const drill of input.drills) {
    for (const word of input.words) {
      if (!appliesTo(drill, word)) {
        continue
      }

      const at = input.dueAt.get(cardKey(word.id, drill))

      if (at === undefined || at >= input.dueBefore) {
        continue
      }

      due.push({ pick: { word, drill }, due: at })
    }
  }

  // A stable sort keeps the deck's order between cards due at the same instant.
  return due.sort((a, b) => a.due - b.due)
}

/**
 * New cards: round-robin over the drills, each time taking the oldest word that the drill applies to, has no card in
 * that drill and isn't already picked in it. Stops at `limit`, which may be zero or negative.
 */
const newCardsOf = (input: {
  readonly words: ReadonlyArray<StudyWord>
  readonly dueAt: ReadonlyMap<string, number>
  readonly drills: ReadonlyArray<Drill>
  readonly limit: number
}): Array<Pick> => {
  const picks: Array<Pick> = []
  const picked = new Set<string>()
  const isFree = (word: StudyWord, drill: Drill): boolean => {
    const key = cardKey(word.id, drill)

    return appliesTo(drill, word) && !input.dueAt.has(key) && !picked.has(key)
  }
  let progressed = true

  while (picks.length < input.limit && progressed) {
    progressed = false

    for (const drill of input.drills) {
      if (picks.length >= input.limit) {
        break
      }

      const word = input.words.find((candidate) => isFree(candidate, drill))

      if (word === undefined) {
        continue
      }

      picked.add(cardKey(word.id, drill))
      picks.push({ word, drill })
      progressed = true
    }
  }

  return picks
}

/**
 * The cards of a deck session, up to `size`: every due card of the selected drills, most overdue first, then new cards
 * round-robin across the drills. A word can come once in each drill.
 */
export const pickCards = (input: {
  readonly words: ReadonlyArray<StudyWord>
  readonly dueAt: ReadonlyMap<string, number>
  readonly drills: ReadonlyArray<Drill>
  readonly dueBefore: number
  readonly size: number
}): Effect.Effect<Array<Pick>> => {
  const due = dueCardsOf(input).slice(0, input.size).map(({ pick }) => pick)
  const fresh = newCardsOf({
    words: input.words,
    dueAt: input.dueAt,
    drills: input.drills,
    limit: input.size - due.length
  })

  return Effect.succeed([...due, ...fresh])
}

/** The cards of a Hard Words session, up to `size`: every hard card, due ones first, most overdue first. */
export const pickHardCards = <T extends { readonly wordId: bigint; readonly drill: Drill; readonly due: number }>(input: {
  readonly cards: ReadonlyArray<T>
  readonly dueBefore: number
  readonly size: number
}): Effect.Effect<Array<T>> => {
  const isDue = (card: T): boolean => card.due < input.dueBefore
  const ordered = [...input.cards].sort((a, b) => Number(isDue(b)) - Number(isDue(a)) || a.due - b.due)

  return Effect.succeed(ordered.slice(0, input.size))
}

/** Hard distractors are drawn from this many of the most similar candidates. */
const SIMILAR_POOL = 6

/**
 * The words a prompt's options can come from: the deck's other words that have the drill's answer, one per answer key
 * that the prompt's answer doesn't share.
 */
const candidatesOf = (words: ReadonlyArray<StudyWord>, drill: Drill, prompt: StudyWord): Array<StudyWord> => {
  const promptKey = answerKey(prompt, drill)
  const seen = new Set<string>()
  const candidates: Array<StudyWord> = []

  for (const word of words) {
    if (word.id === prompt.id || !appliesTo(drill, word)) {
      continue
    }

    const key = answerKey(word, drill)

    if (key === promptKey || seen.has(key)) {
      continue
    }

    seen.add(key)
    candidates.push(word)
  }

  return candidates
}

/**
 * The most similar distractors: rank the candidates by score and take the top 6, then choose 3 of them at random. When
 * fewer than 3 candidates score above 0, keep those and fill the rest at random.
 */
const similarDistractors = (
  candidates: ReadonlyArray<StudyWord>,
  drill: Drill,
  prompt: StudyWord
): Effect.Effect<ReadonlyArray<StudyWord>> =>
  Effect.gen(function* () {
    const needed = OPTIONS_PER_QUESTION - 1
    const ranked = candidates
      .map((word) => ({ word, score: scoreFor(drill, prompt, word) }))
      .sort((a, b) => b.score - a.score)
    const similar = ranked.filter(({ score }) => score > 0).length

    if (similar < needed) {
      const kept = ranked.slice(0, similar).map(({ word }) => word)
      const rest = ranked.slice(similar).map(({ word }) => word)
      const filler = (yield* Random.shuffle(rest)).slice(0, needed - similar)

      return [...kept, ...filler]
    }

    const pool = ranked.slice(0, SIMILAR_POOL).map(({ word }) => word)

    return (yield* Random.shuffle(pool)).slice(0, needed)
  })

/**
 * The 4 options of a question: the prompt word and 3 distractors in random order. A distractor comes from the deck, has
 * the drill's answer, and has an answer key the prompt's answer doesn't share, one per key. An easy distractor is random;
 * a hard one is among the most similar of those candidates.
 */
export const pickOptions = (
  words: ReadonlyArray<StudyWord>,
  drill: Drill,
  prompt: StudyWord,
  mode: Mode
): Effect.Effect<ReadonlyArray<StudyWord>, DeckTooSmallError> =>
  Effect.gen(function* () {
    const candidates = candidatesOf(words, drill, prompt)

    if (candidates.length < OPTIONS_PER_QUESTION - 1) {
      return yield* Effect.fail(new DeckTooSmallError())
    }

    if (mode === "hard") {
      const similar = yield* similarDistractors(candidates, drill, prompt)

      return yield* Random.shuffle([prompt, ...similar])
    }

    const distractors = (yield* Random.shuffle(candidates)).slice(0, OPTIONS_PER_QUESTION - 1)

    return yield* Random.shuffle([prompt, ...distractors])
  })
