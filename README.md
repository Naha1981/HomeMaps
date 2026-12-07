# HomeMaps / Property Vision

HomeMaps is NahaLabs' property discovery, visual exploration and lead-conversion application. It combines an agent listing workspace with a no-sign-in buyer experience, map-based exploration, room-photo tours and A2UI-rendered property assistants.

## Product surfaces

- **Buyer listing:** open a published listing with `/?l=<listing-slug>`. Buyers can inspect the listing, browse its uploaded photos, explore the property's map and nearby homes, view neighbourhood information, save a shortlist, use the property assistants and request contact or a viewing.
- **Agent workspace:** open `/?view=agent`. Agents can register or sign in, manage listings, add room photographs, classify rooms, create estimated depth effects, create a cinematic video, share a buyer link and inspect visitor/lead activity.
- **Map demo:** the root route opens the original map exploration demo.

## Current technical architecture

- React 19, TypeScript and Vite.
- Cloudflare Pages Functions for the API and Cloudflare D1 for application data.
- MapLibre GL for the property and nearby-listing maps.
- OpenFreeMap vector tiles, OpenStreetMap-derived data, Overpass, Nominatim and OSRM for map/place workflows.
- Optional EOX Sentinel-2 cloudless imagery as a regional satellite layer. This is not high-resolution property imagery and is not a substitute for current aerial photography.
- Google A2UI React renderer and web-core message processor for constrained, data-driven assistant interfaces. The current application renderer imports the A2UI `v0_8` React entry point.
- Cloudflare Workers AI, when the `AI` binding is available, with deterministic rule parsing as a fallback for supported map and room commands.
- Three.js-based depth/photo viewing utilities and browser-side photo processing.

## Buyer functionality

- Published listing details, agent contact and consent-based lead capture.
- Room-classified agent photographs and a cinematic photo tour.
- A depth-based look-around effect for photographs where depth data exists. This is an estimated single-image effect, **not** a verified 3D room reconstruction.
- A multi-listing satellite map with listing pins and cards.
- A primary property map with building-footprint snapping when suitable map data is available.
- Conversational map commands for place lookup, nearby amenities, routes, price filtering, property comparison, viewing and affordability actions.
- A2UI-generated results and forms from a fixed component/action catalogue.
- Neighbourhood summaries, saved shortlist and six property assistants: PropertyBot, ValuationBot, FinanceBot, LocationBot, ViewingBot and SalesBot.
- WhatsApp click-to-chat for enquiries and viewing requests.

## Agent functionality

- Account registration, login and recovery-code reset.
- Listing creation and editing, location lookup, listing status and publication.
- Photo upload, AI-assisted room classification and agent correction of room labels.
- Browser-side depth estimation and MP4 tour creation.
- Shareable buyer links and visitor/lead activity.

## Important product truth and data rules

- Room-photo similarity groups are heuristic groupings; they do not establish camera position or guarantee that two photographs show different corners.
- A single photograph cannot reveal a real, unphotographed viewpoint.
- Depth effects and virtual staging must be labelled as generated/estimated rather than actual property evidence.
- Neighbourhood data from OpenStreetMap can be incomplete or out of date. Display its source and avoid treating missing records as proof that a service does not exist.
- Valuation and affordability outputs are estimates from supplied listing/comparable data and calculator assumptions, not professional appraisals, mortgage approvals or financial advice.
- Buyer identity/contact details must only be shared with the agent after the buyer's explicit consent.

## Local development

Requirements: Node.js 22 or newer and npm.

```bash
npm ci
npm run dev
```

The development server runs through `tsx server.ts`.

## Validation

```bash
npm run lint
npm run build
npx tsx tests/living-interface.test.ts
node public/bond/tests/test.cjs
```

## Deployment notes

- The Cloudflare Pages project uses `wrangler.toml`, Pages Functions under `functions/api` and a D1 binding named `DB`.
- Configure the real D1 database ID in deployment settings; the committed `wrangler.toml` contains a placeholder and is not deploy-ready as-is.
- Bind Cloudflare Workers AI as `AI` to enable model-assisted intent parsing. Rule-based parsing remains available for the supported command patterns.
- Set only the external API credentials required by the routes and map experience that you enable. Never commit production secrets.
- Yoco checkout/subscription billing and automated WhatsApp Business API notifications are not documented as implemented capabilities in this branch; treat them as future commercial work until integrated and tested.

## Licensing and attribution

Review the upstream terms and attribution requirements for each map tile, geographic data, imagery, AI model and library used by the deployment. In particular, follow OpenStreetMap/ODbL attribution and the configured imagery provider's attribution terms.
