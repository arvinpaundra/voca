import { Effect, Layer } from "effect"
import type { Redacted } from "effect"
import { Profiles, SingleSignOn } from "../application/ssoPorts.ts"

export interface SsoOptions {
  readonly issuer: string
  readonly clientId: string
  readonly clientSecret: Redacted.Redacted<string>
  readonly redirectUri: string
  readonly transactionSecret: Redacted.Redacted<string>
  readonly fetch?: (input: string | URL | Request, init?: RequestInit) => Promise<Response>
}

const notImplemented = Effect.die("not implemented: IB")

export const SsoLive = (_options: SsoOptions): Layer.Layer<SingleSignOn | Profiles> =>
  Layer.mergeAll(
    Layer.succeed(
      SingleSignOn,
      SingleSignOn.of({
        start: notImplemented,
        complete: () => notImplemented,
        signOutUrl: () => notImplemented,
        verifyNotice: () => notImplemented
      })
    ),
    Layer.succeed(
      Profiles,
      Profiles.of({
        of: () => notImplemented
      })
    )
  )
