import { BunHttpServer, BunRuntime } from "@effect/platform-bun"
import { Console, Effect, Layer, Logger } from "effect"
import { HttpRouter } from "effect/http"
import { makeApiLayer } from "./app.ts"
import { formatReport, linkAccounts } from "./identity/application/linkAccounts.ts"
import { AccountLinksLive } from "./identity/infrastructure/accountLinks.ts"
import { GoogleOAuthLive } from "./identity/infrastructure/googleOAuth.ts"
import { RefreshTokensLive } from "./identity/infrastructure/refreshTokens.ts"
import { SsoLive } from "./identity/infrastructure/sso.ts"
import { AppConfig } from "./shared/config.ts"
import { DbLive } from "./shared/db.ts"
import { TransactionLive } from "./shared/transaction.ts"
import { migrate } from "../migrations/index.ts"

// One JSON object per line: the cluster's log collector stores each line as one entry and indexes its fields,
// so the default multi-line output would split one request into several unrelated entries.
const JsonLogs = Logger.layer([Logger.consoleJson])

const migrateOnly = Effect.gen(function* () {
  yield* migrate
  yield* Effect.logInfo("voca-api: migrations applied")
})

const linkOnly = Effect.gen(function* () {
  const apply = process.argv.includes("--apply")
  const accounts = yield* Effect.tryPromise(() => Bun.stdin.text())
  const report = yield* linkAccounts({ accounts, apply })

  yield* Console.log(formatReport(report, apply))
}).pipe(Effect.provide(Layer.mergeAll(AccountLinksLive, RefreshTokensLive, TransactionLive)))

const serve = Effect.gen(function* () {
  const config = yield* AppConfig
  const { port, jwtSecret, beanstalkdHost, beanstalkdPort, beanstalkdTube } = config
  const sso = SsoLive({
    issuer: config.ssoIssuer,
    clientId: config.ssoClientId,
    clientSecret: config.ssoClientSecret,
    redirectUri: config.ssoRedirectUri,
    transactionSecret: jwtSecret
  })
  const beanstalk = { host: beanstalkdHost, port: beanstalkdPort, tube: beanstalkdTube }
  yield* Effect.logInfo(`voca-api: serving on :${port}`)

  const server = HttpRouter.serve(makeApiLayer({ jwtSecret, beanstalk }).pipe(Layer.provide(Layer.mergeAll(GoogleOAuthLive, sso)))).pipe(
    Layer.provide(BunHttpServer.layer({ port }))
  )

  return yield* Layer.launch(server)
})

// The server never migrates: the release runs `voca-api migrate` as a Job and rolls out only once it succeeds,
// so a failed migration never reaches a serving pod.
if (process.argv[2] === "migrate") {
  BunRuntime.runMain(
    migrateOnly.pipe(
      Effect.provide(DbLive),
      Effect.provide(JsonLogs)
    )
  )
} else if (process.argv[2] === "link-accounts") {
  BunRuntime.runMain(linkOnly.pipe(Effect.provide(DbLive)))
} else {
  BunRuntime.runMain(
    serve.pipe(
      Effect.provide(DbLive),
      Effect.provide(JsonLogs)
    )
  )
}
