import { Effect, Layer } from "effect"
import type { SqlClient } from "effect/sql"
import { AccountLinks } from "../application/linkAccounts.ts"

const notImplemented = Effect.die("not implemented: LS")

export const AccountLinksLive: Layer.Layer<AccountLinks, never, SqlClient.SqlClient> = Layer.succeed(
  AccountLinks,
  AccountLinks.of({
    unlinked: notImplemented,
    holderOf: () => notImplemented,
    link: () => notImplemented,
    retire: () => notImplemented
  })
)
