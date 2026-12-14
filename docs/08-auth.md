# 08 — Authentication

## Flow: the platform's SSO, Authorization Code + PKCE, no cookies (FR-42, ADR 76)

```
Browser (fe)                              API (be, sso-sdk)                     SSO
  │ 1. POST /auth/sso/start ───────────────▶ discovery ───────────────────────────▶
  │ ◀── {url, transaction (encrypted)} ──────  (2 s; unreachable → 503)
  │ 2. keep the transaction in sessionStorage, go to url ─────────────────────────▶ sign-in
  │ 3. ◀──────────────── redirect /auth/callback?code&state ───────────────────────
  │ 4. POST /auth/sso {callbackUrl, transaction, timezone} ─▶
  │                                        5. decrypt, check state, POST /oauth/token ─▶
  │                                        6. check the ID token's signature and claims
  │                                        7. upsert the Learner by sso_sub
  │                                        8. issue access JWT + new family with the SSO's sid
  │ ◀── {accessToken, refreshToken, expiresIn, learner, idToken, email} ──
```

- The client secret and the PKCE verifier stay on the server: the browser only holds the encrypted transaction, valid for 30 minutes.
- **Registration is the first sign-in.** There is no separate signup in Voca.
- **Sign-out** revokes the family, then sends the browser to the SSO's sign-out page with the ID token as the hint, or to `/login` when the SSO can't be reached (ADR 77).
- **Logout notice:** the SSO POSTs a signed `logout_token` to `/api/auth/sso/logout-notice`; every token of that SSO session is revoked. An access token already out lives its 15 minutes at most.
- **Profiles:** the name and photo come from the SSO on request, cached for 1 minute, and are never stored (ADR 78).
- `POST /auth/google` is the old flow, removed at the end of FR-42.

## Tokens

| | Access token | Refresh token |
|---|---|---|
| Format | JWT, HS256, signed with `jose` | 32 random bytes, base64url. Opaque, not a JWT |
| Claims | `sub` (the learner's 8-character slug; JWTs are readable, so the internal ID is never placed in one), `iat`, `exp`, `iss: "voca"`, `aud: "voca-web-sso"` | — |
| Lifetime | 15 min | 30 days, sliding (renewed on every rotation) |
| Stored by the server | Nothing (stateless) | `sha256(token)`, `family_id`, `sso_sid`, `expires_at`, `used_at`, `revoked_at` |
| Stored by the client | `localStorage`, with its expiry, so a reload reuses it until it expires | `localStorage` |
| Sent as | `Authorization: Bearer` | JSON body to `/auth/refresh` |

Verification only accepts `algorithms: ["HS256"]`, and checks issuer and audience. Because the algorithm is fixed, `alg: none` and algorithm-confusion attacks are rejected.

The auth middleware resolves `sub` to the internal `learners.id` with one indexed lookup (`WHERE slug = $1`) per request. It provides the result as a `CurrentLearner` service to handlers.

### JWT or PASETO?

The recommendation is **JWT**.

PASETO v4 is a cleaner format with no algorithm choice to get wrong. However, JavaScript PASETO libraries see little maintenance (check `paseto` on npm before choosing it). `jose` is actively maintained and has zero dependencies. Pinning the algorithm closes the main JWT weakness. There is also only one service, so it shares a single HMAC secret; asymmetric keys would add nothing.

## Refresh rotation with reuse detection (FR-10)

```
POST /auth/refresh {refreshToken}
  row = SELECT … WHERE token_hash = sha256(token) FOR UPDATE
  ├─ none / expired / revoked / no SSO session → 401 RefreshTokenInvalid
  ├─ row.used_at IS NOT NULL (reuse!)  → UPDATE … SET revoked_at = now() WHERE family_id = row.family_id
  │                                      → 401 RefreshTokenInvalid   (attacker or victim both forced to re-login)
  └─ ok → UPDATE row SET used_at = now();
          INSERT new token (same family_id, expires_at = now() + 30d)
          → {accessToken, refreshToken}
```

- **Concurrent refreshes from several tabs:** without coordination, two tabs would refresh with the same token and trigger reuse detection. The frontend prevents this with the native **Web Locks API**: `navigator.locks.request("voca-refresh", …)`. Only one tab refreshes at a time. The others then read the new token from `localStorage` and receive a `storage` event.
- **Logout** revokes the token's family.
- The browser also keeps the SSO's ID token (`voca.idToken`) and the Learner's own email (`voca.email`) in `localStorage`, cleared with the tokens.
- **Purge:** `DELETE FROM refresh_tokens WHERE expires_at < now() - interval '7 days'`, run on boot and every 24 hours by an Effect `Schedule` inside the API process. No cron job is needed.

## Frontend handling
- The API client wraps each request: if a call returns `401 Unauthorized`, it refreshes once and retries once. If the server rejects the refresh token (`RefreshTokenInvalid`), it clears storage and goes to `/login`. A network or server error keeps the tokens and fails only that call, so the next call tries again.
- A refresh is also started proactively when `exp − now < 60 s`.

## Trade-off of not using cookies (accepted)

A refresh token in `localStorage` can be read by any script that runs on the page (XSS). An `HttpOnly` cookie would hide it from scripts, but the requirement is to avoid cookies. Mitigations:

1. **A strict CSP** in `fe/public/_headers`:
   ```
   default-src 'self'; script-src 'self'; connect-src 'self'; img-src 'self' https://*.googleusercontent.com; style-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'
   ```
   It allows no third-party scripts and no inline scripts. The API is same-origin (`/api`), so `connect-src` needs nothing beyond `'self'`.
2. **React escaping.** `dangerouslySetInnerHTML` is never used, and readings are rendered as `<ruby>` elements, not as HTML strings.
3. **Rotation and reuse detection**, which limit how long a stolen token is useful.
4. **A short access-token lifetime** (15 min).
