# Finance for Android

One app that reads the ING app's notifications, and Google Wallet's if switched on, and does everything else on the phone: a goal for each day, what that does to savings, budgets, payments with filters, subscriptions, patterns, and three home-screen widgets. It takes no statements. It goes online for one thing only, once the owner connects it: to read their own Trading 212 total. Nothing else leaves the phone.

- `src/` is the page: `read.ts` reads a notification (and learns a sentence it is shown once), `work.ts` files payments, `figures.ts` has the sums, `periods.ts` sets one day, week, month or year beside another, `patterns.ts` the if-then rules, `subs.ts` the subscriptions, `old.ts` the web app's backup.
- `share.ts` works out the totals another app on the phone may read, once the owner switches that app on. `Share.java` answers it at `content://io.github.dawidofski.finas.share/summary`; no payment, shop or message is in it.
- `detail.ts` makes the single payments, the subscriptions and bills with their price changes, and the days the app could not see. They are at `/payments`, `/recurring` and `/cover` of the same address, and they do carry shops and people. That was decided on purpose in December 2026: the totals alone cannot show a pattern. An app gets them only after a second switch in Settings, off by default and separate for each app. The words the bank sent are never shared. `Rows.java` remembers when each payment last changed, and for ninety days that one was deleted.
- `wealth.ts` makes savings by month end and income by month and source, at `/wealth` and `/income`, after a third switch. ING gives no balance, so the owner types one once (`entered`), or a web app backup has them (`balance`). From there it is carried forward with money in and out (`estimated`), and is null after a day or a message that was missed, until a balance is typed again. A typed balance counts from its day on and leaves earlier months alone. A payer is given only as `salary`, `other`, `undecided` or a project's nickname.
- `stocks.ts` has what was paid into Trading 212 and what the account was worth at each month's end, and knows a payment to it from spending. `Stocks.java` fetches it: two fixed addresses, GET only, once a day and once more late on the last day of a month. It has no code for orders. The key is encrypted by the phone's keystore, is in no backup, and never goes back to the page. `xml/network.xml` has Android refuse every other host, and `guard.test.ts` fails the build when any other file touches the network. This part is for the owner's own use: Trading 212's terms for its API do not allow it to be offered to others without their consent.
- `android/` is the shell around it, in plain Java: it keeps the notifications, runs the page unseen when one comes in, and draws the widgets. Android may stop the listener and not start it again; `Listener.nudge` restarts it, and `Watch.java` looks every half hour.

ING and Google Wallet both tell of a payment made with the phone. `put` in `work.ts` joins the two, so it is counted once; the owner can part them again.

Money is whole cents. A day the app could not read counts as unknown, never as a day without spending. Money in is income only once the bank's words say so or the owner does.

    npx vitest run phone/src
    npx vite build -c phone/vite.config.ts
    bash phone/android/build.sh out.apk        # needs the Android SDK and JDK 17

GitHub Actions (`phone.yml`) builds an unsigned apk and runs it in an emulator, with Android's shell standing in for the bank. It is signed on the owner's own computer; the key is never in the repository. All sentences, names and amounts in the tests are invented: of ING's real wording only the sentence for a bill has been seen.
