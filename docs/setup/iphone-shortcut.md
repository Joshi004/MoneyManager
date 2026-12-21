# iPhone Shortcut: send bank SMS to the Inbox

Phase 10a (SPEC §6.7, v0.25 and v0.28). When an SMS or iMessage arrives, a Shortcuts automation checks the text against the phone filter. If it has a money word and isn't a one-time code, a future debit or a mandate message, it sends the message to `POST /api/inbox` with:
- the message's sender;
- the time, with the phone's UTC offset;
- the phone's location.

The message lands in the Inbox as pending. Nothing reaches the ledger until you confirm it.

**Checked against:** iOS 27, built on the owner's iPhone on 2026-12-21. The labels below are the ones that phone showed. Apple's Shortcuts User Guide covers only part of this (adding automations, custom date formats, ISO 8601). If a later iOS shows something else, follow the nearest match and update this page.

## Before you start

- **The service token is set up** (Phase 10a.1, DESIGN.md §11):
  - the token **money-manager-service-token**;
  - the Service Auth policy on the app;
  - strict service token authentication;
  - the Worker secret `INBOX_CLIENT_ID`.
- You have the token's **Client ID** and **Client Secret** (from your password manager). They go only into this Shortcut and the Mac sweep's Keychain entry (10b, `mac-sms-sweep.md`). Never paste them anywhere else.
- **The Worker with Phase 10a is deployed**. Check it with the `curl` test below before building the Shortcut.

## 1. Check the token from the Mac (2 minutes)

Run this in Terminal, with your Client ID, Client Secret and Worker address. The leading space keeps the command out of zsh history if `HIST_IGNORE_SPACE` is set. Otherwise, clear the line from history afterwards.

```sh
 curl -sS -X POST "https://money-manager.<subdomain>.workers.dev/api/inbox" \
  -H "CF-Access-Client-Id: <CLIENT_ID>" \
  -H "CF-Access-Client-Secret: <CLIENT_SECRET>" \
  -H "Content-Type: application/json" \
  -d '{"body":"TEST Rs 1.00 debited from a/c XX0000 via UPI (setup test)","sender":"TEST","receivedAt":"2026-12-21T11:35:12+04:00"}'
```

| Answer | Meaning |
|---|---|
| 201 `{"added":1,"duplicates":0}` | Works. The message is in the Inbox: open it and **Ignore** it |
| 201 `{"added":0,"duplicates":1}` | Works; the same text was already sent in the last 24 hours |
| 401 `This token can only add messages to the Inbox` | You called another route. Check the path ends in `/api/inbox`, with no trailing slash |
| 401 `This account is not allowed` | Access let the token in, but `INBOX_CLIENT_ID` on the Worker doesn't match the Client ID. Set it again with `pnpm wrangler secret put INBOX_CLIENT_ID` |
| 401 or 403 from Cloudflare (an HTML page, not JSON) | Access refused the token: wrong Client ID or Secret, or the Service Auth policy isn't on the application |
| 400 `VALIDATION_ERROR` | The JSON is wrong; the message says which field |

The token must **not** be able to read anything. Check that:

```sh
 curl -sS "https://money-manager.<subdomain>.workers.dev/api/inbox" \
  -H "CF-Access-Client-Id: <CLIENT_ID>" -H "CF-Access-Client-Secret: <CLIENT_SECRET>"
```

This must answer 401 `This token can only add messages to the Inbox`.

## 2. Copy the filter to the iPhone

The filter is one line: `scripts/sms/shortcut-filter.regex`. On the Mac, run:

```sh
pbcopy < scripts/sms/shortcut-filter.regex
```

With Universal Clipboard (same Apple Account, Bluetooth and Wi-Fi on), you can paste it on the iPhone in step 3. Otherwise, AirDrop the file or send it to yourself in Notes.

Paste it exactly as it is, starting with `(?is)`. Don't retype it. If the filter changes later, check it with `node scripts/sms/check-filter.mjs` and paste it again into the Shortcut.

## 3. Build the shortcut (iOS 27)

On iOS 27 the trigger is part of the shortcut. Shortcuts app › **+** (new shortcut), then name it, e.g. **Bank SMS**.

**Two things that work differently from what you might expect:**
- **New actions** come from the **Search** bar at the bottom of the editor. Tap an action to add it at the end, or touch and hold it and drag it into place. The **+** under an If adds another *condition*, not an action.
- **Select Variable** (in the bar above the keyboard) dims the shortcut. Only the blue **output tokens** *between* actions can be tapped (e.g. **Message** under the trigger, **Matches** under Match). The values inside an action can't. To use a property such as Content, pick the output token, then tap the inserted token and choose the property.

The finished shortcut, top to bottom:

1. **Trigger: When I receive a message where** › **Message contains** › a **single space** and nothing else.
   - iOS allows only one text condition, and every message with two or more words contains a space.
   - Don't add a sender filter.
   - Its output token is **Message**. Ignore the **Receive … Shortcut Input** block above it: that's the Share-sheet input, empty when the automation runs.
2. **Match** › pattern: paste the filter (step 2) › **in** **Content**, the message text. To set it: Select Variable › **Message** › tap the token › **Content**.
3. **If** › **Matches** › **has any value**. Everything below goes **inside** the If, above **End If**. Actions inside the If are indented.
4. **Get current location**.
5. **Format Date**, set up as follows:
   - Its date: **Current Date**. Pick it from the bar above the keyboard; swipe the bar if it isn't shown.
   - Tap the **⌄** at the right of the action, *not* the blue Current Date token: that opens the variable's own format menu instead.
   - **Date Format** › **Custom**.
   - **Format String:** `yyyy-MM-dd'T'HH:mm:ssxxx`.
   - **Locale:** Default.
   - Use `xxx` (lower case): it always writes `+04:00`. Upper-case `XXX` would write `Z` at UTC, which the app reads as "time zone unknown". The quotes around `T` must be straight.
6. **Get contents of** `https://money-manager.<subdomain>.workers.dev/api/inbox` › tap **⌄**:
   - **Method:** **POST**.
   - **Headers** (**Add new header**), exactly two rows. Delete any empty Key/Text row.
     - `CF-Access-Client-Id` = the Client ID;
     - `CF-Access-Client-Secret` = the Client Secret.
   - **Request Body:** **JSON**. Add six fields with **Add new field** › **Text**:

     | Key | Value |
     |---|---|
     | `body` | Select Variable › **Message** › tap the token › **Content** |
     | `sender` | Select Variable › **Message** › tap the token › **Sender** |
     | `receivedAt` | Select Variable › **Formatted Date** |
     | `latitude` | Select Variable › **Current Location** › tap the token › **Latitude** |
     | `longitude` | Select Variable › **Current Location** › tap the token › **Longitude** |
     | `channel` | type `shortcut` |

   - Keys are case-sensitive. Text is fine for the coordinates: the app accepts numbers sent as text and treats an empty field as left out.
7. *(First days only)* **Show notification** › **Contents of URL**. Each bank SMS then shows the server's answer:
   - `{"added":1,"duplicates":0}`: stored;
   - `{"added":0,"duplicates":1}`: the same text was already sent in the last 24 hours;
   - anything else: an error (see below).

   Delete this action once it has worked for a few days, so the automation runs silently.
8. **End If**.

## 4. Let it run without asking

- **iOS 27:** open the shortcut › **Edit** › **Info** (ⓘ) › **Privacy** › turn on **Allow Running When Locked**. Apple notes the automation then doesn't notify you when it runs.
  - If the first run asks about **Location** or about sending to **money-manager…workers.dev**, choose **Always Allow**.
- **iOS 26 and earlier:** the trigger is a separate automation (Shortcuts › **Automation** › **+** › **Message** › **Message Contains** a space › **Run Immediately**, **Notify When Run** off), which runs the shortcut above without its trigger.
- **Location permission:** Settings › Privacy & Security › Location Services › **Shortcuts**: allow it. If Shortcuts can't get a location while the phone is locked, **Get current location** can stop the whole shortcut, and that message isn't sent (see below).

## 5. Test it

1. **A real payment:** make a small UPI payment. Within a minute, the notification from step 7 shows `"added":1`, and the bank's SMS is in the app's Inbox with its time and a location.
2. **With the phone locked:** do it once more with the screen locked.
3. **What must not arrive:** an OTP, an AutoPay reminder saying an amount "will be deducted", a login alert. No notification appears for them, and they stay on the phone.

This is Phase 10a's 🧪 check (IMPLEMENTATION_PLAN.md).

## When nothing arrives

Go through these in order.

1. **Does the filter match?**
   - Paste the message into the app (Inbox › **Paste messages**). If it parses there, the server side is fine.
   - Check the text against the filter on the Mac: `node scripts/sms/check-filter.mjs` with the sample in `data/samples/sms/`. Private data stays in `data/` (R10).
   - A one-word message never triggers the automation (no space).
2. **Did the automation run?**
   - Check that the automation is on and set to run without asking: **Allow Running When Locked** on iOS 27, **Run Immediately** before that.
   - Focus modes and Low Power Mode can delay or skip runs.
3. **Did the request fail?**
   - Read the notification from step 7. If you've removed it, add it back.
   - 401/403 HTML from Cloudflare: the token headers are wrong. Check for spaces and the exact header names.
   - 401 JSON `This account is not allowed`: the Worker's `INBOX_CLIENT_ID` is wrong.
   - 400: a field name is misspelt; the keys are case-sensitive.
4. **Did it stop at the location?** Turn off Location for Shortcuts for a moment and test: if messages then arrive (without a location), the location permission is the problem.
5. **It came twice?** It can't: the same text within 24 hours is stored once (SPEC v0.27).
6. **A message missed anyway:** run the Mac sweep (`pnpm sms:sweep`, `mac-sms-sweep.md`): it sends what the Shortcut missed in the days you choose. Or paste it by hand.

## Rotating the token

Zero Trust › Access controls › Service credentials › Service Tokens › ⋯ › **Rotate secret**. The Client ID stays, so the Worker's `INBOX_CLIENT_ID` doesn't change. Put the new secret in this Shortcut's header and in the Mac sweep (`pnpm sms:sweep` › **2  Set or replace the service token**).
