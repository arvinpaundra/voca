export const REFRESH_KEY = "voca.refreshToken"
export const ACCESS_KEY = "voca.accessToken"
export const ACCESS_EXPIRES_KEY = "voca.accessExpiresAt"

export const ID_TOKEN_KEY = "voca.idToken"
export const EMAIL_KEY = "voca.email"

type TokenStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">

const REFRESH_MARGIN_MS = 60_000

export const createTokenStore = (storage: TokenStorage) => {
  const readExpiresAt = (): number | null => {
    const raw = storage.getItem(ACCESS_EXPIRES_KEY)
    if (raw === null) return null

    const value = Number(raw)
    return Number.isFinite(value) ? value : null
  }

  return {
    getRefresh: (): string | null => storage.getItem(REFRESH_KEY),
    setRefresh: (token: string): void => storage.setItem(REFRESH_KEY, token),
    getAccess: (): string | null => storage.getItem(ACCESS_KEY),

    setAccess: (token: string, expiresIn: number, now: number): void => {
      storage.setItem(ACCESS_KEY, token)
      storage.setItem(ACCESS_EXPIRES_KEY, String(now + expiresIn * 1000))
    },

    needsRefresh: (now: number): boolean => {
      if (storage.getItem(ACCESS_KEY) === null) return true

      const expiresAt = readExpiresAt()
      if (expiresAt === null) return true

      return expiresAt - now < REFRESH_MARGIN_MS
    },

    setSsoIdentity: (idToken: string, email: string | null): void => {
      storage.setItem(ID_TOKEN_KEY, idToken)
      if (email === null) storage.removeItem(EMAIL_KEY)
      else storage.setItem(EMAIL_KEY, email)
    },

    getIdToken: (): string | null => storage.getItem(ID_TOKEN_KEY),
    getEmail: (): string | null => storage.getItem(EMAIL_KEY),

    clear: (): void => {
      storage.removeItem(REFRESH_KEY)
      storage.removeItem(ACCESS_KEY)
      storage.removeItem(ACCESS_EXPIRES_KEY)
      storage.removeItem(ID_TOKEN_KEY)
      storage.removeItem(EMAIL_KEY)
    }
  }
}
