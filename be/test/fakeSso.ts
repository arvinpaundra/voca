import { Redacted } from "effect"
import * as jose from "jose"
import type { SsoOptions } from "../src/identity/infrastructure/sso.ts"

export interface Person {
  readonly subject: string
  readonly name: string
  readonly email: string
  readonly pictureUrl: string | null
}

interface PendingCode {
  readonly person: Person
  readonly sid: string
  readonly codeChallenge: string
  readonly nonce: string | null
}

export const ISSUER = "https://sso.test"

const CLIENT_ID = "voca"
const CLIENT_SECRET = "client-secret-client-secret-client-secret"
const REDIRECT_URI = "http://localhost:5173/auth/callback"
const LOGOUT_EVENT = "http://schemas.openid.net/event/backchannel-logout"

export const makeFakeSso = async () => {
  const { privateKey, publicKey } = await jose.generateKeyPair("ES256", { extractable: true })
  const stranger = await jose.generateKeyPair("ES256")
  const publicJwk = await jose.exportJWK(publicKey)

  const codes = new Map<string, PendingCode>()
  const linked = new Map<string, Person>()
  const lookups: Array<ReadonlyArray<string>> = []
  let down = false

  const nowSeconds = () => Math.floor(Date.now() / 1000)

  const sign = (claims: jose.JWTPayload, typ = "JWT", key: CryptoKey = privateKey) =>
    new jose.SignJWT(claims)
      .setProtectedHeader({ alg: "ES256", kid: "key-1", typ })
      .sign(key)

  const authenticates = (request: Request) =>
    request.headers.get("authorization") === `Basic ${btoa(`${CLIENT_ID}:${CLIENT_SECRET.replaceAll("-", "%2D")}`)}`

  const discovery = () =>
    Response.json({
      issuer: ISSUER,
      authorization_endpoint: `${ISSUER}/authorize`,
      token_endpoint: `${ISSUER}/oauth/token`,
      end_session_endpoint: `${ISSUER}/logout`,
      jwks_uri: `${ISSUER}/keys`,
      response_types_supported: ["code"],
      subject_types_supported: ["public"],
      id_token_signing_alg_values_supported: ["ES256"]
    })

  const exchange = async (request: Request) => {
    if (!authenticates(request)) return Response.json({ error: "invalid_client" }, { status: 401 })

    const form = new URLSearchParams(await request.text())
    const code = form.get("code") ?? ""
    const pending = codes.get(code)
    codes.delete(code)

    const verifier = new TextEncoder().encode(form.get("code_verifier") ?? "")
    const challenge = jose.base64url.encode(new Uint8Array(await crypto.subtle.digest("SHA-256", verifier)))

    if (pending === undefined || pending.codeChallenge !== challenge) {
      return Response.json({ error: "invalid_grant" }, { status: 400 })
    }

    const { person, sid, nonce } = pending
    const base = { iss: ISSUER, sub: person.subject, aud: CLIENT_ID, iat: nowSeconds(), exp: nowSeconds() + 600 }

    return Response.json({
      token_type: "Bearer",
      expires_in: 600,
      access_token: await sign(base),
      id_token: await sign({
        ...base,
        nonce,
        sid,
        name: person.name,
        email: person.email,
        email_verified: true,
        ...(person.pictureUrl === null ? {} : { picture: person.pictureUrl })
      })
    })
  }

  const lookUp = async (request: Request) => {
    if (!authenticates(request)) {
      return Response.json({ _tag: "InvalidClient", message: "refused" }, { status: 401 })
    }

    const { subjects } = (await request.json()) as { readonly subjects: ReadonlyArray<string> }
    lookups.push(subjects)

    const accounts = subjects.flatMap((subject) => {
      const person = linked.get(subject)

      return person === undefined ? [] : [{ subject, name: person.name, pictureUrl: person.pictureUrl }]
    })

    return Response.json({ accounts })
  }

  const fetch: NonNullable<SsoOptions["fetch"]> = async (input, init) => {
    if (down) return Promise.reject(new TypeError("the SSO is down"))

    const request = new Request(input, init)

    switch (new URL(request.url).pathname) {
      case "/.well-known/openid-configuration":
        return discovery()
      case "/keys":
        return Response.json({ keys: [{ ...publicJwk, kid: "key-1", alg: "ES256", use: "sig" }] })
      case "/oauth/token":
        return exchange(request)
      case "/api/accounts/lookup":
        return lookUp(request)
      default:
        return new Response("not found", { status: 404 })
    }
  }

  const options: SsoOptions = {
    issuer: ISSUER,
    clientId: CLIENT_ID,
    clientSecret: Redacted.make(CLIENT_SECRET),
    redirectUri: REDIRECT_URI,
    transactionSecret: Redacted.make("transaction-secret-transaction-secret"),
    fetch
  }

  return {
    options,
    lookups,

    setDown: (value: boolean) => {
      down = value
    },

    link: (person: Person) => {
      linked.set(person.subject, person)
    },

    unlink: (subject: string) => {
      linked.delete(subject)
    },

    reset: () => {
      down = false
      codes.clear()
      linked.clear()
      lookups.length = 0
    },

    authorize: (url: string, person: Person, sid: string) => {
      const params = new URL(url).searchParams
      const code = crypto.randomUUID()

      codes.set(code, {
        person,
        sid,
        codeChallenge: params.get("code_challenge") ?? "",
        nonce: params.get("nonce")
      })
      linked.set(person.subject, person)

      const callback = new URL(params.get("redirect_uri") ?? REDIRECT_URI)
      callback.searchParams.set("code", code)
      callback.searchParams.set("state", params.get("state") ?? "")

      return callback.href
    },

    cancel: (url: string) => {
      const params = new URL(url).searchParams
      const callback = new URL(params.get("redirect_uri") ?? REDIRECT_URI)
      callback.searchParams.set("error", "access_denied")
      callback.searchParams.set("state", params.get("state") ?? "")

      return callback.href
    },

    logoutToken: (subject: string, sid: string, signer: "sso" | "stranger" = "sso") =>
      sign(
        {
          iss: ISSUER,
          sub: subject,
          aud: CLIENT_ID,
          iat: nowSeconds(),
          exp: nowSeconds() + 120,
          jti: crypto.randomUUID(),
          sid,
          events: { [LOGOUT_EVENT]: {} }
        },
        "logout+jwt",
        signer === "sso" ? privateKey : stranger.privateKey
      )
  }
}
