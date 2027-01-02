# Chai Shop · Quick counter

Open `examples/Chai-Demo.html` in a browser for a standalone sample shop. Use **Worker view** to switch roles. Demo sales, stock counts and expenses stay in memory and disappear on reload. The demo disables login, live edits to settings, camera, GPS and Telegram. It does not request your shop credentials.

## At the counter

- Tap a product name or add one with the plus button. Tap a star to pin a favourite. Search and payment changes keep quantities.
- Hold an order to serve the next person. Resume it or swap two open orders. Repeat last fills an editable ticket and does not record a second sale. One held order and one recent ticket are kept in memory. Finish them before leaving the screen, signing out or restarting.
- Choose cash and enter the amount received. Blank means exact cash. An insufficient amount blocks recording. For UPI, verify the actual transfer separately before recording. The app does not collect or verify payments.
- In Expo, tap Review on the bottom bar. In the web app, use the mobile review bar or the desktop ticket. Check the payment method and amount before recording.
- An offline entry is saved on the device. In the web app, use Review beside the pending count to see errors or retry. A retry reuses the original sale ID and timestamp. Resolve pending entries before switching workers. Undo applies to a single saved line. Avoid operating the same counter in multiple tabs.

## Owner routines

- On the web, Home opens New sale, Expense, Count cash, Checklist and Stock. The Expo app has Shop tools and Daily checklist on Home.
- In the web app, enter physical stock left and a minimum level. In Expo, log receipts and usage. Stock is manual. Cash counts, favourites, stock and checklists are local and separate on each device and app. Clearing storage removes them.
- For closing, sync all counters first. Count cash including the opening float, and enter only physical cash removed from the drawer. The web counter checks the current server cash total before saving a count and keeps the latest 31 counts.
- On the web, Reports downloads daily totals for 1, 7 or 30 days as CSV. This contains no worker photos or customer details.
- Camera checks use a fresh foreground GPS reading and require review before sending. On the web, tap the camera selector before taking a photo. Android camera apps may override the requested lens.

## Deploying

This is a combined update from dad960c, including the previous reminder changes. Do not apply the earlier reminder patch separately. No database migration, secret changes, or new packages are required. Preserve your existing server URL, environment settings and app signing identity. Do not replace your local environment files. The optional attendance patch remains inactive.

Deploy the existing backend service for web and Telegram changes. Rebuild the Expo app for Android changes. The owner bot uses the existing owner pairing and settings table. New slots are inactive by default and require an enabled bot, command delivery and the existing authenticated scheduled tick. Check your actual hosting settings. The supplied Render blueprint defaults to bot disabled and auto-deploy off. No live service was modified.

Use /reminders to see the schedule and /goal for the day's target. Examples are /remind open 07:00, /remind mid 14:00, /remind close 20:30 and /remind close off. Times are IST. Each new reminder has a 30-minute delivery window. Run the authenticated tick every 5–10 minutes. The earlier 9 PM summary is separate.

## Local checks

From the repository root with Python, Node and TypeScript available, run the following commands.

```text
node scripts/check-counter.cjs
node scripts/check-native-counter.cjs
node scripts/check-owner-tools.cjs
python scripts/check-reminders.py
python scripts/make-demo.py
```

The component checks use simulated hooks. Before rollout, run the installed workspace typecheck, test on a physical phone, and check real camera, location, offline sync and notifications with a test shop. Never put live bot credentials in the demo or source tree.
