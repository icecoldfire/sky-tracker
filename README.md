# Sky Tracker

Which radio sources drift through the beam of the Urania interferometer, and when?

Sky Tracker is a planning tool for the drift-scan radio interferometer of Volkssterrenwacht Urania
at Broechem, Belgium: two fixed dishes on an east–west baseline, observing at 1415.6 MHz (21.2 cm).
The dishes do not track. A source is recorded while the rotation of the sky carries it through the
beam, so planning an observation means knowing what crosses the beam, and at what time.

![The sky dome, the dish pointing and the list of sources that cross the beam](docs/screenshots/overview-dark.jpg)

> [!IMPORTANT]
> **This project was generated entirely by AI.** Every line of code, every test, the design and
> this documentation were written by Claude (Anthropic), working in Claude Code. A human set the
> requirements, made the decisions and reviewed the results, but wrote none of the code.
>
> The calculations are tested against JPL Horizons and against worked examples from the
> literature, but nobody has verified them independently. Check critical results against another
> source before relying on them.

## What you can do with it

- **See the sky now.** The dome shows every object above the horizon, the meridian and the beam.
- **Set the dish pointing.** Enter the elevation, north or south, and the beam width. The app
  lists each source that crosses the beam: when it enters and leaves, and how far off-centre it
  passes.
- **Plan ahead.** Pick any date from 1800 to 2049 and a window of 12 hours to 7 days.
- **Play time forward.** Run the window at 1 minute to 6 hours of sky per second, or drag
  through it.
- **Read the timeline.** Every pass above your minimum altitude, with the beam crossings marked,
  and a transit schedule you can print.
- **Add your own objects.** The catalogue has 40 classic radio sources, the Sun, the Moon and the
  planets. Your own objects stay in your browser and can be exported and imported.
- **Use another site.** Broechem is the default; any latitude, longitude and height works.

The app is in English and Dutch, with a light and a dark theme. Both follow your system until
you choose.

| Passes and beam crossings                                                               | Light theme                                                              |
| --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| ![Timeline of passes, with beam crossings in amber](docs/screenshots/timeline-dark.jpg) | ![The same page in the light theme](docs/screenshots/overview-light.jpg) |

## Privacy

Sky Tracker is a static site. All calculations run in your browser; there is no server and no
tracking. The only request it ever sends elsewhere is the optional look-up of an object's
coordinates by name at the [CDS Sesame](https://cds.unistra.fr/cgi-bin/Sesame) name resolver, and
only when you press the look-up button.

## Accuracy

Worst difference from JPL Horizons at ten dates between 1800 and 2049. The test suite fails if
any of these gets worse than its documented limit.

| Body                 | Worst error |
| -------------------- | ----------- |
| Sun                  | 0.00006°    |
| Mercury, Venus, Mars | 0.00007°    |
| Jupiter              | 0.00014°    |
| Saturn               | 0.00011°    |
| Uranus               | 0.00042°    |
| Neptune              | 0.00064°    |
| Moon                 | 0.0016°     |

An error of 0.0004° is about a tenth of a second in the time of a transit. Altitudes are
geometric: atmospheric refraction is not applied. The algorithms, their sources and the full list
of approximations are in the [app's README](frontend/README.md).

## Run it

You need Node.js 24.

```sh
cd frontend
npm ci
npm run dev
```

Then open <http://127.0.0.1:5173>.

`npm run build` writes the finished site to `frontend/dist/`. It is plain static files with
relative URLs, so any static host can serve it, from any folder.

Every change must pass these checks, which the CI workflow also runs; `npm run check` runs them all:

```sh
npm run lint
npm run format:check
npm run knip
npm run check:scripts
npm run build
npm test
```

## Credits and sources

- **Algorithms**: J. Meeus, _Astronomical Algorithms_, 2nd ed. (Willmann-Bell, 1998).
- **Sun and planets**: the VSOP87D theory, P. Bretagnon and G. Francou, _Astron. Astrophys._
  202, 309 (1988); series from the [IMCCE](https://ftp.imcce.fr/pub/ephem/planets/vsop87/),
  truncated for 1800–2050.
- **Nutation**: the IAU 1980 theory.
- **ΔT**: Espenak and Meeus polynomials, and observed values from USNO/IERS from 2005.
- **Reference positions for the tests**: [JPL Horizons](https://ssd.jpl.nasa.gov/horizons/).
- **Catalogue positions**: cross-checked against [SIMBAD](https://simbad.cds.unistra.fr/simbad/)
  (CDS, Strasbourg). The flux densities are approximate literature values.
- **Fonts**: IBM Plex Sans and IBM Plex Mono (SIL Open Font License 1.1), bundled with the site.

## Licence

No licence is granted. The source is published so that it can be read; all rights are reserved.
The bundled fonts and the data sources listed above keep their own terms.
