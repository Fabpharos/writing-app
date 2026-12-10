import { betterAuth } from 'better-auth'
import { bearer, captcha } from 'better-auth/plugins'
import { resetEmail, sendEmail, verificationEmail } from './email'
import { purgeUserData } from './purge'

export const allowedOrigins = (env: Env) => env.ALLOWED_ORIGINS.split(',').map((o) => o.trim())

/**
 * Better Auth, configured per request (D1 is only reachable through the request's env).
 * Keep the options in step with scripts/auth-schema.mjs, which generates the tables.
 */
const turnstileSecret = (env: Env) =>
  (env as Env & { TURNSTILE_SECRET_KEY?: string }).TURNSTILE_SECRET_KEY || undefined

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
      // Off by default: unverified accounts can still sync, but get a reminder.
      requireEmailVerification: String(env.REQUIRE_EMAIL_VERIFICATION) === 'true',
      resetPasswordTokenExpiresIn: 60 * 60,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: async ({ user, url }) => {
        await sendEmail(env, resetEmail(user.email, url))
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      autoSignInAfterVerification: true,
      sendVerificationEmail: async ({ user, url }) => {
        await sendEmail(env, verificationEmail(user.email, url))
      },
    },
    user: {
      // Deleting an account erases the user's server-side data first (see purge.ts).
      // Requires the password, sent with the request.
      deleteUser: {
        enabled: true,
        beforeDelete: async (user) => {
          await purgeUserData(env, user.id)
        },
      },
    },
    session: {
      expiresIn: 60 * 60 * 24 * 60, // 60 days: writers shouldn't get signed out mid-draft
      updateAge: 60 * 60 * 24,
    },
    // Clients send `Authorization: Bearer <token>` instead of cookies, which works
    // the same from the web app, the desktop app and any other origin.
    plugins: [
      bearer(),
      // Bot protection on account creation and reset emails, when a Turnstile key is set.
      // (Sign-in is protected by the rate limiter instead, to keep it frictionless.)
      ...(turnstileSecret(env)
        ? [
            captcha({
              provider: 'cloudflare-turnstile',
              secretKey: turnstileSecret(env)!,
              endpoints: ['/sign-up/email', '/request-password-reset'],
            }),
          ]
        : []),
    ],
  })
}

export type Auth = ReturnType<typeof createAuth>
