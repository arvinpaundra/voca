import { Effect } from "effect"
import { SqlClient } from "effect/sql"

export default Effect.gen(function* () {
  const sql = yield* SqlClient.SqlClient

  yield* sql`
    ALTER TABLE learners
      ADD COLUMN sso_sub text,
      ALTER COLUMN google_sub DROP NOT NULL,
      ALTER COLUMN email DROP NOT NULL,
      ALTER COLUMN name DROP NOT NULL`
  yield* sql`CREATE UNIQUE INDEX learners_sso_sub ON learners (sso_sub) WHERE deleted_at IS NULL`

  yield* sql`ALTER TABLE refresh_tokens ADD COLUMN sso_sid text`
  yield* sql`CREATE INDEX ON refresh_tokens (sso_sid)`
})
