# Chai Shop Manager · Owner update

This source package is based on Shishir7799/chai main at 7a8bed8. The changes are local. No database setup is required. Keep your existing API URL, signing credentials, environment variables and Supabase settings. Do not replace your working checkout or copy secret files into a public repository. Merge the frontend changes in a separate branch and build a test client first.

## In the app

- Open Home → Shop tools, or More → Shop tools & reports. Demo data stays separate. Only a signed-in owner can use live reports.
- Profit uses the existing overview API for today, the trailing seven days and the current month to date. Select a bar to inspect a day. Profit follows the shop calculation of sales less expenses and shift pay.
- Attendance shows period hours. On the existing server, names may be grouped and individual estimates use the current worker rate. Confirm rates before using figures for payroll.
- Stock starts at zero. Enter opening quantities as received, then log receipts and usage. Thresholds are editable. Enter 0 to update a threshold alone. Stock is manual and does not deduct ingredients when a sale is made. The last 100 stock changes are shown.
- Cash uses opening float plus cash sales minus the amount actually paid from the drawer. Refresh after syncing all counters. Count history stores snapshots and does not close the server or reset sales.
- Stock and cash snapshots live in local app storage per shop and owner. They do not sync between devices and may be lost on uninstall or clearing data. Use a trusted owner device.
- Bills records a new Supplies expense only after confirmation. Do not enter the same purchase again under More. A matching recent note and amount trigger a warning. If a request times out, refresh expenses before retrying.
- Photos shows the recent records returned by your server (12 by default). Open a photo for time, coordinates and a north-up diagram relative to the current shop pin. No map service receives the coordinates. Changing the shop location changes the diagram, not the original recorded distance.
- Workers choose Front or Back in My shift, review the image and GPS, then send or retake. Device camera apps can override lens preference. Test permissions, denial, both cameras and location on a real phone in demo mode before rollout.

## Optional report extension

The existing backend files are unchanged. To include shift dates grouped by worker ID and detailed photo flags, a separate optional patch is provided. On a clean matching test branch run `git apply --check optional-reports.patch` and then `git apply optional-reports.patch`. Review the two read-only response changes and test on staging before deploying. There are no schema changes. This does not collect any additional location data. Attendance dates count distinct shift start dates, including open shifts. Pay uses the current rate.

## Checks

Run `node scripts/check-owner-tools.cjs` with TypeScript available, then `pnpm --filter @workspace/chai-shop run typecheck` in an installed workspace. The included checks cover syntax and isolated logic. Full Expo compilation, live-server integration and device tests remain pending.
