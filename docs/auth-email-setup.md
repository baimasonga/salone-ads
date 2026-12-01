# Branded sign-up and password emails (iderra.com)

Supabase Auth sends sign-up confirmations, password resets, magic links,
invitations and email-change messages. Out of the box they come from
`Supabase Auth <noreply@mail.app.supabase.io>` with a "powered by Supabase"
footer. This guide sends them from `no-reply@iderra.com` through the same
Cloudflare Email Service account the app already uses, with the branded
templates in `supabase/templates/`.

No app deploy is needed: everything below is configuration in Cloudflare and
the Supabase dashboard, so it works even while a server release is waiting on
database migrations.

## Why SMTP and not a Send Email hook

Cloudflare Email Service exposes SMTP (`smtp.mx.cloudflare.net:465`), so
Supabase can hand mail straight to Cloudflare. A Send Email hook would route
every sign-up through our container, so sign-ups would fail whenever the
container is asleep, deploying or down. SMTP keeps sign-up independent of the
app server.

## 1. Make sure iderra.com can send (Cloudflare)

1. Cloudflare dashboard → **Compute → Email Service → Email Sending**.
2. If `iderra.com` is not listed, click **Onboard Domain**, pick `iderra.com`
   and confirm. Cloudflare adds the records itself (zone must be on Cloudflare):
   - `MX  cf-bounce.iderra.com → route1/2/3.mx.cloudflare.net`
   - `TXT cf-bounce.iderra.com "v=spf1 include:_spf.mx.cloudflare.net ~all"` (SPF)
   - `TXT cf-bounce._domainkey.iderra.com` (DKIM key from Cloudflare)
   - `TXT _dmarc.iderra.com "v=DMARC1; p=reject;"` (only if no DMARC record exists)
3. Wait until the domain shows as verified (usually 5 to 15 minutes).
4. Optional but recommended: if you add a DMARC record yourself, start with
   `v=DMARC1; p=quarantine; rua=mailto:dmarc@iderra.com` and move to
   `p=reject` once reports look clean.

## 2. Create an SMTP token (Cloudflare)

1. Cloudflare dashboard → **My Profile → API Tokens → Create Token →
   Create Custom Token**.
2. Name: `Supabase Auth SMTP`. Permissions: **Account → Email Sending → Edit**,
   limited to the Iderra account. Create it and copy the token once.
   (Use a separate token from the app's `CLOUDFLARE_EMAIL_API_TOKEN` so either
   can be rotated alone.)

## 3. Point Supabase Auth at Cloudflare SMTP

Supabase dashboard → project `rffjehmbrycztiekcyho` →
**Authentication → Emails → SMTP Settings** → turn on **Enable custom SMTP**:

| Field | Value |
| --- | --- |
| Sender email | `no-reply@iderra.com` |
| Sender name | `Hyderra` (or `Iderra`, whichever name customers know) |
| Host | `smtp.mx.cloudflare.net` |
| Port | `465` |
| Username | `api_token` (literally this text) |
| Password | the token from step 2 |
| Minimum interval between emails | leave the default |

Save. Then **Authentication → Rate Limits** → raise "Rate limit for sending
emails" from the custom-SMTP default (30 per hour) to what launch traffic
needs, for example 200 per hour.

## 4. Paste the branded templates

Supabase dashboard → **Authentication → Emails → Templates**. For each tab,
set the subject and replace the body with the file's full contents:

| Tab | Subject | File |
| --- | --- | --- |
| Confirm signup | `Confirm your Hyderra email` | `supabase/templates/confirm-signup.html` |
| Invite user | `You have been invited to Hyderra` | `supabase/templates/invite-user.html` |
| Magic link | `Your Hyderra sign-in link` | `supabase/templates/magic-link.html` |
| Change email address | `Confirm your new Hyderra email` | `supabase/templates/change-email.html` |
| Reset password | `Reset your Hyderra password` | `supabase/templates/reset-password.html` |
| Reauthentication | `Your Hyderra verification code` | `supabase/templates/reauthentication.html` |

Save each tab. The `{{ .ConfirmationURL }}`, `{{ .Email }}`, `{{ .NewEmail }}`
and `{{ .Token }}` placeholders are filled in by Supabase.

## 5. Check the URL settings

**Authentication → URL Configuration**: Site URL should be the live app
(for example `https://iderra.com`), and **Redirect URLs** must include it
(`https://iderra.com/**`). Sign-up passes `window.location.origin` as the
redirect, so any origin users sign up from must be listed.

## 6. Test

1. Sign up on the live site with a fresh address (Gmail plus-addressing works:
   `you+test1@gmail.com`).
2. The email should come from **Hyderra &lt;no-reply@iderra.com&gt;** with the
   branded layout and no Supabase footer.
3. In Gmail, open **⋮ → Show original**: SPF, DKIM and DMARC should all say
   `PASS`.
4. Click the button and confirm you land back in the app signed in.
5. Repeat with **Forgot password**.

If the email never arrives, Supabase dashboard → **Logs → Auth** shows the SMTP
error. `535` means the token or username is wrong; a sender error means
`iderra.com` is not onboarded in Email Sending yet.

## Limits worth knowing

- The button link still goes through `rffjehmbrycztiekcyho.supabase.co`
  before redirecting to the app. Showing `iderra.com` in the link itself needs
  Supabase's paid Custom Domain add-on (for example `auth.iderra.com`).
- Turning custom SMTP off sends Supabase's default emails again; the templates
  stay saved.
