/*
 * Outgoing email (verification and password reset links).
 * With RESEND_API_KEY set, sends through Resend (https://resend.com); any provider
 * with an HTTP API would do. Without a key (local dev) the email is logged to the
 * console instead, so the links can be clicked from the terminal.
 */

export interface Email {
  to: string
  subject: string
  text: string
}

export async function sendEmail(env: Env, email: Email): Promise<void> {
  const key = (env as Env & { RESEND_API_KEY?: string }).RESEND_API_KEY
  if (!key) {
    console.log(`\n[email to ${email.to}] ${email.subject}\n${email.text}\n`)
    return
  }
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: env.EMAIL_FROM,
      to: email.to,
      subject: email.subject,
      text: email.text,
    }),
  })
  if (!res.ok) throw new Error(`Email provider returned ${res.status}`)
}

export const verificationEmail = (to: string, url: string): Email => ({
  to,
  subject: 'Confirm your email for Spanreed',
  text: `Welcome to Spanreed.\n\nConfirm your email address by opening this link:\n${url}\n\nIf you didn't create an account, you can ignore this email.`,
})

export const resetEmail = (to: string, url: string): Email => ({
  to,
  subject: 'Reset your Spanreed password',
  text: `Someone (hopefully you) asked to reset your Spanreed password.\n\nChoose a new one here (the link works for one hour):\n${url}\n\nIf you didn't ask, ignore this email; your password stays the same. Your writing is never affected by a password reset.`,
})
