# Mac SMS sweep: send the bank SMS the Shortcut missed

Phase 10b (SPEC §6.7 channel 2, v0.29). The iPhone Shortcut (`iphone-shortcut.md`) sends each bank SMS as it arrives, but it can miss some: the automation didn't fire, there was no location, or the phone had no signal. The sweep covers these from the Mac:
- run `pnpm sms:sweep` whenever you like (once a day, a week or a month);
- type how many days back to look;
- it reads those days from the Messages database, applies the Shortcut's filter, and shows how many messages it found (and lists them if you ask);
- after you confirm, it sends them to the Inbox.

The server skips every message it already has, so only the missed ones arrive, as pending items for your review. Running it again over the same days adds nothing. Nothing runs by itself, and nothing reaches the ledger until you confirm it.

**Checked against:** Apple's support pages on 2026-12-21:
- [Forward text messages from your iPhone to other devices](https://support.apple.com/en-us/102545);
- [Change Privacy & Security settings on Mac](https://support.apple.com/guide/mac-help/change-privacy-security-settings-on-mac-mchl211c911f/mac) (macOS 27).

If your Mac or iPhone shows other labels, follow the nearest match and update this page.

## Before you start

- **The service token from Phase 10a.** You need its **Client ID** and **Client Secret** (from your password manager). The sweep keeps them in your login Keychain, nowhere else.
- **Bank SMS reach the Mac.** Choose one:
  - **Text Message Forwarding:** on the iPhone, **Settings › Apps › Messages › Text Message Forwarding** › turn on your Mac. Both devices must be signed in to the same Apple Account with iMessage on.
  - **Messages in iCloud:** with it on, forwarding is built in.

  To check, open Messages on the Mac and look for a recent bank SMS.
- **The repo is installed:** run `pnpm install` once after pulling this phase.

## 1. Give your terminal Full Disk Access (once)

macOS protects the Messages database (`~/Library/Messages/chat.db`). The app you run commands in needs Full Disk Access to read it.

1. Apple menu › **System Settings** › **Privacy & Security** › **Full Disk Access**.
2. Click **+**, select the app you run `pnpm` in, then click **Open**:
   - **Terminal** (in Applications › Utilities);
   - or **iTerm**;
   - or **Cursor**, if you use its built-in terminal.
3. Make sure its switch is on. Enter your password if asked.
4. **Quit and reopen that app.** The access applies only after a restart.

Full Disk Access lets every command run in that app read your files. The sweep itself only opens the Messages database, read-only. From macOS 27.3, adding an app may offer **Choose Folder** or **Choose Apps** to grant less than full access. If you try that, choose the folder `~/Library/Messages`. If the sweep still says it can't read the database, give full access instead.

## 2. First run

In the repo's top folder (the one with `SPEC.md`), run:

```sh
pnpm sms:sweep
```

From a subfolder such as `apps/api`, pnpm answers `Command "sms:sweep" not found`. Go to the top folder, or run `pnpm -w sms:sweep` (`-w` uses the root's scripts from anywhere in the repo).

1. **Server address:** paste `https://money-manager.<subdomain>.workers.dev`. It's saved in `~/Library/Application Support/MoneyManager/sms-sweep.json`, together with the time of your last scan. That file holds no secrets.
2. Choose **2  Set or replace the service token**:
   - paste the **Client ID** (it ends in `.access`);
   - macOS then asks for the **Client Secret** twice (`password data for new item` and `retype password for new item`). Paste it each time. Nothing shows while you paste.

   It's saved in your login Keychain as two items named `money-manager-inbox` (you can see them in the Keychain Access app).
3. Choose **1  Scan for missed bank SMS**. For the first scan, type **0** (today) or **1** (since yesterday). See [Messages you pasted earlier](#messages-you-pasted-earlier) for why.

## 3. A scan

```
MoneyManager · Mac SMS sweep
Server     https://money-manager.<subdomain>.workers.dev
Token      in Keychain (Client ID 1a2b3c…)
Messages   ~/Library/Messages/chat.db ✓ readable
Last scan  18 Dec 21:04 (3 days ago), 1 day back: 2 new, 40 already in the app

  1  Scan for missed bank SMS
  2  Set or replace the service token
  3  Forget the service token
  4  Change the server address
  q  Quit
Choose [1]:
How many days back? (0 = today only) [3] 7
Scanning since Mon 14 Dec 00:00 …
  418 received SMS → 61 pass the filter (357 without a money word, or a one-time code, future debit or mandate)
List them? [y/N] y
  14 Dec 09:12  AD-HDFCBK     Rs.250.00 debited from a/c **1234 …
  …
Send 61 messages to the Inbox at money-manager.<subdomain>.workers.dev? [Y/n]
Sent: 4 new, 57 already in the app.
Review them in the Inbox: https://money-manager.<subdomain>.workers.dev/inbox
```

- **Days back** counts from midnight: **0** is today, **1** is yesterday and today, **7** a week. Enter keeps the suggestion in brackets, which reaches back to the day of your last scan, so nothing since then is missed.
- **What is read:** SMS and RCS you received. Not iMessages, not group chats, not messages you sent.
- **What is sent:** what the Shortcut's filter lets through (a money word, and no one-time code, future debit or mandate message; `scripts/sms/shortcut-filter.regex`). Each message goes with the time it reached the Mac and the Mac's UTC offset. No location is sent.
- Then open the Inbox in the app and review the new items as usual.

## What the answers mean

| You see | Meaning |
|---|---|
| `Sent: 4 new, 57 already in the app` | It worked. The 4 are in the Inbox. The 57 were already stored, including ones you confirmed or ignored: sent by the Shortcut, an earlier scan, or a paste at about the same time |
| `0 received SMS` and the forwarding hint | No SMS reached the Mac in those days. Check Text Message Forwarding or Messages in iCloud (Before you start) |
| `Can't read ~/Library/Messages/chat.db` | Full Disk Access is missing (step 1), or the app wasn't reopened after granting it |
| `Stopped: Cloudflare Access sent its login page…` or `…refused the service token` | The Client ID or Secret is wrong, or the token lost its Service Auth policy. Choose **2** and enter them again; `iphone-shortcut.md` §1 has a `curl` check of the token |
| `Stopped: This account is not allowed` | Access accepted the token, but the Worker's `INBOX_CLIENT_ID` doesn't match its Client ID. Set it again: `pnpm wrangler secret put INBOX_CLIENT_ID` |
| `Stopped: Couldn't reach …` | No internet, or a wrong address (choose **4**) |
| `Skipped … body: At most 2,000 characters` | The app takes messages up to 2,000 characters. If it's a bank message, paste it into the app by hand |
| `Before it stopped: …` | The batches before the error were stored. Scanning again is safe |

## Good to know

- **Scanning again is always safe:** the server keeps one copy of the same text received within 24 hours of the same time (SPEC §6.7, deduplication).
- **Messages you pasted earlier:** a pasted message is stored with the time you pasted it, not when it arrived. So a scan over the days of a message you pasted later sends it again. It shows up in the Inbox (with **Merge** suggested if you confirmed the pasted one): ignore it or merge it. That's why the first scan should be short.
- **Time zone:** the time comes from the Mac's clock and time zone. If the Mac stayed in another time zone while you travelled with the phone, check the date of a late-night spend during review.
- **Rotating the token:** after **Rotate secret** in Cloudflare (`iphone-shortcut.md`), choose **2** and paste the new secret. The Client ID stays the same. **3** removes the token from the Keychain.
- **Local dev:** with `pnpm dev` running, choose **4** and use `http://localhost:8787`. No token is needed there. Your real messages then go into the local database (git-ignored). Switch back to the production address afterwards.
- **For tests:** `pnpm sms:sweep --db <file> --config <file>` reads another Messages database and settings file.
