# Cloudflare Access: Google login in front of the app

The app at `https://money-manager.<subdomain>.workers.dev` is behind Cloudflare Access: every request (pages and API) needs a Google login with the owner's email. The Worker also verifies the Access token itself (DESIGN.md §11). Set up on 2026-12-17; dashboard labels change, so follow the nearest match.

## 1. Zero Trust team (once per Cloudflare account)

1. Open <https://one.dash.cloudflare.com> (or Cloudflare dashboard › **Zero Trust**).
2. Choose the **Zero Trust Free** plan (up to 50 users). Cloudflare asks for a payment method; the Free plan isn't charged. Nothing is billed unless you upgrade or turn on a paid add-on.
3. **Settings** › **Team domain**: the team name gives the login domain `<team>.cloudflareaccess.com`. Ours: `techsergy`. The team covers every app you protect in this account, so name it after you, not this app. Renaming it later means updating the Google client's URIs.

## 2. Google as a login method

1. Create the Google client first: [google-oauth.md](google-oauth.md).
2. Zero Trust › **Integrations** › **Identity providers** › **Add an identity provider** › **Google**.
   - Name `Google`; **App ID** = Client ID; **Client secret** = Client secret. Leave the optional claims empty. **Save**.
3. Click **Test** on the Google row → "Your connection works!" with your name and email.

## 3. Protect the Worker (after the first deploy)

1. Cloudflare dashboard › **Workers & Pages** › `money-manager` › **Access** › **Protect this Worker behind Access**.
   - Scope **All traffic**. The dialog needs a policy: pick **Cloudflare account** as a placeholder (never **Email domain**: for Gmail that admits every Gmail user). **Apply Access**.
2. Copy the **AUD tag** from **Application values** into `ACCESS_AUD` in `apps/api/wrangler.jsonc`, set `ACCESS_TEAM_DOMAIN`, and redeploy (`pnpm run deploy`).
3. Zero Trust › **Access controls** › **Policies** › **Add a policy**: name `Owner only`, action **Allow**, include **Emails** = your Gmail. Save.
4. Back on the Worker's **Access** tab › **Manage access**: add **Owner only**, remove the placeholder, session duration **7 days** (this dialog's maximum). **Save changes**.
5. **Manage Access app** › **Login methods**: turn off **Accept all available identity providers**, select **Google** only, turn on **Apply instant authentication**. **Save**.
6. Optional: the app's **Policy tester** shows Allowed for your email and Blocked for others.

## 4. Tell the Worker who the owner is

```sh
pnpm wrangler secret put OWNER_EMAIL
```

Type your Gmail at the prompt (input is hidden). The command takes the secret's *name* (`OWNER_EMAIL`); the value is asked for. Check with `pnpm wrangler secret list`.

## Check

- A private window → the app address → Google → the app opens.
- Another Google account → "You don't have access".
- `curl -i https://<app address>/api/accounts` → a 302 to the login page, no data.

## Later

- Revoke sessions: Zero Trust › the user, or the application › revoke.
- More people: add their emails to the policy (each uses a seat; 50 free). The app itself is single-user (SPEC §4); see DESIGN.md §11.
