# Sky Tracker

Which radio sources are above the Urania radio interferometer right now, which will drift through
the beam of its fixed dishes in the coming hours or days, and when?

Sky Tracker is a planning tool for the drift-scan interferometer of Volkssterrenwacht Urania at
Broechem (Belgium): two fixed dishes on an east–west baseline, observing at 1420.4 MHz (21 cm).
A source is recorded while the rotation of the sky carries it through the beam at its meridian
passage, so planning an observation means knowing what crosses the beam, and when.

> [!IMPORTANT]
> **This project was generated entirely by AI.** Every line of code, every test, the design and
> this documentation were written by Claude (Anthropic), working in Claude Code. A human set the
> requirements, made the decisions and reviewed the results, but wrote none of the code.
>
> The calculations are tested against JPL Horizons and against worked examples from the
> literature (see [Accuracy](#accuracy)), but nobody has verified them independently. Check
> critical results against another source before relying on them.

## What it does

- **Sky dome**: every object above the horizon, with the meridian and the dish beam drawn in.
- **Dish pointing**: set the elevation, the side of the zenith and the beam width; the app lists
  the sources that cross the beam, when they enter and leave it, and how far off-centre they pass.
- **Planning**: pick any date between 1800 and 2049 and a window of 12 hours to 7 days.
- **Animation**: play the window forward at 1 minute to 6 hours of sky per second, or scrub through it.
- **Passes and transits**: a timeline of every pass above a minimum altitude and a printable
  transit schedule.
- **Catalogue**: 40 classic radio sources, the Sun, the Moon and the planets Mercury to Neptune,
  plus your own objects (kept in your browser, with import and export).
- **Any site**: the station at Broechem is the default; any latitude, longitude and height can be used.
- English and Dutch, light and dark, each following your system by default.

It is a static site. All positional astronomy runs in the browser, in TypeScript; there is no
server and no tracking. The only request the app ever makes to another site is the optional
look-up of an object's coordinates by name at the [CDS Sesame](https://cds.unistra.fr/cgi-bin/Sesame)
name resolver, which happens only when you press the look-up button.

## Accuracy

Worst deviation from JPL Horizons (geocentric apparent right ascension and declination) at ten
dates between 1800 and 2049, asserted by the test suite:

| Body | Worst error |
|---|---|
| Sun | 0.00006° |
| Mercury, Venus, Mars | 0.00007° |
| Jupiter | 0.00014° |
| Saturn | 0.00011° |
| Uranus | 0.00042° |
| Neptune | 0.00064° |
| Moon | 0.0016° |

0.0004° is about a tenth of a second in the time of a transit. Altitudes are geometric: there is
no correction for atmospheric refraction. The full list of approximations, the algorithms and
their sources are in the [app's README](frontend/README.md).

## Run it

Requires Node.js 24.

```sh
cd frontend
npm ci
npm run dev
```

Then open <http://127.0.0.1:5173>.

The checks that every change must pass (the CI workflow runs the same four):

```sh
npm run lint
npm run check:scripts
npm run build
npm test
```

## Deploy to Cloudflare

`npm run build` writes a self-contained site to `frontend/dist/`. Asset URLs are relative, so it
works from any static host and from any folder.

The site is published as a Cloudflare Worker that serves static files only;
`frontend/wrangler.jsonc` tells Wrangler to upload `dist/`. With the Git integration (Workers
Builds), connect this repository and set:

| Setting | Value |
|---|---|
| Production branch | `main` |
| Root directory | `frontend` |
| Build command | `npm run build` |
| Deploy command | `npx wrangler deploy` |

The `name` in `frontend/wrangler.jsonc` is the name of the Worker in the Cloudflare dashboard.
The Node.js version is taken from `frontend/.node-version`. The response headers (a strict
Content-Security-Policy, and long-lived caching for the hashed files under `assets/`) come from
`frontend/public/_headers`, which the build copies into `dist/`.

To deploy from your own machine instead:

```sh
cd frontend
npm ci
npm run build
npx wrangler deploy
```

## Credits and sources

- **Algorithms**: J. Meeus, *Astronomical Algorithms*, 2nd ed. (Willmann-Bell, 1998).
- **Sun and planets**: the VSOP87D theory, P. Bretagnon and G. Francou, *Astron. Astrophys.*
  202, 309 (1988); series from the [IMCCE](https://ftp.imcce.fr/pub/ephem/planets/vsop87/),
  truncated for 1800–2050.
- **Nutation**: the IAU 1980 theory. **ΔT**: Espenak and Meeus polynomials, and observed values
  from USNO/IERS from 2005.
- **Reference positions for the tests**: [JPL Horizons](https://ssd.jpl.nasa.gov/horizons/).
- **Catalogue positions**: cross-checked against [SIMBAD](https://simbad.cds.unistra.fr/simbad/)
  (CDS, Strasbourg). The flux densities are approximate literature values.
- **Fonts**: IBM Plex Sans and IBM Plex Mono (SIL Open Font License 1.1), bundled with the site.

## Licence

No licence is granted. The source is published so that it can be read; all rights are reserved.
The bundled fonts and the data sources listed above keep their own terms.
