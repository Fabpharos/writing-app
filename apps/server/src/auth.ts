import { betterAuth } from 'better-auth'
import { bearer } from 'better-auth/plugins'

export const allowedOrigins = (env: Env) => env.ALLOWED_ORIGINS.split(',').map((o) => o.trim())

/**
 * Better Auth, configured per request (D1 is only reachable through the request's env).
 * Keep the options in step with scripts/auth-schema.mjs, which generates the tables.
 */
export function createAuth(env: Env) {
  return betterAuth({
    database: env.DB,
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
    basePath: '/api/auth',
    trustedOrigins: allowedOrigins(env),
    emailAndPassword: {
      enabled: true,
      minPasswordLength: 10,
    },
    session: {
      expiresIn: 60 * 60 * 24 * 60, // 60 days: writers shouldn't get signed out mid-draft
      updateAge: 60 * 60 * 24,
    },
    // Clients send `Authorization: Bearer <token>` instead of cookies, which works
    // the same from the web app, the desktop app and any other origin.
    plugins: [bearer()],
  })
}

export type Auth = ReturnType<typeof createAuth>
