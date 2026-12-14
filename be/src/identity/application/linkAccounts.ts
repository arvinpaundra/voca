import { Context, Effect } from "effect"
import type { Option } from "effect"
import type { Transaction } from "../../shared/transaction.ts"
import type { RefreshTokens } from "./ports.ts"

export type UnlinkedReason = "no SSO account" | "email not confirmed" | "already has decks"

export interface LinkReport {
  readonly linked: ReadonlyArray<{ readonly slug: string; readonly email: string }>
  readonly unlinked: ReadonlyArray<{ readonly slug: string; readonly email: string; readonly reason: UnlinkedReason }>
}

export class AccountLinks extends Context.Service<AccountLinks, {
  readonly unlinked: Effect.Effect<ReadonlyArray<{ readonly id: bigint; readonly slug: string; readonly email: string }>>
  holderOf(subject: string): Effect.Effect<Option.Option<{ readonly id: bigint; readonly hasDecks: boolean }>>
  link(id: bigint, subject: string): Effect.Effect<void>
  retire(id: bigint, at: number): Effect.Effect<void>
}>()("voca/identity/AccountLinks") {}

export const linkAccounts = (_input: {
  readonly accounts: string
  readonly apply: boolean
}): Effect.Effect<LinkReport, never, AccountLinks | RefreshTokens | Transaction> => Effect.die("not implemented: LS")

export const formatReport = (_report: LinkReport, _apply: boolean): string => "not implemented: LS"
