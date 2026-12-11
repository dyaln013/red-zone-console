# Red Zone Console

**A map-based console for planning relocation away from landslides, floods and coastal erosion**

Dylan Augustine Prabhu, Team Epsilons

This was my submission to the SIH 2026 hackathon with Team Epsilons, and it took us to the final round of our college hackathon.

Red Zone Console was built for Smart India Hackathon problem statement 26191 (Ministry of Home Affairs). It is meant for a disaster management officer who has to work out which villages are at risk, where the people could move to, and how they would get there.

The main idea is to keep the reasoning visible. A relocation decision tends to get challenged, so the officer needs to be able to explain it. For that reason the hazard score is a weighted sum of published factors, and the console shows the factor table and the data source next to each number. I chose this over a trained model, which would be harder to explain.

## What it does

There are two screens:

| Screen | Route | What it shows |
|--------|-------|---------------|
| National view | `#/` | habitation points across India with hazard scores, published hazard overlays and rainfall |
| Evacuation workspace | `#/evac/<habitation-id>` | one habitation up close, with candidate relocation zones, routes to them and resettlement checks |

Four cases can be selected. The console was first built around Wayanad, and the others were added later.

| Case | Region | Hazard | Event |
|------|--------|--------|-------|
| Wayanad | Wayanad, Kerala | Landslide | Debris flow at Chooralmala and Mundakkai, 30 July 2024 |
| Kendrapara | Kendrapara, Odisha | Coastal erosion | Cyclone Fani, May 2019, on top of long-term shoreline retreat |
| Assam | Brahmaputra valley, Assam | Flood | Live, no fixed event |
| Sundarbans | South 24 Parganas, West Bengal | Coastal erosion | Live, no fixed event |

For the Wayanad case, the console suggested Elstone tea estate near Kalpetta as a top candidate for relocation. This matches what happened after the 2024 landslides, where the Kerala government chose Elstone Estate for its rehabilitation township.

In the evacuation workspace you can:

- compare short-term camp sites with permanent resettlement sites
- see routes to a chosen zone, mark a road segment as blocked and get a new route
- switch to a 3D relief view of the terrain
- ask the chatbot on each panel about the figures shown there

## Requirements

- Node 18 or later
- a desktop browser at least 1024 px wide
- Python 3, only if you want to rebuild the data with the scripts in `scripts/`

## Usage

```
npm install
npm run dev
```

The dev server runs at http://localhost:5180. To build it:

```
npm run build
npm run preview
```

The chatbot works offline from prepared answers. To connect it to an OpenAI model, copy `.env.example` to `.env.local` and set `VITE_OPENAI_API_KEY`. That key ends up in the browser bundle, so use it for local runs only. For a public deployment, set `VITE_EXPLAIN_PROXY` to your own endpoint.

## Method

- **Hazard score:** a weighted sum of normalised factors, shown with its factor table.
- **Rainfall:** satellite rainfall (NASA IMERG) is compared with return levels fitted to the same location's own record, since the satellite reads lower than rain gauges here.
- **Relocation zones:** 100 m grid cells are filtered by slope, hazard class and land use, grouped into zones and ranked. Short-term camps follow the Sphere standards. Permanent sites use stricter rules.
- **Routes:** shortest paths over the OpenStreetMap road network. Each segment gets a risk score from hazard, flood and slope, and routes are ranked by their worst segment first, then by time.
- **Long-term checks:** distances to health centres, schools and roads are compared with the thresholds in the Third Schedule of the RFCTLARR Act 2013.

The full write-up is in [docs/technical-documentation.html](docs/technical-documentation.html), also available as a [PDF](docs/RedZoneConsole-Technical-Documentation.pdf).

## Limitations

- The outputs have not been validated against recorded outcomes.
- Most habitation points on the national map are synthetic and were added to give the map a realistic density.
- The road network covers tertiary roads and above, so the first and last stretch of a route is often missing and travel times come out low.
- Satellite rainfall for the Wayanad event is well below the rain gauge record.

## Acknowledgements

- Hazard layers: Geological Survey of India, Kerala SDMA, NRSC (ISRO), NCSCM, INCOIS
- Rainfall: NASA GPM IMERG, ECMWF open data, ERA5
- Terrain and roads: Copernicus GLO-30 DEM, OpenStreetMap
- Flood hazard maps: WRI Aqueduct
- Built with React, TypeScript, Vite and MapLibre GL JS
