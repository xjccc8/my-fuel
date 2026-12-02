# My Fuel

My Fuel is a local-first vehicle tracker for fuel, charging, expenses, and maintenance. It is a static Progressive Web App (PWA): no account or application server is required. Records stay in the browser and do not sync between devices.

## Run locally

Prerequisites: Node.js and npm.

1. Clone the repository and open its folder:

   ```sh
   git clone <repository-url>
   cd my-fuel
   ```

2. Install dependencies:

   ```sh
   npm install
   ```

3. Start the development server:

   ```sh
   npm run dev
   ```

4. Open the local URL printed by Vite.

Useful checks:

```sh
npm test
npm run build
```

The production build is written to `dist`.

## Publish online with Netlify

This publishes the app so people can open it at a shared HTTPS URL. Each person still has their own browser data; publishing does not create shared accounts or synchronize records.

1. Push the project to a GitHub repository.
2. Sign in to Netlify and choose **Add new site** or **Import an existing project**.
3. Connect GitHub, select the repository, and configure:
   - Build command: `npm run build`
   - Publish directory: `dist`
   - Base directory: leave blank
4. Start the deployment and wait for the build to finish.
5. Open the HTTPS URL Netlify provides and confirm the app loads. The PWA and offline app shell require a secure origin; Netlify provides HTTPS.
6. Share that URL with users. To update the site, push changes to the connected repository branch; Netlify will build and publish them.

Deploy the app at the root of its domain, not in a subdirectory. Its manifest, service worker, and cached app assets use root paths.

## Data, privacy, and backups

- Vehicle, fill-up, expense, charging, and maintenance records are stored in browser IndexedDB. Preferences use browser storage.
- Data is tied to the browser and site origin. Another device, browser, or hosted URL has separate data.
- The app has no account, analytics, telemetry, API, or server-side record storage.
- The service worker caches the app shell for offline reloads after the app has loaded online.
- Use the JSON backup and CSV tools to transfer or protect records. Exported files contain personal vehicle data; keep them private.
- Clearing browser data, storage eviction, or losing a device can remove records. Back up before clearing data or changing browsers.

Fuel economy is calculated from complete full-tank intervals for each vehicle. Partial fill-ups accumulate into the next completed interval; incomplete intervals do not show an estimate.
