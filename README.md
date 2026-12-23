# Finance

A personal finance app that runs entirely in your browser. It is installable on your phone and works offline.

## Where this stands today

**Where things are.** Five destinations: **Home**, **Transactions**, **Budget**, **Review** and **Settings**. The rest are tabs inside them, or links on them.

- **Home.** One number: what you can spend a day until payday. It is what came in since your last salary, less what you spent and put aside, the bills still expected and what you usually save, shared over the days left, and never more than the account can cover. It is an estimate, it says when your records are old, and it shows nothing when no salary is found. Under it: what there is to check, the next bills, and all other figures behind a tap.
- **To check** (Transactions). One place at a time: "Looks right" ticks off every payment to it, and choosing another category files all of them there, now and later. Everything before this month can be ticked off at once. The last step can be undone.
- **Review.** The last week on record against your usual week, purchases that stood out, and the bills of the next month. Advice, Money Score and Patterns are linked at the bottom.
- **Sharing a file to the app.** On an installed Android app, share an ING or Trading 212 file and choose Finance. It goes to the import preview (a Trading 212 file is added straight away). The file stays on the phone and is removed once it is read.
- **An app of its own for Android** is in `phone/` ([what it does](phone/README.md)). It works without this website and shares no data with it, except for a backup you can bring over once.
- **New payments from the phone.** The companion app in `android/` reads the notifications of the ING app, and only those, and hands them to Finance when it is opened from its icon. It has no internet permission. Home counts these payments at once and lists them; they are never written among your transactions, and each gives way to the line of your next statement (same amount, from a day before to six days after). Budget, Review and the other figures do not count them yet. A notification that is not clear is put to you, not guessed at. It has been tested in an emulator with invented sentences, not yet with ING's own.

- **Import an ING Spain Excel export (`.xlsx`).** Choosing a file shows a preview first, and nothing is written until you press the one import button. The preview lists the new rows, the rows already imported, rows left out and why, and any gap in the dates the account covers. A file is checked for a continuous running balance, the account number and your name are never stored (only a one-way fingerprint and the last four digits of the account number), and the same file or the same movements are never imported twice. PDF and CSV statements are refused with an explanation, and that is permanent — you decided against supporting them, so the Excel export is the only way in.
- **Dashboard.** The first screen: this month's income, spending, savings and what is left over, how that compares with last month, where the spending went, and a line of spending month by month. An income figure that is an estimate is marked as one, and the screen says plainly when there is nothing to show yet and how to begin.
- **Transactions.** Search, filter and sort everything you have imported, 50 rows at a time. Open a row to correct its date, description, amount, category, merchant, kind, payment method or note, or to add a mood, a reason for the purchase and whether it was worth it. Your corrections are kept beside what the bank recorded, which is never overwritten, and each one is logged so the app can learn from it later. A transaction can be deleted and restored. Internal movements between your own accounts are paired up once both accounts are imported, and a payment that was really a refund can be linked to the purchase it returned.
- **Budget.** Set what each spending category (or savings goal) gets, as a share of your income or a fixed amount, and see each month against it: income, what was spent, what is left, essential against discretionary spending, and how much you saved. Every figure belongs to the month the bank dated it, so correcting a date or an amount later never changes a month you have already looked at.
- **Intelligence.** Three things. What the app has learned from your corrections, merchant by merchant. Which groups of purchases you most often marked as not worth it — shown only once at least two of a group's purchases are marked not worth it out of at least three you answered. And **questions about your habits**: whether weekends differ, whether spending runs high after payday, whether the reason you gave for a purchase goes with regretting it, whether a pay rise moved your lifestyle, and whether spending in a category trades off against saving. A question is shown once your records can answer it.

  Each question says what it still needs before it can be answered, and that is the normal state at first. When one can be answered you get the pattern, how much was looked at and over what period, how big the effect is, how sure it is in plain words, what the figure cannot tell you, what it might mean, and something to do about it. Because ten things are being asked at once, each answer is held to a stricter standard than it would be alone — the screen shows the standard it applied and says so. A result can be certain and tiny, so size and certainty are always shown separately, and anything that does not meet the standard is never presented as a finding.
- **Worth it?** A short queue of purchases you gave a reason for, a week or more later: was it worth it. Skipping writes nothing.
- **Backup and restore**, from Settings (see "Back up your data").
- The app shell: navigation, light and dark themes, installation as an app, and offline use.

- **Money Score.** Six parts, each measured against your own history and never against an income level: budget awareness, savings consistency, discretionary share over time, spending review, goal progress, and fewer repeats of purchases you marked not worth it. Every part shows its weight, what it was worked out from and the arithmetic. A part that cannot be measured yet says what it is waiting for and is left out of the sum — it is never counted as zero — and when nothing can be measured there is no number at all. Goal progress is measured once you have a savings goal with something set aside toward it.
- **Learning.** Advice drawn from your own records: a budget line that has passed its figure, small purchases adding up, savings that come in some months and not others, a purchase well above your usual, purchases you marked not worth it, and a larger share going on wants in higher-income months. Each piece shows what was noticed, the purchases behind it, what it means and something you could do, with a short note and optional challenges. You can accept, snooze or reject each one: rejecting hides it for the month, and rejecting the same advice in two different months removes it for good.
- **Goals.** A savings goal is an amount you are putting money toward, with the share of your income you plan to set aside for it and, if you like, a deadline. What counts toward a goal is worked out from what you actually saved each month, shared between your goals by their shares, and the screen shows how. An estimate of when a goal would be reached is given only when there is enough history to base one on, and says what it rests on. A goal can be edited, archived or marked completed; a completed goal stops taking a share.
- **Recurring.** Payments that come back, found from your own transactions: at least three payments to the same payee at a steady interval (the merchant you set, or else the bank description with its numbers left out) — weekly, monthly or quarterly. Each shows what it costs now, what that is per month, when it was last paid and when the next is expected, and a total per month. A price change is shown as one payment whose price changed, not as two. A payment that is late says so, and one that has missed a whole cycle is shown as seemingly stopped and left out of the total. You can confirm a payment, say it is not recurring (it moves to a Hidden list you can bring it back from) or mark it cancelled. A yearly bill is found once it has been paid twice, a year apart.
- **AI coach (optional, off until you add a key).** You can put a question about your money to DeepSeek, an outside AI service, using a key of your own. Before anything is sent, the screen shows the exact text, and it is sent only when you press the send button. What goes is your question, exactly as you typed it, and the totals of up to six completed months (income, spending, saving, what was left over). The app adds no transaction, description, shop, person, account number or note, and there is no option to include them; what you write in the question is up to you. If the request does not get through, the screen says so and lets you copy the same question and totals to paste into DeepSeek's own chat. The reply is shown as DeepSeek's words, not the app's.
- **Categories and rules** (Settings, Categories tab). Add categories of your own and remove them again. Write rules of the form "when the bank's description contains this text, file it under that category"; a rule applies to everything already imported and everything imported later, and a category you set by hand on a transaction always wins. An **Investments** category comes with the app, with one rule for "trading 212". A bank that describes a transfer to your broker in other words needs a rule with those words.
- **Investments** (Budget, Investments tab). Import a Trading 212 history file (CSV) and see what you paid in, what the shares you still hold cost, the result Trading 212 printed on your sales, dividends and fees, and your holdings. Files can overlap; a row is counted once. These are costs, not values: the file holds no current prices and the app looks none up. The file is read on your device.
- **Your accounts** (a card on the Dashboard). The latest balance your bank printed for each account you have imported, with its date. A savings account shows up once you import its statement the same way as the main one.
- **No mood.** The app no longer asks for one. Moods recorded earlier stay in your backups.

There are still no charts — figures are shown as numbers and words, not graphs.

**Verified on the live site:** it loads, the service worker installs and activates, and a new version does reach an already-installed copy — with one caveat worth knowing, because it was observed rather than assumed.

After a deploy, the service worker fetches the new build and replaces the old files in its offline cache. **A tab that is already open keeps running the version it loaded**, so it goes on showing the old screens until it is loaded afresh. Immediately after one deploy, two screens that had just been built still read "Not built yet" in an open tab; the deployed files were correct and a fresh load showed them correctly. Nothing is broken by this — it is how a service worker is meant to behave — but "the update is live" and "the tab in front of you is showing it" are two different statements, and the second needs a reload.

**Not yet verified:** whether DeepSeek accepts a request sent straight from a browser page. That needs a real key and a real request, and neither was used while building this; the tests use a stand-in for the network. If your browser refuses the connection, the copy-and-paste route is there for exactly that. Also not verified: testing on a real phone (yours). Everything else has been exercised either in the test suite or on the live site, but no part of this app has been used on a phone, which is the device it is designed for.

## 1. Put it on GitHub

This is already done: the code is in a GitHub repository, and statements (`.xlsx`, `.pdf`, `.csv`) and export files are ignored by `.gitignore`, so they cannot be pushed by accident. If you ever start again from an empty repository, from this folder:

```
git remote add origin https://github.com/<user>/<repo>.git
git push -u origin main
```

## 2. Pages

Also done: **Settings → Pages → Source** is set to "GitHub Actions". Every push to `main` runs the tests, builds the app, checks the build and deploys it. Watch progress in the repository's **Actions** tab. A fresh fork would need that one setting switched on once.

## 3. Open and install it

The live site is at:

```
https://dawidofski.github.io/finas/
```

To install on Android Chrome: open the address, open the Chrome menu, choose **Add to Home screen** (or **Install app**). Once installed it works offline.

## 4. Back up your data

**Everything lives in this browser, on this device. Nothing is uploaded anywhere.**

- Browser storage is **not encrypted**.
- Clearing site data, a browser cleanup, or losing the device **destroys your history**. There is no copy anywhere else to recover it from.

**Backup works from the app: open Settings.** Nothing is saved anywhere else, so a backup file is the only copy that survives losing this browser's data. Take one before you rely on the app for anything you cannot recreate, and again after you have made corrections you care about.

- **Download encrypted backup** is the one to use. You choose a passphrase of at least 12 characters and type it twice, and the app saves one file, `finance-backup-YYYY-MM-DD-encrypted.json`, containing every table, locked with that passphrase. **The passphrase cannot be recovered by anyone.** The app does not keep it, so if you forget it that backup cannot be opened, by you or by the app. Check that the file arrived where your browser saves downloads.
- What someone holding the encrypted file can see without the passphrase: that it is an encrypted backup from this app, the settings needed to open it, and roughly how large it is. None of your transactions, names, amounts or dates.
- **Download plain backup (not encrypted)** is still there, for reading your data somewhere else. It saves `finance-backup-YYYY-MM-DD.json`, readable by anyone who has the file: keep it somewhere private.
- **Restore** is three steps: choose merge or replace, choose the file, then read the report and confirm. Choosing a file only checks it; nothing is written until you press the confirm button. The report shows, for each table, how many rows are in the backup, how many are new to this device, and how many conflict. It also lists what the check **could not** verify, so "no conflicts" is never a promise it cannot keep. Changing the mode after the check discards the report, so the plan you confirmed is always the plan that runs.
- A file that is not a backup, is damaged, or comes from a newer version of the app is refused, with the reason shown in full and nothing changed.
- **Two restore modes.** *Replace* makes this device match the backup: anything here that is not in the backup is removed. *Merge* only adds rows this device does not have and never overwrites one it already has. If the same transaction has differing annotations in both, merge keeps your local one and lists the conflict rather than choosing for you.
- **Merging a backup from a different installation is refused, on purpose.** Each installation fingerprints your accounts with its own random salt. Two installations therefore describe the same account differently, and merging them would create duplicate accounts that cannot be untangled. To restore such a backup, use **replace**.
- **One backup a day, on the phone, in a single file.** In Settings, under "Daily backup", choose a file once. From then on, opening the app writes that day's backup over that same file, so you always have the latest and nothing piles up. It happens at most once a day and needs no tap while your browser keeps the permission; if the browser asks again, the Dashboard shows a card that takes one tap. This file is the **plain** backup, not the encrypted one: encrypting needs your passphrase, and nothing can ask you for it on its own. Keep the file somewhere you are comfortable with, and take an encrypted backup by hand for the copy you keep elsewhere. A browser that cannot write over a file you choose says so and leaves the download buttons as they are. The app never writes an empty app over your backup, and leaves a file alone when it holds more than the app does.
- **Restore takes either kind of backup** and tells them apart from the file itself, not its name. For an encrypted one it asks for the passphrase first, then shows the same report and waits for the same confirm. If the file does not open, the app says the passphrase may differ from the one used or the file may have been changed or damaged; it cannot tell which of the two happened. A file that was cut short is reported as damaged or incomplete.

## What stays on your device

Everything, by default: transactions, balances, notes, settings. The app has no analytics and no tracking, and loads no fonts or scripts from a CDN; a build test checks this.

The only outbound request the app can ever make is the optional DeepSeek question on the AI coach screen, which you trigger yourself, with the exact text shown to you first. Without that, the app makes no requests of its own beyond loading itself from the site it is served from. The site's security policy allows connections to its own address and to `api.deepseek.com`, and to nothing else.

**Your DeepSeek key** is something you type in, on the Settings screen; it is in no source file. It is kept in this browser's storage, which is not encrypted, so anything with access to the device or the browser profile can read it: use a key made only for this app, with a spending limit. It is deliberately **not** written into backup files, so after restoring on another device you type it in again.

## Developer note

During development the database schema was edited in place at version 1 rather than through a migration, which is correct while nothing is released. A browser profile that opened an older development build may therefore show the storage-error screen, which describes it as an unrecognised cause and says not to clear site data. That advice is right for anyone holding real data. Only if you are the developer and the profile holds nothing you need, clearing site data for that origin fixes this one case; the screen says so too.

```
npm test            # unit tests
npm run build       # type-check and build into dist/
npm run verify:dist # checks the built output
npm run preview     # serve the build locally
```
