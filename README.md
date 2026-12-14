# Habit Tracker

A static, offline-first habit tracker and daily journal for iPhone. The app stores habits, tasks, journal entries, notes and appearance settings in local storage on the device. It has no account, analytics, build step or backend.

## Deploy on GitHub Pages

GitHub Free supports Pages from public repositories. If this repository stays private, use a GitHub plan that supports Pages from private repositories, or publish the app files from a separate public repository. A Pages site can be public even when its source repository is private. The site serves app code and icons. Journal entries, habit data, notes and JSON backups should stay off GitHub.

1. Put these files at the root of the repository's `main` branch.
2. In the GitHub repository, go to **Settings → Pages**.
3. Under **Build and deployment**, select **Deploy from a branch**, then **main** and **/ (root)**. Save.
4. When deployment finishes, open the HTTPS address shown under **Settings → Pages**.

[GitHub Pages availability](https://docs.github.com/en/pages/getting-started-with-github-pages/about-github-pages)

## Install on iPhone

1. Open the published HTTPS address in Safari.
2. Tap **Share → Add to Home Screen**. If offered, turn on **Open as Web App**, then tap **Add**.
3. Open **Habit Tracker** from the Home Screen while online. Once it has loaded, you can use it offline without running a server.

Start entering data in the installed app. Safari tabs and Home Screen web apps can have separate storage. Use **Settings → Export backup** to move data between them or between devices.

## Use the app

- **Habits** has Week and Month views. Scroll sideways to reach more dates, use the arrows for other periods, or tap **Today**. When adding a habit, choose **Check or X** or **1–10 rating**. Check-or-X cells cycle through done, missed and blank. Tap a rating cell to pick a score or clear it. To change a rating habit’s scale, tap its name and edit **Minimum** and **Maximum**. Every saved score must fit within the new range before you can save it. Tap a habit name to edit it. **Manage habits** has reorder controls and lets you find and unarchive archived habits. Archiving retains history. Deleting removes the habit and its records.
- In **Manage habits**, tap **Add group** to create a group such as Sleep. Set a habit’s **Group** when adding or editing it. Use the arrows to reorder habits within their group and to reorder the groups, including **Ungrouped**. Choose **Ungrouped** to move a habit out. Removing a group moves its habits to Ungrouped and keeps their history.
- Add optional **Sub-habits** when creating or editing any habit. Open a date cell to mark the habit **Done** or enter a score, then check off the sub-habits you did. Switching to Missed or Blank or clearing a score hides the checklist and retains its selections. The calendar shows the main status or score. Backups include sub-habits and their daily selections.
- Tap a date in **Habits** to see its tasks below the grid. **Add task** sits beside **Add habit** and defaults to the selected date. Tap a task’s mark to cycle through open, done and skipped. The date number turns gray for open tasks today or in the future, red for overdue tasks, and green once all its tasks are done or skipped. Tap a task name to rename, delete or reschedule it. Tasks work offline and are included in JSON backups.
- **Journal** opens today's entry. Select a date or search and open a past entry. Changes save as you type. Clearing the entry removes it.
- **Notes** keeps reminders and instructions in one place, without dates. Changes save as you type and are included in JSON backups.
- **Statistics** shows average scores and days rated for rating habits. For check-or-X habits, completion is completed marks divided by all marked days through today. Blank dates are excluded from percentages. A blank or missed past day breaks a streak. An unmarked today gives you until the end of the day to continue yesterday's streak. Archived habits retain their statistics.
- **Settings** lets you set light, dark or system appearance, export a JSON backup and restore a backup. Restore replaces the data in the current app. Exports use the filename `habit-tracker-backup.json`. On iPhone, choose **Save to Files** if the share sheet opens. Save to the same folder and choose **Replace** if prompted. Browser downloads may add a number when the filename already exists. Use **On My iPhone** in Files if you want the backup stored locally.
- If the app opens with **No saved data found on this device**, choose **Restore backup** before entering new data. Use **Start fresh** for a new tracker. Export stays disabled while the tracker has no personal data, so an empty export cannot replace your existing file.
- For a **daily notification**, copy the app link from Settings. In Apple Reminders, create a reminder, paste the link into the URL or notes, set a time and choose **Repeat → Daily**. Allow Reminders notifications on the iPhone. Settings also includes a Shortcuts automation option. Apple Reminders or Shortcuts schedules the notification, including when the web app is closed.

## Maintain and update

`model.js` handles dates, backup validation and statistics. `app.js` handles the interface and persistence. `styles.css` defines responsive layout and themes. `sw.js` caches the shell, and `manifest.webmanifest` defines the installed app.

Keep the same HTTPS origin and app URL for updates. Keep the local storage key and migrate earlier data explicitly if the schema changes. Increase the cache version in `sw.js` whenever a shell file changes, and update its asset list when adding files. The new shell becomes active after old app windows are closed. Updating the cache leaves local storage intact. Export a backup before changing hosting URLs or clearing site data.

For local development, serve the files over localhost, for example with `python3 -m http.server 3000`. Service workers require HTTPS on a deployed site.
