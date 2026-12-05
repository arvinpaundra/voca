import { Effect, Random } from "effect"
import { OPTIONS_PER_QUESTION, type Drill, type Mode } from "@voca/contract"
import { DeckTooSmallError } from "./errors.ts"
import { scoreFor } from "./similarity.ts"
import { appliesTo, answerKey, type StudyWord } from "./words.ts"

/**
 * Hard words: each word is asked once, in the drill where its hard card is most overdue. Due words come first, most
 * overdue first, then the rest by due. `due` is epoch milliseconds; a card is due before `dueBefore`.
 */
export const pickHard = <T extends { readonly wordId: bigint; readonly due: number }>(input: {
  readonly cards: ReadonlyArray<T>
  readonly dueBefore: number
  readonly size: number
}): Array<T> => {
  const earliest = new Map<bigint, T>()

  for (const card of input.cards) {
    const current = earliest.get(card.wordId)

    if (current === undefined || card.due < current.due) {
      earliest.set(card.wordId, card)
    }
  }

  const isDue = (card: T): boolean => card.due < input.dueBefore

  return [...earliest.values()]
    .sort((a, b) => Number(isDue(b)) - Number(isDue(a)) || a.due - b.due)
    .slice(0, input.size)
}

/** One word asked in one drill. */
export interface Pick {
  readonly word: StudyWord
  readonly drill: Drill
}

/** A card's key in the due index: one card per word and drill. */
export const cardKey = (wordId: bigint, drill: Drill): string => `${wordId}:${drill}`

/**
 * Due words first, most overdue first. Each word is asked once, in the drill where its card is most overdue.
 * `dueAt` holds epoch milliseconds per card key; a card is due when it is before `dueBefore`.
 */
export const pickDue = (input: {
  readonly words: ReadonlyArray<StudyWord>
  readonly dueAt: ReadonlyMap<string, number>
  readonly drills: ReadonlyArray<Drill>
  readonly dueBefore: number
  readonly size: number
}): Array<{ readonly pick: Pick; readonly due: number }> => {
  const due: Array<{ readonly pick: Pick; readonly due: number }> = []

  for (const word of input.words) {
    let earliest: { readonly drill: Drill; readonly due: number } | null = null

    for (const drill of input.drills) {
      if (!appliesTo(drill, word)) {
        continue
      }

      const at = input.dueAt.get(cardKey(word.id, drill))

      if (at === undefined || at >= input.dueBefore) {
        continue
      }

      if (earliest === null || at < earliest.due) {
        earliest = { drill, due: at }
      }
    }

    if (earliest !== null) {
      due.push({ pick: { word, drill: earliest.drill }, due: earliest.due })
    }
  }

  // A stable sort keeps the deck's order between words due at the same instant.
  return due.sort((a, b) => a.due - b.due).slice(0, input.size)
}

/**
 * New words: round-robin over the drills, each time taking the oldest word that the drill applies to, has no card in
 * that drill and isn't taken yet. Stops at `limit`, which may be zero or negative.
 */
export const pickNew = (input: {
  readonly words: ReadonlyArray<StudyWord>
  readonly hasCard: (wordId: bigint, drill: Drill) => boolean
  readonly drills: ReadonlyArray<Drill>
  readonly taken: ReadonlySet<bigint>
  readonly limit: number
}): Array<Pick> => {
  const picks: Array<Pick> = []
  const taken = new Set(input.taken)
  let progressed = true

  while (picks.length < input.limit && progressed) {
    progressed = false

    for (const drill of input.drills) {
      if (picks.length >= input.limit) {
        break
      }

      const word = input.words.find(
        (candidate) => !taken.has(candidate.id) && appliesTo(drill, candidate) && !input.hasCard(candidate.id, drill)
      )

      if (word === undefined) {
        continue
      }

      taken.add(word.id)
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
export const pickCards = (_input: {
  readonly words: ReadonlyArray<StudyWord>
  readonly dueAt: ReadonlyMap<string, number>
  readonly drills: ReadonlyArray<Drill>
  readonly dueBefore: number
  readonly size: number
}): Effect.Effect<Array<Pick>> => Effect.die("not implemented: SB")

/** The cards of a Hard Words session, up to `size`: every hard card, due ones first, most overdue first. */
export const pickHardCards = <T extends { readonly wordId: bigint; readonly drill: Drill; readonly due: number }>(_input: {
  readonly cards: ReadonlyArray<T>
  readonly dueBefore: number
  readonly size: number
}): Effect.Effect<Array<T>> => Effect.die("not implemented: SB")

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
