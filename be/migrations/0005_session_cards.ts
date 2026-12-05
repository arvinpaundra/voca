import { Effect } from "effect"
import { SqlClient } from "effect/sql"

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient

  yield* sql`DROP INDEX session_questions_session_id_word_id_attempt_idx`
  yield* sql`DROP INDEX one_pending_per_word`
  yield* sql`CREATE UNIQUE INDEX ON session_questions (session_id, word_id, drill, attempt)`
  yield* sql`CREATE UNIQUE INDEX one_pending_per_card ON session_questions (session_id, word_id, drill) WHERE answered_at IS NULL`

  yield* sql`DROP INDEX reviews_session_id_word_id_idx`
  yield* sql`CREATE UNIQUE INDEX ON reviews (session_id, word_id, drill)`
})
