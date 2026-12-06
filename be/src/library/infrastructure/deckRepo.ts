import { DateTime, Effect, Layer, Option, Schema } from "effect"
import { SqlClient, SqlSchema } from "effect/sql"
import { Count, DeckDescription, DeckSlug, DeckTitle, LangTag, Visibility } from "@voca/contract"
import type { Deck, DeckSnooze, PublicDeck, UpdateDeck } from "@voca/contract"
import { decodeCursor, encodeCursor } from "../../shared/cursor.ts"
import { DeckRepo } from "../application/deckRepo.ts"
import type {
  DeckCounts,
  DeckOrder,
  LiveDeck,
  NewDeck,
  OwnedDeck,
  OwnedDeckPage,
  OwnedDeckQuery,
  PublicDeckFound,
  PublicDeckPage,
  PublicDeckQuery,
  StudyClock
} from "../application/deckRepo.ts"

/** The source deck of a fork, `deleted` says whether it has since been deleted. Null for a deck that is not a fork. */
const ForkedFrom = Schema.NullOr(Schema.Struct({ slug: DeckSlug, title: DeckTitle, deleted: Schema.Boolean }))

/**
 * A `decks` row as selected below: `id::text`, columns aliased to camelCase. Every select reads `forkedFrom` from the
 * source deck, so the attribution stays when the source is deleted. `snoozedAt` and `snoozedUntil` are the raw columns:
 * whether a snooze is still on is decided against the clock when the row becomes a Deck.
 */
const DeckRow = Schema.Struct({
  id: Schema.BigIntFromString,
  slug: DeckSlug,
  title: DeckTitle,
  description: DeckDescription,
  termLang: LangTag,
  meaningLang: LangTag,
  visibility: Visibility,
  publishedAt: Schema.NullOr(Schema.DateTimeUtcFromDate),
  forkedFrom: ForkedFrom,
  forkCount: Count,
  createdAt: Schema.DateTimeUtcFromDate,
  updatedAt: Schema.DateTimeUtcFromDate,
  snoozedAt: Schema.NullOr(Schema.DateTimeUtcFromDate),
  snoozedUntil: Schema.NullOr(Schema.DateTimeUtcFromDate)
})

/** A library row: the deck, its counts, and the lower-cased title the text sorts compare by. */
const DeckSummaryRow = Schema.Struct({
  ...DeckRow.fields,
  wordCount: Count,
  dueCount: Count,
  sortTitle: Schema.String,
  snoozed: Schema.Boolean
})

type DeckSummaryRowType = typeof DeckSummaryRow.Type

/**
 * The sort values of the last deck on a page: its order, whether it is snoozed, a time or a count (`primary`), then the
 * title and the slug.
 */
const LibraryKeyset = Schema.Struct({
  order: Schema.String,
  snoozed: Schema.Boolean,
  primary: Schema.Number,
  title: Schema.String,
  slug: Schema.String
})

type LibraryKeyset = typeof LibraryKeyset.Type

const LibraryCursor = Schema.Struct({
  ...LibraryKeyset.fields,
  snoozed: Schema.BooleanFromBit
})

const LibraryKeysetRequest = Schema.NullOr(LibraryKeyset)

const DeckOrderRequest = Schema.Literals(["newest", "recent", "title", "words", "due"])

/** A cursor made for another order reads as the first page. */
const decodeLibraryCursor = (cursor: string | null, order: DeckOrder): Option.Option<LibraryKeyset> => {
  return Option.filter(decodeCursor(LibraryCursor, cursor), (keyset) => keyset.order === order)
}

const encodeLibraryCursor = (order: DeckOrder, row: DeckSummaryRowType): string => {
  const { primary, title } = sortKeyOf(order, row)

  return encodeCursor({ order, snoozed: row.snoozed ? 1 : 0, primary, title, slug: row.slug })
}

/** The value a row sorts by, as the cursor keeps it: a time, a count, or the title for the text sorts. */
const sortKeyOf = (order: DeckOrder, row: DeckSummaryRowType): { primary: number; title: string } => {
  switch (order) {
    case "newest":
      return { primary: DateTime.toEpochMillis(row.createdAt), title: "" }

    case "recent":
      return { primary: DateTime.toEpochMillis(row.updatedAt), title: "" }

    case "title":
      return { primary: 0, title: row.sortTitle }

    case "words":
      return { primary: row.wordCount, title: row.sortTitle }

    case "due":
      return { primary: row.dueCount, title: row.sortTitle }
  }
}

const NewDeckRequest = Schema.Struct({
  learnerId: Schema.BigInt,
  slug: Schema.String,
  title: Schema.String,
  description: Schema.String,
  termLang: Schema.String,
  meaningLang: Schema.String,
  createdAt: Schema.Number,
  forkedFromId: Schema.NullOr(Schema.BigInt)
})

const LiveDeckRow = Schema.Struct({
  id: Schema.BigIntFromString,
  visibility: Visibility,
  title: DeckTitle,
  description: DeckDescription,
  termLang: LangTag,
  meaningLang: LangTag
})

/** A public deck as the community lists it, with its owner's public name and avatar only. */
const PublicDeckRow = Schema.Struct({
  id: Schema.BigIntFromString,
  slug: DeckSlug,
  title: DeckTitle,
  description: DeckDescription,
  termLang: LangTag,
  meaningLang: LangTag,
  publishedAt: Schema.DateTimeUtcFromDate,
  forkCount: Count,
  wordCount: Count,
  ownerName: Schema.String,
  ownerAvatarUrl: Schema.NullOr(Schema.String)
})

/** The sort values of the last public deck on a page: the sort key, the publish time and the slug. */
const PublicKeyset = Schema.Struct({
  sortKey: Schema.Number,
  publishedAt: Schema.Number,
  slug: Schema.String
})

/**
 * The snooze as of `now` (epoch millis): a snooze is on while it has no end or its end is still ahead. A snooze whose
 * end has passed reads as no snooze, and nothing clears its row.
 */
const snoozeAt = (row: typeof DeckRow.Type, now: number): DeckSnooze | null => {
  if (row.snoozedAt === null) {
    return null
  }

  if (row.snoozedUntil === null) {
    return { until: null }
  }

  return DateTime.toEpochMillis(row.snoozedUntil) > now ? { until: row.snoozedUntil } : null
}

const toDeck = (row: typeof DeckRow.Type, now: number): Deck => {
  return {
    slug: row.slug,
    title: row.title,
    description: row.description,
    termLang: row.termLang,
    meaningLang: row.meaningLang,
    visibility: row.visibility,
    publishedAt: row.publishedAt,
    forkedFrom: row.forkedFrom,
    forkCount: row.forkCount,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    snooze: snoozeAt(row, now)
  }
}

const toPublicDeck = (row: typeof PublicDeckRow.Type): PublicDeck => {
  return {
    slug: row.slug,
    title: row.title,
    description: row.description,
    termLang: row.termLang,
    meaningLang: row.meaningLang,
    publishedAt: row.publishedAt,
    forkCount: row.forkCount,
    wordCount: row.wordCount,
    owner: { name: row.ownerName, avatarUrl: row.ownerAvatarUrl }
  }
}

/** Columns that change are named in snake_case; `updated_at` is always set. Text is bound as ISO strings. */
const deckColumns = (patch: typeof UpdateDeck.Type, updatedAt: number): Record<string, string | null> => {
  const columns: Record<string, string | null> = {
    updated_at: new Date(updatedAt).toISOString()
  }

  if (patch.title !== undefined) {
    columns.title = patch.title
  }

  if (patch.description !== undefined) {
    columns.description = patch.description
  }

  if (patch.termLang !== undefined) {
    columns.term_lang = patch.termLang
  }

  if (patch.meaningLang !== undefined) {
    columns.meaning_lang = patch.meaningLang
  }

  return columns
}

/** Publishing sets `published_at` to the moment it happens; unpublishing clears it. */
const visibilityColumns = (
  visibility: "public" | "private",
  publishedAt: number | null,
  updatedAt: number
): Record<string, string | null> => {
  return {
    visibility,
    published_at: publishedAt === null ? null : new Date(publishedAt).toISOString(),
    updated_at: new Date(updatedAt).toISOString()
  }
}

export const DeckRepoLive = Layer.effect(
  DeckRepo,
  Effect.gen(function* () {
    const sql = yield* SqlClient.SqlClient

    const findOwned = SqlSchema.findOneOption({
      Request: Schema.Struct({ learnerId: Schema.BigInt, slug: Schema.String }),
      Result: DeckRow,
      execute: ({ learnerId, slug }) => sql`
        SELECT id::text AS id, slug, title, description, term_lang AS "termLang", meaning_lang AS "meaningLang",
               visibility, published_at AS "publishedAt", fork_count AS "forkCount", created_at AS "createdAt",
               updated_at AS "updatedAt", snoozed_at AS "snoozedAt", snoozed_until AS "snoozedUntil",
               (SELECT json_build_object('slug', p.slug, 'title', p.title, 'deleted', p.deleted_at IS NOT NULL)
                  FROM decks p WHERE p.id = decks.forked_from_id) AS "forkedFrom"
        FROM decks WHERE owner_id = ${learnerId} AND slug = ${slug} AND deleted_at IS NULL`
    })

    /**
     * The rows after the cursor's deck in the order, as a condition on `page`, the derived table of the live decks with
     * their counts. Each order compares its sort value, then the title and the id, so no row repeats or is skipped.
     */
    const afterInOrder = (order: DeckOrder, after: LibraryKeyset) => {
      const { primary, title, slug } = after
      // Ties break on the id, looked up from the slug: the id keeps the insertion order and never leaves the server.
      const id = sql`(SELECT a.id FROM decks a WHERE a.slug = ${slug})`
      const afterTitle = sql`(page."sortTitle" > ${title} OR (page."sortTitle" = ${title} AND page.id::bigint > ${id}))`

      switch (order) {
        case "newest":
          return sql`(page."createdAt" < ${new Date(primary)}
            OR (page."createdAt" = ${new Date(primary)} AND page.id::bigint < ${id}))`

        case "recent":
          return sql`(page."updatedAt" < ${new Date(primary)}
            OR (page."updatedAt" = ${new Date(primary)} AND page.id::bigint < ${id}))`

        case "title":
          return afterTitle

        case "words":
          return sql`(page."wordCount" < ${primary} OR (page."wordCount" = ${primary} AND ${afterTitle}))`

        case "due":
          return sql`(page."dueCount" < ${primary} OR (page."dueCount" = ${primary} AND ${afterTitle}))`
      }
    }

    const afterKeyset = (order: DeckOrder, after: LibraryKeyset | null) => {
      if (after === null) {
        return sql`TRUE`
      }

      const { snoozed } = after

      return sql`(page."snoozed" > ${snoozed} OR (page."snoozed" = ${snoozed} AND ${afterInOrder(order, after)}))`
    }

    const orderWithin = (order: DeckOrder) => {
      switch (order) {
        case "newest":
          return sql`page."createdAt" DESC, page.id::bigint DESC`

        case "recent":
          return sql`page."updatedAt" DESC, page.id::bigint DESC`

        case "title":
          return sql`page."sortTitle" ASC, page.id::bigint ASC`

        case "words":
          return sql`page."wordCount" DESC, page."sortTitle" ASC, page.id::bigint ASC`

        case "due":
          return sql`page."dueCount" DESC, page."sortTitle" ASC, page.id::bigint ASC`
      }
    }

    const orderBy = (order: DeckOrder) => sql`page."snoozed" ASC, ${orderWithin(order)}`

    // The counts sit in the derived table, so the keyset and the order can name them.
    const listPageRows = SqlSchema.findAll({
      Request: Schema.Struct({
        learnerId: Schema.BigInt,
        now: Schema.Number,
        q: Schema.NullOr(Schema.String),
        termLang: Schema.NullOr(Schema.String),
        order: DeckOrderRequest,
        after: LibraryKeysetRequest,
        limit: Schema.Number
      }),
      Result: DeckSummaryRow,
      execute: ({ learnerId, now, q, termLang, order, after, limit }) => sql`
        SELECT page.* FROM (
          SELECT d.id::text AS id, d.slug, d.title, d.description, d.term_lang AS "termLang",
                 d.meaning_lang AS "meaningLang", d.visibility, d.published_at AS "publishedAt",
                 d.fork_count AS "forkCount", d.created_at AS "createdAt", d.updated_at AS "updatedAt",
                 d.snoozed_at AS "snoozedAt", d.snoozed_until AS "snoozedUntil",
                 (SELECT json_build_object('slug', p.slug, 'title', p.title, 'deleted', p.deleted_at IS NOT NULL)
                    FROM decks p WHERE p.id = d.forked_from_id) AS "forkedFrom",
                 lower(d.title) AS "sortTitle",
                 (SELECT count(*)::int FROM words w WHERE w.deck_id = d.id AND w.deleted_at IS NULL) AS "wordCount",
                 (SELECT count(*)::int FROM cards c JOIN words w ON w.id = c.word_id
                   WHERE w.deck_id = d.id AND w.deleted_at IS NULL AND c.learner_id = d.owner_id
                     AND c.deleted_at IS NULL AND c.due <= ${new Date(now)}) AS "dueCount",
                 (d.snoozed_at IS NOT NULL
                   AND (d.snoozed_until IS NULL OR d.snoozed_until > ${new Date(now)})) AS "snoozed"
          FROM decks d
          WHERE d.owner_id = ${learnerId} AND d.deleted_at IS NULL
            AND (${q}::text IS NULL OR strpos(lower(d.title), ${q}::text) > 0)
            AND (${termLang}::text IS NULL OR d.term_lang = ${termLang}::text)
        ) AS page
        WHERE ${afterKeyset(order, after)}
        ORDER BY ${orderBy(order)}
        LIMIT ${limit}`
    })

    // The whole library, whatever the query: the count of live decks and their distinct term languages.
    const libraryTotal = SqlSchema.findOne({
      Request: Schema.BigInt,
      Result: Schema.Struct({ total: Count }),
      execute: (learnerId) => sql`
        SELECT count(*)::int AS total FROM decks WHERE owner_id = ${learnerId} AND deleted_at IS NULL`
    })

    const libraryTermLangs = SqlSchema.findAll({
      Request: Schema.BigInt,
      Result: Schema.Struct({ termLang: LangTag }),
      execute: (learnerId) => sql`
        SELECT DISTINCT term_lang AS "termLang" FROM decks
        WHERE owner_id = ${learnerId} AND deleted_at IS NULL
        ORDER BY term_lang`
    })

    // The same count expressions as `listOwned`, for one deck.
    const countsOf = SqlSchema.findOne({
      Request: Schema.Struct({ deckId: Schema.BigInt, learnerId: Schema.BigInt, now: Schema.Number }),
      Result: Schema.Struct({ wordCount: Count, dueCount: Count }),
      execute: ({ deckId, learnerId, now }) => sql`
        SELECT (SELECT count(*)::int FROM words w WHERE w.deck_id = ${deckId} AND w.deleted_at IS NULL) AS "wordCount",
               (SELECT count(*)::int FROM cards c JOIN words w ON w.id = c.word_id
                 WHERE w.deck_id = ${deckId} AND w.deleted_at IS NULL AND c.learner_id = ${learnerId}
                   AND c.deleted_at IS NULL AND c.due <= ${new Date(now)}) AS "dueCount"`
    })

    const insert = SqlSchema.findOne({
      Request: NewDeckRequest,
      Result: DeckRow,
      execute: (deck) => sql`
        INSERT INTO decks ${sql.insert({
          slug: deck.slug,
          owner_id: deck.learnerId,
          title: deck.title,
          description: deck.description,
          term_lang: deck.termLang,
          meaning_lang: deck.meaningLang,
          visibility: "private",
          published_at: null,
          forked_from_id: deck.forkedFromId,
          fork_count: 0,
          created_at: new Date(deck.createdAt),
          updated_at: new Date(deck.createdAt)
        })}
        RETURNING id::text AS id, slug, title, description, term_lang AS "termLang", meaning_lang AS "meaningLang",
          visibility, published_at AS "publishedAt", fork_count AS "forkCount", created_at AS "createdAt",
          updated_at AS "updatedAt", snoozed_at AS "snoozedAt", snoozed_until AS "snoozedUntil",
          (SELECT json_build_object('slug', p.slug, 'title', p.title, 'deleted', p.deleted_at IS NOT NULL)
             FROM decks p WHERE p.id = decks.forked_from_id) AS "forkedFrom"`
    })

    const updateRow = SqlSchema.findOne({
      Request: Schema.Struct({ deckId: Schema.BigInt, columns: Schema.Record(Schema.String, Schema.NullOr(Schema.String)) }),
      Result: DeckRow,
      execute: ({ deckId, columns }) => sql`
        UPDATE decks SET ${sql.update(columns)}
        WHERE id = ${deckId}
        RETURNING id::text AS id, slug, title, description, term_lang AS "termLang", meaning_lang AS "meaningLang",
          visibility, published_at AS "publishedAt", fork_count AS "forkCount", created_at AS "createdAt",
          updated_at AS "updatedAt", snoozed_at AS "snoozedAt", snoozed_until AS "snoozedUntil",
          (SELECT json_build_object('slug', p.slug, 'title', p.title, 'deleted', p.deleted_at IS NOT NULL)
             FROM decks p WHERE p.id = decks.forked_from_id) AS "forkedFrom"`
    })

    // Snoozing sets both columns and leaves `updated_at` alone: a snooze is not an edit of the deck.
    const snoozeRow = SqlSchema.findOne({
      Request: Schema.Struct({ deckId: Schema.BigInt, snoozedAt: Schema.Number, until: Schema.NullOr(Schema.Number) }),
      Result: DeckRow,
      execute: ({ deckId, snoozedAt, until }) => sql`
        UPDATE decks SET snoozed_at = ${new Date(snoozedAt)}, snoozed_until = ${until === null ? null : new Date(until)}
        WHERE id = ${deckId}
        RETURNING id::text AS id, slug, title, description, term_lang AS "termLang", meaning_lang AS "meaningLang",
          visibility, published_at AS "publishedAt", fork_count AS "forkCount", created_at AS "createdAt",
          updated_at AS "updatedAt", snoozed_at AS "snoozedAt", snoozed_until AS "snoozedUntil",
          (SELECT json_build_object('slug', p.slug, 'title', p.title, 'deleted', p.deleted_at IS NOT NULL)
             FROM decks p WHERE p.id = decks.forked_from_id) AS "forkedFrom"`
    })

    const unsnoozeRow = SqlSchema.findOne({
      Request: Schema.BigInt,
      Result: DeckRow,
      execute: (deckId) => sql`
        UPDATE decks SET snoozed_at = NULL, snoozed_until = NULL
        WHERE id = ${deckId}
        RETURNING id::text AS id, slug, title, description, term_lang AS "termLang", meaning_lang AS "meaningLang",
          visibility, published_at AS "publishedAt", fork_count AS "forkCount", created_at AS "createdAt",
          updated_at AS "updatedAt", snoozed_at AS "snoozedAt", snoozed_until AS "snoozedUntil",
          (SELECT json_build_object('slug', p.slug, 'title', p.title, 'deleted', p.deleted_at IS NOT NULL)
             FROM decks p WHERE p.id = decks.forked_from_id) AS "forkedFrom"`
    })

    const studyClockRow = SqlSchema.findOne({
      Request: Schema.BigInt,
      Result: Schema.Struct({ timezone: Schema.String, dayStartHour: Schema.Number }),
      execute: (learnerId) => sql`
        SELECT timezone, day_start_hour AS "dayStartHour" FROM learners WHERE id = ${learnerId}`
    })

    const hasWordsRow = SqlSchema.findOne({
      Request: Schema.BigInt,
      Result: Schema.Struct({ exists: Schema.Boolean }),
      execute: (deckId) => sql`
        SELECT EXISTS (SELECT 1 FROM words WHERE deck_id = ${deckId} AND deleted_at IS NULL) AS exists`
    })

    // The sort key is the fork count for "forks" and 0 for "new", so one row comparison serves both sorts.
    // `after` is the keyset: the comparison makes the page continue strictly after the cursor's deck.
    const listPublicRows = SqlSchema.findAll({
      Request: Schema.Struct({
        q: Schema.NullOr(Schema.String),
        termLang: Schema.NullOr(Schema.String),
        forks: Schema.Boolean,
        after: Schema.NullOr(PublicKeyset),
        limit: Schema.Number
      }),
      Result: PublicDeckRow,
      execute: ({ q, termLang, forks, after, limit }) => {
        const afterKey = after === null ? null : after.sortKey
        const afterAt = after === null ? null : new Date(after.publishedAt)
        const afterSlug = after === null ? null : after.slug

        return sql`
          SELECT d.id::text AS id, d.slug, d.title, d.description, d.term_lang AS "termLang",
                 d.meaning_lang AS "meaningLang", d.published_at AS "publishedAt", d.fork_count AS "forkCount",
                 (SELECT count(*)::int FROM words w WHERE w.deck_id = d.id AND w.deleted_at IS NULL) AS "wordCount",
                 l.name AS "ownerName", l.avatar_url AS "ownerAvatarUrl"
          FROM decks d
          JOIN learners l ON l.id = d.owner_id
          WHERE d.visibility = 'public' AND d.deleted_at IS NULL
            AND (${q}::text IS NULL OR strpos(lower(d.title), ${q}::text) > 0)
            AND (${termLang}::text IS NULL OR d.term_lang = ${termLang}::text)
            AND (${afterSlug}::text IS NULL
                 OR (CASE WHEN ${forks}::boolean THEN d.fork_count ELSE 0 END, d.published_at, d.id)
                    < (${afterKey}::int, ${afterAt}::timestamptz,
                       (SELECT a.id FROM decks a WHERE a.slug = ${afterSlug}::text)))
          ORDER BY CASE WHEN ${forks}::boolean THEN d.fork_count ELSE 0 END DESC, d.published_at DESC, d.id DESC
          LIMIT ${limit}`
      }
    })

    const findPublicRow = SqlSchema.findOneOption({
      Request: Schema.String,
      Result: PublicDeckRow,
      execute: (deckSlug) => sql`
        SELECT d.id::text AS id, d.slug, d.title, d.description, d.term_lang AS "termLang",
               d.meaning_lang AS "meaningLang", d.published_at AS "publishedAt", d.fork_count AS "forkCount",
               (SELECT count(*)::int FROM words w WHERE w.deck_id = d.id AND w.deleted_at IS NULL) AS "wordCount",
               l.name AS "ownerName", l.avatar_url AS "ownerAvatarUrl"
        FROM decks d
        JOIN learners l ON l.id = d.owner_id
        WHERE d.slug = ${deckSlug} AND d.visibility = 'public' AND d.deleted_at IS NULL`
    })

    const findLiveRow = SqlSchema.findOneOption({
      Request: Schema.String,
      Result: LiveDeckRow,
      execute: (deckSlug) => sql`
        SELECT id::text AS id, visibility, title, description, term_lang AS "termLang",
               meaning_lang AS "meaningLang"
        FROM decks WHERE slug = ${deckSlug} AND deleted_at IS NULL`
    })

    return DeckRepo.of({
      listPage: (learnerId, query: OwnedDeckQuery, now) =>
        Effect.gen(function* () {
          // One extra row tells whether a next page exists.
          const rows = yield* listPageRows({
            learnerId,
            now,
            q: query.q,
            termLang: query.termLang,
            order: query.order,
            after: Option.getOrNull(decodeLibraryCursor(query.cursor, query.order)),
            limit: query.limit + 1
          })
          const page = rows.slice(0, query.limit)
          const last = page.at(-1)
          const hasMore = rows.length > query.limit
          const nextCursor =
            hasMore && last !== undefined ? encodeLibraryCursor(query.order, last) : null
          const total = yield* libraryTotal(learnerId)
          const termLangs = yield* libraryTermLangs(learnerId)

          return {
            items: page.map((row) => ({ ...toDeck(row, now), wordCount: row.wordCount, dueCount: row.dueCount })),
            nextCursor,
            total: total.total,
            termLangs: termLangs.map((row) => row.termLang)
          } satisfies OwnedDeckPage
        }).pipe(Effect.orDie),

      findOwned: (learnerId, slug, now) =>
        findOwned({ learnerId, slug }).pipe(
          Effect.map(Option.map((row): OwnedDeck => ({ id: row.id, deck: toDeck(row, now) }))),
          Effect.orDie
        ),

      counts: (deckId, learnerId, now) =>
        countsOf({ deckId, learnerId, now }).pipe(
          Effect.map((row): DeckCounts => ({ wordCount: row.wordCount, dueCount: row.dueCount })),
          Effect.orDie
        ),

      insert: (learnerId, deck: NewDeck) =>
        insert({ learnerId, ...deck }).pipe(
          Effect.map((row): OwnedDeck => ({ id: row.id, deck: toDeck(row, deck.createdAt) })),
          Effect.orDie
        ),

      update: (deckId, patch, updatedAt) =>
        updateRow({ deckId, columns: deckColumns(patch, updatedAt) }).pipe(
          Effect.map((row) => toDeck(row, updatedAt)),
          Effect.orDie
        ),

      publish: (deckId, at) =>
        updateRow({ deckId, columns: visibilityColumns("public", at, at) }).pipe(
          Effect.map((row) => toDeck(row, at)),
          Effect.orDie
        ),

      unpublish: (deckId, at) =>
        updateRow({ deckId, columns: visibilityColumns("private", null, at) }).pipe(
          Effect.map((row) => toDeck(row, at)),
          Effect.orDie
        ),

      snooze: (deckId, snoozedAt, until) =>
        snoozeRow({ deckId, snoozedAt, until }).pipe(
          Effect.map((row) => toDeck(row, snoozedAt)),
          Effect.orDie
        ),

      unsnooze: (deckId, at) =>
        unsnoozeRow(deckId).pipe(
          Effect.map((row) => toDeck(row, at)),
          Effect.orDie
        ),

      studyClock: (learnerId) =>
        studyClockRow(learnerId).pipe(
          Effect.map((row): StudyClock => ({ timezone: row.timezone, dayStartHour: row.dayStartHour })),
          Effect.orDie
        ),

      incrementForkCount: (deckId) =>
        sql`UPDATE decks SET fork_count = fork_count + 1 WHERE id = ${deckId}`.pipe(Effect.asVoid, Effect.orDie),

      hasWords: (deckId) =>
        hasWordsRow(deckId).pipe(Effect.map((row) => row.exists), Effect.orDie),

      softDelete: (deckId, at) =>
        // Unpublished as well, so an admin undoing the delete doesn't silently republish it.
        sql`
          UPDATE decks
          SET deleted_at = ${new Date(at)}, visibility = 'private', published_at = NULL
          WHERE id = ${deckId} AND deleted_at IS NULL`.pipe(
          Effect.asVoid,
          Effect.orDie
        ),

      listPublic: (query: PublicDeckQuery): Effect.Effect<PublicDeckPage> =>
        Effect.gen(function* () {
          const forks = query.sort === "forks"
          // One extra row tells whether a next page exists.
          const rows = yield* listPublicRows({
            q: query.q,
            termLang: query.termLang,
            forks,
            after: Option.getOrNull(decodeCursor(PublicKeyset, query.cursor)),
            limit: query.limit + 1
          })
          const page = rows.slice(0, query.limit)
          const last = page.at(-1)
          const hasMore = rows.length > query.limit
          const nextCursor =
            hasMore && last !== undefined
              ? encodeCursor({
                  sortKey: forks ? last.forkCount : 0,
                  publishedAt: DateTime.toEpochMillis(last.publishedAt),
                  slug: last.slug
                })
              : null

          return { items: page.map(toPublicDeck), nextCursor } satisfies PublicDeckPage
        }).pipe(Effect.orDie),

      findPublic: (deckSlug) =>
        findPublicRow(deckSlug).pipe(
          Effect.map(Option.map((row): PublicDeckFound => ({ id: row.id, deck: toPublicDeck(row) }))),
          Effect.orDie
        ),

      findLive: (deckSlug) =>
        findLiveRow(deckSlug).pipe(
          Effect.map(Option.map((row): LiveDeck => ({
            id: row.id,
            visibility: row.visibility,
            title: row.title,
            description: row.description,
            termLang: row.termLang,
            meaningLang: row.meaningLang
          }))),
          Effect.orDie
        )
    })
  })
)
