import { Context, Data } from "effect"
import type { Effect } from "effect"

export interface Profile {
  readonly name: string
  readonly avatarUrl: string | null
}

export interface SsoSession {
  readonly subject: string
  readonly sessionId: string
  readonly name: string | null
  readonly email: string | null
  readonly avatarUrl: string | null
  readonly idToken: string
}

export class SsoUnreachable extends Data.TaggedError("SsoUnreachable")<{}> {}

export class SsoSignInFailed extends Data.TaggedError("SsoSignInFailed")<{ readonly reason: string }> {}

export class LogoutNoticeRejected extends Data.TaggedError("LogoutNoticeRejected")<{}> {}

export class SingleSignOn extends Context.Service<SingleSignOn, {
  readonly start: Effect.Effect<{ readonly url: string; readonly transaction: string }, SsoUnreachable>
  complete(input: {
    readonly callbackUrl: string
    readonly transaction: string
  }): Effect.Effect<SsoSession, SsoSignInFailed>
  signOutUrl(idToken: string | null): Effect.Effect<string, SsoUnreachable>
  verifyNotice(logoutToken: string): Effect.Effect<{ readonly sessionId: string }, LogoutNoticeRejected>
}>()("voca/identity/SingleSignOn") {}

export class Profiles extends Context.Service<Profiles, {
  of(subjects: ReadonlyArray<string>): Effect.Effect<ReadonlyMap<string, Profile>>
}>()("voca/identity/Profiles") {}
