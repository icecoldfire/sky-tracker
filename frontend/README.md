# Sky Tracker

A static single-page app for planning observations with the Urania interferometer in
Broechem (or from any other place): which radio sources are up, when they transit, and which of them
drift through the beam of the dishes. Everything is computed in the browser; there is no server
behind it.

The instrument is a drift-scan interferometer: two fixed dishes on an east–west baseline
(149 wavelengths) at 1415.6 MHz (21.2 cm), just below the hydrogen line. Sources are recorded as they drift through the beam
at meridian passage, so the transit time and the transit altitude are the numbers that matter.

## What it does

- **Plan for** a moment: the date-time field is always in view; typing in it, or stepping a day or
  a week, fixes the page at that time, and **Now** returns to the live clock. The **window**
  (12 h to 7 d) is the stretch the passes, the transit schedule and the animation cover. Steps keep
  to the clock time that was chosen, across changes of the clock too: 02:30 becomes 03:30 on the
  night summer time skips it, and is 02:30 again a day further. A local time that comes twice, on
  the night summer time ends, means the first of the two; the page says so, and with times shown in
  UTC either can be chosen.
- **Dish pointing**: set the elevation of the dishes (towards south or north) and the beam width
  (HPBW, about 70° × 0.212 m / D for a dish of diameter D). The page then shows the declination the
  dishes point at, draws the beam on the sky dome, marks the time in the beam on the pass timeline,
  heads the right-hand column with what goes **through the beam** next (time in the beam, transit,
  offset from the beam centre, duration) and lists only those crossings in the schedule ("Show all
  transits" brings the rest back). With pointing off the headline list shows the next transits. A
  source's detail panel says when it is in the beam and can point the dishes at it: at its next upper
  transit or, while the dishes point below the celestial pole, at its next lower culmination if that is
  above the horizon.
  The rules, the same in the panel, the headlines, the schedule, the timeline and the counts:
  - A crossing is listed when the source is above the horizon at some moment of it. One that
    culminates below the minimum altitude is listed too, marked "below your minimum altitude"; the
    minimum altitude decides about the passes and the transits, not about the beam.
  - Every crossing that is under way at some moment of the window is listed, also when it culminates
    before the window opens or after it closes; it is then marked "began before the window" or
    "continues beyond the window". Until a source leaves the beam, the crossing in progress is shown,
    and only then the next one.
  - A source so close to the pole that it never leaves the beam is listed once.
  - The line above the dome counts sources; the schedule counts meridian passages.
  - When the dishes point below the celestial pole, what drifts through the beam is the _lower_
    culmination of the sources that do not set: the page then lists, marks and aims at those, and
    says so.
  - The offset from the beam centre is the angle on the sky between the culmination and the axis of
    the dishes, 0° to 180°. It is "higher" or "lower" as seen from the ground, or "across the
    zenith" when the source culminates on the other side of the zenith from the dishes. A culmination
    exactly at the zenith counts as south.
- **Time animation**: the bar under the dome plays the planned window. Play/pause, step back and
  forward by 10 minutes, back to start, a scrubber over the whole window, and four speeds (1 min,
  10 min, 1 h and 6 h of sky per second). The markers on the dome and the cursor on the pass
  timeline move with the animated time, and the read-out gives it as date, time and local sidereal
  time. The lists and the object table are worked out for where the animation rests: they follow
  when it pauses, and say which time they are for. Playback stops at the end of the window and
  pauses when the tab is hidden. With the scrubber focused, Space plays and pauses, the arrow keys
  move 10 minutes and Page Up/Down one hour; pressing or dragging on the time axis of the pass
  timeline scrubs as well. With "reduce motion" set in the system, nothing plays by itself and
  playback moves in one step a second instead of every frame.
- **Show**: the minimum altitude, a search on name and alias, a minimum flux, and the kinds of
  object. "Only objects that reach" the minimum altitude keeps the objects that do so at some moment
  of the window, and those of which the sky says it: a fixed source that reaches it at all, and the
  Sun, the Moon or a planet that does in the 48 hours after the time shown. The dome, the lists, the
  timeline, the schedule and the counts all keep the same objects. Kinds are told apart by the shape of their glyph, above and below the minimum altitude by
  filled and outlined; amber is kept for the beam and what is in it.
- **Add object** adds a source of your own, at fixed coordinates (so not of the kinds Sun, Moon or
  planet); "Look up" fills in its coordinates by asking the CDS name resolver in Strasbourg (Sesame/SIMBAD) straight from the browser; CDS may redirect the
  request to one of its mirror sites (at the time of writing the one at CfA Harvard). That lookup
  is the only request the app ever makes to another party, it is made only on that click, and it
  carries the name and nothing else; everything else works without a network.
- **Import or export** writes the custom objects to a JSON file (`sky-tracker-custom-objects.json`,
  format `sky-tracker/custom-objects`) and reads such a file back: valid new entries are added, the
  rest is reported with the reason, and nothing existing is replaced.
- **Print schedule** prints the transit schedule alone, headed by site, window, minimum altitude
  and the pointing in use; always black on white.
- **Theme**: System, Light or Dark, in the top bar. System follows the colour scheme of the
  operating system as it changes.
- **Language**: English or Dutch, in the top bar. Auto follows the languages the browser prefers.
  Numbers, days and months are written the way of the language; a number may be typed with a
  decimal point or a decimal comma in either.
- **Change** (next to the station) replaces the station by a place of your own: name, latitude,
  longitude and height above sea level.

The beam is taken as a circle with the beam width as its diameter. A source is in it while the angle
between its apparent direction, as seen from the site, and the axis of the dishes is at most half the
beam width. For a fixed source the entry and exit follow in closed form from the cosine rule on the
sphere, also close to the pole, where a source moves slowly along a strongly curved path. For the
Sun, the Moon and the planets they are searched for in the computed positions, to half a second, so
that their own motion counts. This is the work of `src/astro/beamCrossings.ts`; the geometry of the
pointing is in `src/astro/pointing.ts`.

## What is kept in the browser

All in `localStorage`, nothing anywhere else:

| Key                             | What                                            |
| ------------------------------- | ----------------------------------------------- |
| `sky-tracker.site.v1`           | A location of your own, when you set one        |
| `sky-tracker.language.v1`       | English or Dutch; absent while it is Auto       |
| `sky-tracker.pointing.v1`       | The dish pointing                               |
| `sky-tracker.custom-objects.v1` | The objects you added                           |
| `sky-tracker.theme.v1`          | Light or Dark; absent while the theme is System |

If the browser gives the page no storage, or has no room left, the objects you add and the settings
you change last until the page is closed, and the page says which; stored objects that cannot be read are never overwritten or removed without asking.

## Scripts

| Command                 | What it does                                                            |
| ----------------------- | ----------------------------------------------------------------------- |
| `npm run dev`           | Vite dev server on <http://127.0.0.1:5173>                              |
| `npm run build`         | Type-check with `tsc -b` (TypeScript 7), then `vite build` into `dist/` |
| `npm run preview`       | Serve the built `dist/`                                                 |
| `npm run lint`          | ESLint, type-aware for `src`, plus the Node scripts; `--max-warnings 0` |
| `npm run format`        | Prettier, over every file it knows; `npm run format:check` only looks   |
| `npm run knip`          | Knip: files, exports and dependencies nothing uses                      |
| `npm run check:scripts` | Type-check the Node scripts in `scripts/` with `tsc --checkJs`          |
| `npm test`              | Vitest, run once: both test projects (see below)                        |
| `npm run check`         | All of the checks below, in that order                                  |

Developed and tested on Node 24. Install with `npm ci`. A change is done when `npm run check` passes: `lint`,
`format:check`, `knip`, `check:scripts`, `build` and `test`.

Prettier leaves alone what is generated (`src/astro/vsop87Data.ts`) and what is frozen (the regression
fixtures); see `.prettierignore`. `knip.ts` tells Knip where the worker and the scripts start, and how a
stylesheet refers to the fonts.

`npm test` runs two Vitest projects: `astro` (the astronomy under `src/astro/`, in plain Node) and
`app` (everything else, in jsdom, including the accessibility checks with axe).

`src/astro/fixtures/regression/` holds frozen expected outputs that pin the behaviour of the sky
service (`src/astro/service.ts`). They are only updated deliberately, as a reviewed manual step.

## Hosting

`npm run build` writes a self-contained `dist/`: `index.html`, one script, one stylesheet, the
worker script and the font files. Every address in it is relative (`base: './'` in
`vite.config.ts`), so the folder works from the root of a site or from any sub-path, on any server
that serves static files; no rewrite rules and no server-side code are needed. Opening
`index.html` straight from disk does not work, because browsers do not start module workers from
`file:` addresses.

After loading, the page makes no network request except the name lookup described above. The
fonts (IBM Plex Sans and IBM Plex Mono, weights 400/500/600, latin and latin-ext) are bundled from
`@fontsource` and served from the same folder.

## While something is worked out

The page holds still. Nothing is put into the page, taken out of it or replaced because a calculation
starts, runs or ends:

- The last answer stays on screen until the new one replaces it in one step; the sky and the passes of
  one change arrive together. Headings, times and lengths in a section are those of the answer
  it shows, so a section never contradicts itself.
- `src/lib/answer.ts` is the one place that judges what an answer, or a failure, is to the question the
  controls ask now. An answer is marked as old (`aria-busy`, and dimmed when that lasts long enough to
  see) from the moment a control is changed that makes it wrong:

  | Changed                                            | Marked as old                                                            |
  | -------------------------------------------------- | ------------------------------------------------------------------------ |
  | the location, or the objects you added             | everything that is worked out                                            |
  | the time planned for, the minimum altitude         | the lists, the table, the timeline; the dome shows the new limit at once |
  | the length of the window                           | the passes, the headlines, the schedule                                  |
  | the pointing                                       | what is said of the beam                                                 |
  | the clock moving on, the animation or its scrubber | nothing: each list says which time it is for                             |
  | filters, time zone, language, theme                | nothing: they need no calculation                                        |

- Only a wait longer than `SLOW_CALCULATION_MS` is mentioned, by a mark beside the headings, for which
  there is always room, and by one polite status for screen readers.
- When a calculation fails, the answer for another location, or for the beam of another pointing, is
  hidden and the failure is shown in its place. Any other answer stays, and the failure is shown at the foot of
  the window. A failure counts only for the question it belongs to.
- Before the first answer each section holds its place with its own frame: the same headings, axis and
  key as with an answer, over empty rows made of the same elements, so no height is written down
  twice. How many rows is in `src/lib/usualRows.ts`: what the built-in catalogue gives in 24 hours
  at the station, which a test compares with the engine for every month of a year.
- Lists whose length varies in normal use have a minimum height, and read-outs of the time have fixed
  widths. The headlines name the end of the window, which stays the same while the time shown moves.
- What belongs to the dish pointing keeps its room while the pointing is off: the fields are dimmed
  and disabled, and show what "Apply dish pointing" will apply.
- The name of a location has one line in the bar, and in the heading of the sky one or, on a narrow
  page, two. A name that is too long is cut off there; the whole of it is in the text and on hover.
- `index.html` asks for the fonts together with the script, so the page is not laid out in another
  face first.
- Controls are not disabled while something is worked out, and never lose the focus.

## Languages

Every text the user sees or hears lives in `src/i18n/locales/en.json` and `nl.json`, grouped by
part of the page; the components hold none, except the screen that says the app cannot start
(`CrashScreen.tsx`), which must work without them. The layer around the files is small and in-house:

- `{name}` stands for a value, `<name>…</name>` marks a fragment that is shown in its own way (a
  link, say). A message that depends on a number is an object with a text for each plural category
  of `Intl.PluralRules`, chosen by the parameter `count`. Only a message with that parameter can
  have plural forms. It must have them where English does, and may where English does not, for a
  language that needs them.
- `t('plan.dateTime', { zone })` gives a text, `rich(…)` one with marked fragments. The keys are
  typed from `en.json` and the parameters from `placeholders.ts`, so a wrong key or a forgotten
  parameter does not compile.
- The files are checked when the page starts (`messages.ts`) and by the tests: the same keys,
  placeholders and marks in every language, all plural forms, no empty texts. A faulty file does not
  leave the page blank: it says which message is wrong.
- Modules below the user interface never word an error. They say which one it is as data
  (`src/model/problem.ts`), and `problemText.ts` finds the sentence.

To add a language, put its JSON file next to the others, with the same keys, and register it with
one line in `src/i18n/locales/index.ts`. Its name, short code and locale are in the file itself,
under `language`.

The words used for the astronomy in Dutch:

| English                           | Dutch                             |
| --------------------------------- | --------------------------------- |
| altitude                          | hoogte                            |
| azimuth                           | azimut                            |
| right ascension                   | rechte klimming                   |
| declination                       | declinatie                        |
| hour angle                        | uurhoek                           |
| sidereal time                     | sterrentijd                       |
| transit                           | (meridiaan)doorgang               |
| lower culmination                 | onderste culminatie               |
| transit schedule                  | doorgangsschema                   |
| rise, set                         | opkomst, ondergang                |
| pass (above the minimum altitude) | periode boven de minimumhoogte    |
| minimum altitude                  | minimumhoogte                     |
| window                            | tijdvenster                       |
| dish, dish pointing               | schotel, richting van de schotels |
| elevation (of a dish)             | elevatie                          |
| beam, beam width                  | bundel, bundelbreedte             |
| across the zenith                 | voorbij het zenit                 |
| flux density                      | fluxdichtheid                     |
| calibrator                        | ijkbron                           |
| height above sea level            | hoogte boven zeeniveau            |

`LST`, `UTC` and the names of zones are the same in both.

## Layout of the code

- `src/astro/` — the astronomy: positions, rise/transit/set, passes, beam crossings
  (`service.ts` is the entry).
- `src/skyData/` — `SkyData`, the one interface the user interface gets its data through (sky,
  passes, tracks, positions, objects, lookup, import and export), with the React context that hands
  the implementation to the components. `localSkyData.ts` implements it on the catalogue, the
  store of custom objects, the name lookup and the _engine_. The engine runs `src/astro` in a Web
  Worker (`engineClient.ts`, `engine.worker.ts`, `runJob.ts`) behind a typed message protocol
  (`engine.ts`): one job at a time, jobs nobody waits for any more are never sent. The planetary
  series are therefore loaded by the worker only, and nothing blocks the page: a 7-day window
  takes about 55 ms to work out with a pointing and 45 ms without, a sky about 20 ms, the positions
  for one animation frame 1 ms.
  Tests run the same jobs in place (`src/test/directEngine.ts`).
- `src/model/` — the shapes of the data that passes through `SkyData`.
- `src/catalog/` — the built-in catalogue (`src/data/catalog.json` plus the Sun, the Moon and the
  planets), the default site, the rules for custom objects, their store in `localStorage`, and the
  export file format.
- `src/lookup/` — the CDS Sesame name lookup.
- `src/i18n/` — the language files and what puts them on the page (see [Languages](#languages)).
- `src/lib/` — pure helpers: formatting, sexagesimal parsing, dome and timeline geometry, what
  is in the beam now, filters, saved settings, the theme, and the playback (`playback.ts` is the state and
  its transitions, `playbackController.ts` adds the clock, with injectable animation frames).
- `src/hooks/` — `useQuery` (a calculation with abort and retry; the last answer and the last failure
  come with the settings they were asked for), `useInStep` (hands out the answers of several
  calculations together), `useSlow` (whether a wait has become long enough to mention),
  `useAction`, `useDeletions` (deletions that complete whatever is on the page), `useNow`,
  `usePlayback`.
- `src/components/` — one `.tsx` and one `.css` per component.
- `src/styles/` — `tokens.css` (every colour, type size and spacing step; colours are written once
  as `light-dark(light, dark)`), `fonts.css` and `base.css`.
- `scripts/generate-vsop87.mjs` — generates `src/astro/vsop87Data.ts` from the official IMCCE files.

## TypeScript 7 and ESLint

`tsc` is the native TypeScript 7 compiler: it comes from the `@typescript/native` alias
(`npm:typescript@^7.1.2`) and does all type-checking for `npm run build` and
`npm run check:scripts`. typescript-eslint 8 still needs the classic JavaScript compiler API, which
TypeScript 7 does not ship, so the `typescript` package name is aliased to Microsoft's
`@typescript/typescript6` compatibility package; type-aware lint rules therefore run on the
TypeScript 6.0 API. This is the side-by-side setup described in the TypeScript 7.0 release notes;
drop the alias once typescript-eslint supports TypeScript 7 directly.

ESLint stays on 9.x: the latest `eslint-plugin-jsx-a11y` (6.10.2) only accepts ESLint up to 9, so
npm prints a deprecation notice for ESLint 9 on install. Move to ESLint 10 when the plugin supports
it.

## Astronomy

Everything is computed in `src/astro/`, mostly after J. Meeus, _Astronomical Algorithms_
(2nd ed.):

- `time.ts` – Julian date, mean and apparent sidereal time (ch. 7, 12), and ΔT = TT − UT: before
  2005 from the Espenak–Meeus polynomial expressions (NASA eclipse site, "Polynomial Expressions
  for Delta T"), from 2005 on interpolated between observed USNO/IERS values (2005–2025);
- `coords.ts` – horizontal and ecliptic coordinates, rigorous precession from J2000 to the date,
  obliquity, diurnal parallax (ch. 13, 21, 22, 40). Positions of date carry their equinox:
  mean-equinox positions are paired with mean sidereal time, true-equinox positions with apparent
  sidereal time;
- `nutation.ts` – nutation in longitude and obliquity, the 63 terms of the IAU 1980 theory in
  table 22.A (checked against example 22.a);
- `apparent.ts` – apparent place of the fixed sources: annual aberration (eq. 23.2) and nutation
  on top of the precession (checked against example 23.a to 0.05″);
- `vsop87.ts`, `vsop87Data.ts` – the VSOP87D planetary theory: the evaluator, and the series for
  Mercury to Neptune and the Earth, generated from the official IMCCE files by
  `scripts/generate-vsop87.mjs` (the header of `vsop87Data.ts` documents source, cut rule and term
  counts); checked against the official check values;
- `sun.ts`, `earth.ts` – apparent position of the Sun from the VSOP87 Earth (ch. 25, higher
  accuracy);
- `moon.ts` – the complete series of ch. 47 (60 + 60 periodic terms plus the additive terms), true
  equinox of date;
- `planets.ts` – apparent places of Mercury to Neptune from VSOP87: light-time, FK5 correction,
  aberration and nutation (ch. 33);
- `ephemeris.ts` – per-calculation interpolation table for the Sun and the planets (cubic through
  grid points three hours apart, within 0.01″ of the direct computation), so that a scan does not
  re-evaluate the series thousands of times;
- `events.ts` – rise/transit/set and passes: analytic for fixed sources, numerical (5-minute scan
  plus bisection to under a second) for Sun, Moon and planets;
- `pointing.ts`, `beamCrossings.ts` – where the dishes point, and when something is in their beam:
  analytic for fixed sources, numerical for Sun, Moon and planets.

A pass lists **every** upper culmination inside it: a circumpolar source such as Cas A at Broechem
has one per sidereal day of the window, and a pass clipped by the window before or after its
culmination has none. It lists every **lower** culmination as well, which only a source that stays
above the minimum altitude all day has: for a fixed source half a sidereal day from the upper one,
at altitude dec + lat − 90° (north of the equator); for the Sun, the Moon and the planets found by the same
numerical scan as the upper ones, their own motion included. The side of the zenith is that of the
computed azimuth at the culmination.

### Accuracy

Sun and planets come from the VSOP87D theory (Bretagnon & Francou 1988), with the series truncated for use between 1800 and 2050. Over that span the truncated series keep a planet's geocentric direction within 0.4″ of the full theory (worst measured 0.37″, for Venus, at 5000 evenly spaced epochs) and the Earth's heliocentric position within 0.05″. Outside 1800–2050 the truncation error is not controlled, which is why the app accepts only those years.

Worst deviation from JPL Horizons (geocentric apparent RA/Dec) at ten epochs between 1800 and
2049:

| Body                 | Worst error                                                      |
| -------------------- | ---------------------------------------------------------------- |
| Sun                  | 0.00006°                                                         |
| Mercury, Venus, Mars | 0.00007°                                                         |
| Jupiter              | 0.00014°                                                         |
| Saturn               | 0.00011°                                                         |
| Uranus               | 0.00042°                                                         |
| Neptune              | 0.00064°                                                         |
| Moon                 | 0.0016° (topocentric altitude from a Belgian site within 0.002°) |

0.0004° is a tenth of a second in the time of a transit.

### Remaining approximations

- Altitudes are geometric: no atmospheric refraction.
- The embedded VSOP87 series are truncated and the truncation was verified for 1800–2050 only
  (see above); the app accepts the years 1800–2049.
- Nutation is the 63-term series of Meeus' table 22.A, not the complete 106-term IAU 1980 theory
  (difference about 0.001″).
- Fixed sources: no proper motion or parallax, no diurnal aberration (0.3″), no light deflection.
- ΔT after 2025 is held at the last observed value, 69.14 s. That is a prediction (ΔT has been
  flat since about 2017); each second of error moves the Moon by 0.5″ and nothing else
  measurably.
- The Sun's and planets' positions are for the centre of the disc. The observer's height above sea
  level only enters the diurnal parallax.
- For the sky, the passes and the altitude track, fixed sources are reduced to their apparent
  place once per calculation, at its start, not per sample: over a 168 h window precession,
  aberration and nutation change it by about 0.001° in total (a quarter of a second in the time of
  the last transit).
- The analytic rise/transit/set of fixed sources uses a constant sidereal rate.
- The numerical scan samples every 5 minutes plus the culmination instants and refines to 0.5 s.
  It treats the culminations as the extremes of altitude, which is exact for fixed sources and off
  by seconds for the Moon; a moving body that stays above (or below) the minimum altitude for less than that
  around a culmination can be missed.
- For Sun, Moon and planets the page says whether they are above the minimum altitude over the coming
  48 hours, not "always" or "never"; a rise or set further away is searched for up to 30 days ahead and shown as "not
  within the next 30 days" beyond that.
- A fixed source that only grazes the minimum altitude at culmination (within rounding) counts as never
  reaching it.
- Built-in flux densities are approximate literature values (10–20 %), absent where a single
  number is not meaningful.
- The beam is taken as a circle with a sharp edge.
- The Sun, the Moon and the planets are looked for in the beam within an hour of their culmination;
  their own motion shifts the moment they are nearest to the beam axis by minutes at most.
