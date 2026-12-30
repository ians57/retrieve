# Retrieve

A phone-first, installable web app for paraglider pilots who land away from their car and need to work out the best way back.

**Open the app:** https://retrieve-rlxynw.freebuff.site

**Source code:** https://github.com/ians57/retrieve (MIT licence)

**Contact:** https://github.com/ians57/retrieve/issues

Set where you landed and where your car is. Retrieve compares:

- a taxi, with a rough fare guide, driving time and distance
- bus, coach and train options, with live departures when operators provide them
- a walking route

You can add an optional alternative return location, such as a station near home. Lyn can pick you up there. Retrieve then also plans bus and train routes to that point. The On/Off switch beside the field includes or leaves out that location, so you can compare routes to your car alone.

The best option comes first. Tap any option to see its steps on a map and a timeline of legs. Tap it again to collapse it. The car location is saved in the browser for the next flight.

## Install on your phone

Retrieve can be installed to your home screen with its own icon. It then opens in its own window without browser controls.

- **iPhone and iPad:** Open the link in Safari. Tap **Share**, scroll down, tap **Add to Home Screen**, then tap **Add**.
- **Android:** Open the link in Chrome. Tap **Install** in the app header, or open the browser menu and tap **Install app** or **Add to Home screen**.
- **Desktop Chrome or Edge:** Click **Install** in the app header, or use the install icon in the address bar.

The production build adds:

- `public/manifest.webmanifest` with the app name, colours and icons
- PNG icons at 192, 512 (also used as the maskable icon) and 180 (Apple touch) pixels
- `sw.js`, built by `scripts/build-sw.mjs`, which stores the app shell so it opens without a signal
- safe-area spacing for notched phones in standalone mode

The service worker caches only this app's own files after the first visit. Planning a route still needs a network connection. Service worker registration happens only in the production build, so `npm run dev` does not cache files.

## Send a route

Open the details of a route, then use **Send this route** to send it by WhatsApp, Telegram or email. The message includes the route summary, the steps and a link to Retrieve.

## Report a route

Use **Report route** at the top of the results. It opens a GitHub issue for the selected option. The issue includes the trip, the chosen option and the other options shown. Add what you expected in the **Expected route or decision** section, then submit.

The issue template is `.github/ISSUE_TEMPLATE/route-report.md`. Testers need a GitHub account to submit. Remove private places and details before submitting.

## Test on the map

For testing, you can set the landing and car points by hand. On the map, press **Set landing** or **Set car**, then click the map. Drag a pin to move it. From the empty map screen, press **Place pins on the map** to start. The app uses the nearest place name for the point. A car set this way is saved like any other car.

## Run it

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

Build for production and try the built app locally:

```bash
npm run build
npm run preview
```

The output is in `dist/`. `npm run build` runs the type check, Vite, and then `scripts/build-sw.mjs` to write `dist/sw.js` with the list of built files.

## How it works

This is a front end only. The browser calls public, key-free services directly:

| Job | Service | Notes |
| --- | --- | --- |
| Place search and GPS reverse geocoding | [Photon](https://photon.komoot.io/) | Search runs after you stop typing, not on every key press. |
| Driving routes (taxi) | [OSRM demo server](https://router.project-osrm.org/) | Requests are queued to at most one per second. |
| Walking routes | [OSRM / FOSSGIS](https://routing.openstreetmap.de/) | Foot profile. |
| Bus, coach, rail, tram, metro and ferry | [Transitous](https://transitous.org/) (MOTIS API) | Up to four itineraries requested and shown, sorted by arrival time. A 3-change journey is shown when it is quicker. |
| Map tiles | [OpenStreetMap](https://www.openstreetmap.org/) | Please follow the tile usage policy for any real traffic. |

A bus leg in the UK or Ireland shows **Open bus trip on bustimes.org**. The app looks up the exact trip with the [bustimes.org API](https://bustimes.org/api/) and opens its page in a new tab. If the trip cannot be found, the link falls back to a [bustimes.org](https://bustimes.org/) search for the bus number and operator. The link is hidden for buses outside the UK and Ireland. UK and Ireland bus result cards also show this link before you expand them.

When a bus or train route has a long wait at a station, the app also shows a **train + taxi** option from that station to your car. If this route gets you back the same day, it can become the pick.

Options are listed in this order: same-day routes back to your car, a taxi, other return options such as a pickup point or walk, then next-day routes.

Press **More routes** to check less obvious journeys. It asks for more journeys, up to 5 changes and a wider time limit. It also searches 30 minutes later. Each press checks a later pair of times.

When no bus or train option reaches your car on the same day, the app tries a train + taxi, then a taxi, then a same-day route to your pickup point.

No API keys are needed.

## Transitous policy and open-source setup

Transitous is run by volunteers for open-source, non-commercial projects. This copy meets the light-use policy in these ways:

- The source is public at https://github.com/ians57/retrieve under the MIT licence. The licence is in the root `LICENSE` file.
- The app is free and has no ads, accounts or payments.
- The footer links to the open-source code and the contact page on every screen. The About panel also shows the contact address and the [Transitous data sources](https://transitous.org/sources/) link.
- Contact is the public issue tracker at https://github.com/ians57/retrieve/issues. `VITE_CONTACT_EMAIL` and `VITE_CONTACT_URL` can override it for another copy.
- The browser calls Transitous directly. The browser sends this site's address in the `Referer` header, as Transitous asks for browser apps that cannot set a `User-Agent`. Contact details are shown on the website.
- The app is on Transitous's public API only. It does not use staging or internal hosts.

If this copy grows beyond about 720 plan requests in 24 hours, or serves many users, ask in the [Transitous Matrix channel](https://matrix.to/#/#transitous:matrix.spline.de) before growing further.

The other services are also shared or demo resources:

- **OSRM demo server** is for light, non-commercial use with no uptime promise. For regular or wider use, self-host OSRM or use a routing provider with a key.
- **OSM tiles** must not be used heavily without following the [tile usage policy](https://operations.osmfoundation.org/policies/tiles/). Use your own tile server or a tile provider for wider use.
- **Photon** public hosting is for fair use. Self-host Photon or use a keyed geocoder if the app gets busy.

## Hosting

The app is hosted with Freebuff Sites at https://retrieve-rlxynw.freebuff.site.

- `freebuff-site.json` is the deploy manifest. It points at `worker.js` and the Vite output folder `dist/`.
- `worker.js` serves the built files and marks `/sw.js` and `/manifest.webmanifest` as `no-cache` so phones check for updates.
- To deploy a new build, run `npm run build`, then deploy `dist/` with the manifest.

## Taxi fare guide

The fare range is deliberately broad. It is calculated from driving distance and time using a simple per-currency model. It is not a quote. Licensed fares vary by council and time of day, and the model excludes tolls, waiting time and extra charges. Currency can be changed on the taxi card and is remembered.

## Privacy

- There is no account, analytics or app server.
- Your car location, optional alternative return location, its On/Off switch and chosen currency are stored in `localStorage` on your device.
- Your landing location is not saved.
- Location access only happens when you press the crosshair button, and your browser asks for permission.
- Requests to Photon, OSRM, Transitous, bustimes.org and OpenStreetMap go directly from your browser to those services. Like any browser request, they include your IP address and the site address in the `Referer` header.
- The installed app caches its own app shell files on your device. It does not cache your searches or journeys.
- **Report route** puts the trip places, coordinates and selected option into the GitHub issue link. GitHub receives them when you open the link. Remove anything private before submitting.
- **Open bus trip on bustimes.org** looks up the trip with the bustimes.org API and opens its page, or a search if the trip is not found. bustimes.org receives these requests when you see or tap the link.

## Limits

- Public transport coverage depends on which open data feeds Transitous has for your area. Fares are not included.
- Taxi booking and live taxi availability are not included. The taxi card links to a nearby taxi search in Google Maps and shows your landing coordinates to read to a driver.
- Turn-by-turn navigation is not built in. The walking and transit cards link to Google Maps as an optional handoff.
- This is a planning aid, not an emergency or navigation service. Check times and access rules before setting off.

## Tech

React, TypeScript, Vite, Leaflet, Lucide icons, Bricolage Grotesque and DM Sans, all bundled locally. The installable app shell uses a web app manifest and a small generated service worker.
