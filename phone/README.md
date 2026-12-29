# Finance for Android

One app that reads the ING app's notifications, and Google Wallet's if switched on, and does everything else on the phone: a goal for each day, what that does to savings, budgets, payments with filters, subscriptions, patterns, and three home-screen widgets. It takes no statements. It asks Android for no internet permission, so it cannot send anything anywhere.

- `src/` is the page: `read.ts` reads a notification (and learns a sentence it is shown once), `work.ts` files payments, `figures.ts` has the sums, `periods.ts` sets one day, week, month or year beside another, `patterns.ts` the if-then rules, `subs.ts` the subscriptions, `old.ts` the web app's backup.
- `share.ts` works out the totals another app on the phone may read, once the owner switches that app on. `Share.java` answers it at `content://io.github.dawidofski.finas.share/summary`; no payment, shop or message is in it.
- `detail.ts` makes the single payments, the subscriptions and bills with their price changes, and the days the app could not see. They are at `/payments`, `/recurring` and `/cover` of the same address, and they do carry shops and people. That was decided on purpose in December 2026: the totals alone cannot show a pattern. An app gets them only after a second switch in Settings, off by default and separate for each app. The words the bank sent are never shared. `Rows.java` remembers when each payment last changed, and for ninety days that one was deleted.
- `wealth.ts` makes savings by month end and income by month and source, at `/wealth` and `/income`, after a third switch. ING gives no balance, so savings rest on what the owner types (`entered`) or the statements in a web app backup (`balance`), carried forward with money in and out where every day was read (`estimated`), and are null otherwise. A payer is given only as `salary`, `other`, `undecided` or a project's nickname.
- `android/` is the shell around it, in plain Java: it keeps the notifications, runs the page unseen when one comes in, and draws the widgets.

ING and Google Wallet both tell of a payment made with the phone. `put` in `work.ts` joins the two, so it is counted once; the owner can part them again.

Money is whole cents. A day the app could not read counts as unknown, never as a day without spending. Money in is income only once the bank's words say so or the owner does.

    npx vitest run phone/src
    npx vite build -c phone/vite.config.ts
    bash phone/android/build.sh out.apk        # needs the Android SDK and JDK 17

GitHub Actions (`phone.yml`) builds an unsigned apk and runs it in an emulator, with Android's shell standing in for the bank. It is signed on the owner's own computer; the key is never in the repository. All sentences, names and amounts in the tests are invented: of ING's real wording only the sentence for a bill has been seen.
