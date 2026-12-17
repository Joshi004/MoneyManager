# Install the app on the iPhone

The app is a PWA: installed from Safari, it opens full screen from the home screen and keeps a copy of your data on the phone.

1. On the iPhone, open **Safari** (not Chrome) and go to `https://money-manager.<subdomain>.workers.dev`.
2. Log in with Google (your Gmail). The app opens.
3. Tap **Share** (square with an arrow) › **Add to Home Screen**. The name is **Money** with the ₹ icon. **Add**.
4. Open it from the icon: full screen, no Safari address bar. The installed app keeps its own login separate from Safari, so it asks for Google once more; afterwards you land back in the app.

## Day to day

- **Data on open:** the last-known data shows at once, then refreshes; the header says "Updated N min ago". Tap ↻ to refresh.
- **Offline:** you can read cached data; saving says "You're offline — try again when connected" (offline entry comes in Phase 13).
- **Login expiry:** after the Access session ends (7 days) the app shows "Session expired — log in again". Tap **Log in again**; Google usually remembers you.
- **Updates:** after a deploy, "New version available" appears. Tap **Reload**.

## If something goes wrong

- **Login loop or a blank page after Google:** close the app fully (swipe it away) and open it again. If it persists, use the app in a Safari tab and tell the agent (PLAN 2.17 lists the fallbacks).
- **Blank white page after a deploy:** close the app fully and reopen it (in a desktop browser: Cmd+Shift+R). A stale page cached before the service worker existed can reference files the deploy replaced.
- **Start fresh:** delete the home-screen icon, then Settings › Safari › Advanced › Website Data › remove the site, and install again.
