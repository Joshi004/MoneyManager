# Google login client (for Cloudflare Access)

Cloudflare Access signs you in with Google. For that, Google needs an OAuth client that names Cloudflare as an allowed redirect. Set up once; free, no billing.

Done on 2026-12-17 for team `techsergy`. Google's console changes often: if a label differs, look for the nearest match.

## Steps

1. Open <https://console.cloud.google.com>. Click the project picker (top bar, next to the Google Cloud logo) › **New project**.
   - Name: e.g. `TechsergyMoneyLogin`. Organization: **No organization**. **Create**.
   - Use a **separate project**: changing another project's login screen (e.g. one used for YouTube uploads) can break that app.
   - Ignore any free-trial "Upgrade" prompt: the login client needs no billing.
2. Select the new project in the picker and check the top bar shows it.
3. Search for **Google Auth Platform** › **Get started**:
   - **App information:** app name (shown on Google's sign-in screen; any name), user support email = your Gmail.
   - **Audience:** **External**.
   - **Contact information:** your Gmail (Google's notices about the project).
   - Agree to the policy › **Create**.
4. **Clients** › **Create client**:
   - Application type: **Web application**. Name: `Cloudflare Access`.
   - Authorised JavaScript origins: `https://<team>.cloudflareaccess.com`
   - Authorised redirect URIs: `https://<team>.cloudflareaccess.com/cdn-cgi/access/callback`
   - **Create**. Copy the **Client ID** and **Client secret** (the client page also has a copy button for the secret, and **Add secret** to make a new one).
5. Leave the publishing status as **Testing**. Access only asks Google for name and email, so logins don't expire after 7 days and you don't need to list test users.

Never paste the client secret into the repository or a chat: it goes only into Cloudflare (next guide).

## If something goes wrong

- `redirect_uri_mismatch` on login: the redirect URI must match the team domain exactly (no trailing slash).
- Renamed the Zero Trust team? Update both URIs here.
