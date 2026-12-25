// @ts-check
// Generates `src/astro/vsop87Data.ts`: the VSOP87D series of Mercury to Neptune, truncated for
// use between 1800 and 2050.
//
// Usage:
//
//     node scripts/generate-vsop87.mjs <directory with VSOP87D.mer … VSOP87D.nep> [output file]
//
// The input files are the official ones of the IMCCE, <https://ftp.imcce.fr/pub/ephem/planets/vsop87/>
// (`VSOP87D.mer`, `.ven`, `.ear`, `.mar`, `.jup`, `.sat`, `.ura`, `.nep`). If the directory also holds
// the official check file `vsop87.chk`, the untruncated series are verified against it. Nothing is
// downloaded and the files are read as text only. No dependencies beyond Node itself.
//
// A term is kept when its amplitude in 1800 reaches the cut level ε of its body: see `applyCut` below for
// the exact rule and `emitHeader` for the wording that ends up in the generated file.
// The script stops without writing anything if the truncated series deviate from the untruncated ones by
// more than the bounds stated in that header.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { argv, exit, stderr, stdout } from 'node:process';
import { fileURLToPath } from 'node:url';

/**
 * Per body: file extension, name in the file headers (also the name of the exported constant), and the
 * cut level ε in radians.
 *
 * The cut levels were selected from the ladder 1, 2, 5 × 10ⁿ
 * with 400 randomly drawn epochs between 1800 and 2050, aiming at 0.05″ for the Earth and 0.3″ for the
 * geocentric direction of a planet. That selection depends on the epochs drawn, so it is not repeated
 * here: the levels are constants, and the deviation they give is measured anew at the
 * evenly spaced epochs below, checked against the bounds {@link EARTH_BOUND_ARCSEC} and
 * {@link PLANET_BOUND_ARCSEC}, and written to the header. At those epochs three planets exceed the 0.3″
 * aimed at (Venus 0.37″, Mars and Jupiter 0.32″), hence the bound of 0.4″.
 */
const BODIES = [
  { extension: 'mer', name: 'MERCURY', epsilon: 2e-7 },
  { extension: 'ven', name: 'VENUS', epsilon: 5e-8 },
  { extension: 'ear', name: 'EARTH', epsilon: 1e-8 },
  { extension: 'mar', name: 'MARS', epsilon: 2e-8 },
  { extension: 'jup', name: 'JUPITER', epsilon: 1e-7 },
  { extension: 'sat', name: 'SATURN', epsilon: 5e-8 },
  { extension: 'ura', name: 'URANUS', epsilon: 5e-8 },
  { extension: 'nep', name: 'NEPTUNE', epsilon: 2e-7 },
];
const EARTH = 'EARTH';

/**
 * Position of a variable of version D in a triple (longitude, latitude, radius).
 * @typedef {0 | 1 | 2} Component
 */
/** @typedef {[number, number, number]} Triple Longitude, latitude and radius, or x, y and z. */

/**
 * The variables of version D, by their number in the file headers.
 * @type {readonly { number: number, component: Component, field: string }[]}
 */
const VARIABLES = [
  { number: 1, component: 0, field: 'longitude' },
  { number: 2, component: 1, field: 'latitude' },
  { number: 3, component: 2, field: 'radius' },
];
/** @type {Component} */
const RADIUS = 2;

const SOURCE_URL = 'https://ftp.imcce.fr/pub/ephem/planets/vsop87/';
const CHECK_FILE = 'vsop87.chk';
const DEFAULT_OUTPUT = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'astro', 'vsop87Data.ts');

/** Header line of one series, e.g. ` VSOP87 VERSION D4    MERCURY   VARIABLE 1 (LBR)       *T**0   1380 TERMS`. */
const SERIES_HEADER = /^ VSOP87 VERSION D4\s+(\w+)\s+VARIABLE (\d) \(LBR\)\s+\*T\*\*(\d)\s+(\d+) TERMS?\s/;
/** A number as printed in the files. */
const DECIMAL = /^-?\d+\.\d+$/;
/** The phase of the constant terms −A: π to the eleven decimals of the files. */
const PI_AS_PRINTED = '3.14159265359';

const J2000 = 2_451_545.0;
const DAYS_PER_MILLENNIUM = 365_250;
/** |τ| in 1800, the far end of the supported range, in Julian millennia. */
const TAU_MAX = 0.2;
/** Julian dates of 1800-01-01 and 2050-01-01, the span over which the truncation is measured. */
const SPAN_START_JD = 2_378_496.5;
const SPAN_END_JD = 2_469_807.5;
/** Number of test epochs, the midpoints of that many equal parts of the span (one every 18 days). */
const EPOCH_COUNT = 5000;
const ARCSEC_PER_RADIAN = (180 / Math.PI) * 3600;
/**
 * Bounds on the worst deviation of the truncated series at the test epochs, in arcseconds: the Earth's
 * heliocentric direction and relative distance, and a planet's geocentric direction. They are stated in
 * the generated header, so a table that exceeds them is not written.
 */
const EARTH_BOUND_ARCSEC = 0.05;
const PLANET_BOUND_ARCSEC = 0.4;
/** Largest difference allowed between the untruncated series and the check file, radians or au. */
const CHECK_TOLERANCE = 2e-10;
/** Number of VSOP87D entries in the official check file: 8 bodies at 10 epochs. */
const CHECK_ENTRY_COUNT = 80;

/**
 * @typedef {object} Term
 * @property {string} phaseText The phase as printed in the file.
 * @property {number} amplitude
 * @property {number} phase
 * @property {number} frequency
 * @property {boolean} kept Whether the term survives the cut.
 */
/**
 * @typedef {object} Block One series of the file: a variable multiplied by a power of τ.
 * @property {number} variable The number of the variable in the file headers.
 * @property {Component} component
 * @property {number} power
 * @property {Term[]} terms
 */
/**
 * @typedef {object} Body
 * @property {string} name
 * @property {number} epsilon The cut level ε, radians.
 * @property {Block[]} blocks
 * @property {number} termCount
 */

/**
 * Stop with `message` unless `condition` holds.
 * @param {boolean} condition @param {string} message @returns {asserts condition}
 */
function ensure(condition, message) {
  if (!condition) throw new Error(message);
}

/**
 * The text of a field that must be a number as printed in the files.
 * @param {string | undefined} field @param {string} where The file and line, for the error message.
 * @param {string} line @returns {string}
 */
function decimalField(field, where, line) {
  if (field === undefined || !DECIMAL.test(field)) throw new Error(`${where}: cannot read the term "${line}"`);
  return field;
}

/**
 * The series header of a line, or `null` for any other line.
 * @param {string} line @param {string} where The file and line, for the error message.
 * @returns {{ bodyName: string, variable: number, component: Component, power: number, declared: number } | null}
 */
function parseSeriesHeader(line, where) {
  const header = SERIES_HEADER.exec(line);
  if (header === null) return null;
  const [, bodyName, variableText, powerText, declaredText] = header;
  if (bodyName === undefined || variableText === undefined || powerText === undefined || declaredText === undefined) {
    throw new Error(`${where}: incomplete series header "${line}"`);
  }
  const variable = VARIABLES.find(({ number }) => number === Number(variableText));
  if (variable === undefined) throw new Error(`${where}: version D has no variable ${variableText}`);
  return {
    bodyName,
    variable: variable.number,
    component: variable.component,
    power: Number(powerText),
    declared: Number(declaredText),
  };
}

/**
 * Parse one VSOP87D file, checking the declared term count of every series.
 * @param {string} text @param {string} file The name of the file, for error messages.
 * @param {string} name @param {number} epsilon @returns {Body}
 */
function parseBody(text, file, name, epsilon) {
  /** @type {Block[]} */
  const blocks = [];
  /** @type {{ block: Block, declared: number, where: string } | undefined} */
  let current;
  /** @param {{ block: Block, declared: number, where: string } | undefined} series */
  const close = (series) => {
    if (series === undefined) return;
    const { block, declared, where } = series;
    ensure(
      block.terms.length === declared,
      `${where}: ${name} variable ${block.variable} T**${block.power} has ${block.terms.length} terms, ${declared} declared`,
    );
  };
  for (const [index, line] of text.split(/\r?\n/).entries()) {
    if (line.trim() === '') continue;
    const where = `${file}:${index + 1}`;
    const header = parseSeriesHeader(line, where);
    if (header !== null) {
      close(current);
      ensure(header.bodyName === name, `${where}: expected the series of ${name}, found ${header.bodyName}`);
      ensure(
        !blocks.some((other) => other.variable === header.variable && other.power === header.power),
        `${where}: variable ${header.variable} T**${header.power} appears twice`,
      );
      /** @type {Block} */
      const block = { variable: header.variable, component: header.component, power: header.power, terms: [] };
      blocks.push(block);
      current = { block, declared: header.declared, where };
      continue;
    }
    if (current === undefined) throw new Error(`${where}: a term precedes the first series header`);
    // The last three columns of a term line are A, B and C.
    const fields = line.trim().split(/\s+/);
    const amplitudeText = decimalField(fields.at(-3), where, line);
    const phaseText = decimalField(fields.at(-2), where, line);
    const frequencyText = decimalField(fields.at(-1), where, line);
    current.block.terms.push({
      phaseText,
      amplitude: Number(amplitudeText),
      phase: Number(phaseText),
      frequency: Number(frequencyText),
      kept: false,
    });
  }
  close(current);
  ensure(blocks.length > 0, `${file}: no series found`);
  const termCount = blocks.reduce((sum, block) => sum + block.terms.length, 0);
  return { name, epsilon, blocks, termCount };
}

/**
 * Apply the cut rule: a term is kept when `A·0.2^α ≥ ε` (L and B) or `A·0.2^α ≥ ε·R₀` (R, with R₀ the
 * constant term of the radius vector).
 * @param {Body} body
 */
function applyCut(body) {
  const radius = body.blocks.find((block) => block.component === RADIUS && block.power === 0);
  const scale = radius?.terms[0]?.amplitude;
  if (scale === undefined) throw new Error(`${body.name}: no constant term of the radius vector`);
  for (const block of body.blocks) {
    const divisor = block.component === RADIUS ? scale : 1;
    for (const term of block.terms) {
      term.kept = (Math.abs(term.amplitude) * TAU_MAX ** block.power) / divisor >= body.epsilon;
    }
  }
}

/**
 * Longitude, latitude and radius at τ from all terms (`full`) and from the kept terms only (`cut`).
 * @param {Body} body @param {number} tau @returns {{ full: Triple, cut: Triple }}
 */
function evaluate(body, tau) {
  /** @type {Triple} */
  const full = [0, 0, 0];
  /** @type {Triple} */
  const cut = [0, 0, 0];
  for (const block of body.blocks) {
    const scale = tau ** block.power;
    for (const term of block.terms) {
      const value = term.amplitude * Math.cos(term.phase + term.frequency * tau) * scale;
      full[block.component] += value;
      if (term.kept) cut[block.component] += value;
    }
  }
  return { full, cut };
}

/** Rectangular coordinates from longitude, latitude and radius. @param {Triple} lbr @returns {Triple} */
function rectangular([lon, lat, radius]) {
  return [radius * Math.cos(lat) * Math.cos(lon), radius * Math.cos(lat) * Math.sin(lon), radius * Math.sin(lat)];
}

/** @param {Triple} u @param {Triple} v @returns {Triple} */
function subtract([ux, uy, uz], [vx, vy, vz]) {
  return [ux - vx, uy - vy, uz - vz];
}

/** @param {Triple} v @returns {number} */
function norm(v) {
  return Math.hypot(...v);
}

/** Angle between two vectors, radians. @param {Triple} u @param {Triple} v @returns {number} */
function angle([ux, uy, uz], [vx, vy, vz]) {
  const cross = norm([uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]);
  return Math.atan2(cross, ux * vx + uy * vy + uz * vz);
}

/**
 * The worst deviation of the truncated from the untruncated series over the test epochs, in arcseconds:
 * for the Earth its heliocentric direction and relative distance, for a planet its geocentric direction
 * (truncated planet seen from the truncated Earth against the full planet seen from the full Earth).
 * @param {Body[]} bodies @returns {Map<string, number>}
 */
function measureDeviations(bodies) {
  const earth = bodies.find((body) => body.name === EARTH);
  if (earth === undefined) throw new Error('the Earth is missing');
  const worst = new Map(bodies.map((body) => [body.name, 0]));
  for (let index = 0; index < EPOCH_COUNT; index += 1) {
    const jd = SPAN_START_JD + ((index + 0.5) * (SPAN_END_JD - SPAN_START_JD)) / EPOCH_COUNT;
    const tau = (jd - J2000) / DAYS_PER_MILLENNIUM;
    const earthAt = evaluate(earth, tau);
    const earthFull = rectangular(earthAt.full);
    const earthCut = rectangular(earthAt.cut);
    for (const body of bodies) {
      let deviation;
      if (body === earth) {
        deviation = Math.max(angle(earthFull, earthCut), Math.abs(norm(earthFull) - norm(earthCut)) / norm(earthFull));
      } else {
        const at = evaluate(body, tau);
        deviation = angle(subtract(rectangular(at.full), earthFull), subtract(rectangular(at.cut), earthCut));
      }
      worst.set(body.name, Math.max(worst.get(body.name) ?? 0, deviation * ARCSEC_PER_RADIAN));
    }
  }
  return worst;
}

/**
 * Compare the untruncated series with the VSOP87D entries of the official check file.
 * @param {string} text @param {Body[]} bodies @returns {{ count: number, worst: number }}
 */
function verifyAgainstCheckFile(text, bodies) {
  const lines = text.split(/\r?\n/);
  let count = 0;
  let worst = 0;
  for (const [index, line] of lines.entries()) {
    const [version, name, epoch] = line.trim().split(/\s+/);
    if (version !== 'VSOP87D') continue;
    const where = `${CHECK_FILE}:${index + 1}`;
    const body = bodies.find((candidate) => candidate.name === name);
    if (body === undefined) throw new Error(`${where}: no series for the body of "${line}"`);
    // The epoch reads "JD<Julian date>".
    const jd = epoch?.startsWith('JD') === true ? Number(epoch.slice(2)) : Number.NaN;
    ensure(Number.isFinite(jd), `${where}: cannot read the epoch of "${line}"`);
    // The next line reads "l <value> rad b <value> rad r <value> au".
    const valuesLine = lines[index + 1] ?? '';
    const values = valuesLine.trim().split(/\s+/);
    /** @type {Triple} */
    const expected = [Number(values[1]), Number(values[4]), Number(values[7])];
    ensure(
      values[0] === 'l' && values[3] === 'b' && values[6] === 'r' && expected.every(Number.isFinite),
      `${CHECK_FILE}:${index + 2}: cannot read the values "${valuesLine}"`,
    );
    const [lon, lat, radius] = evaluate(body, (jd - J2000) / DAYS_PER_MILLENNIUM).full;
    const turn = 2 * Math.PI;
    const [expectedLon, expectedLat, expectedRadius] = expected;
    worst = Math.max(
      worst,
      Math.abs((((lon % turn) + turn) % turn) - expectedLon),
      Math.abs(lat - expectedLat),
      Math.abs(radius - expectedRadius),
    );
    count += 1;
  }
  ensure(count === CHECK_ENTRY_COUNT, `${CHECK_FILE}: ${count} VSOP87D entries, expected ${CHECK_ENTRY_COUNT}`);
  ensure(worst < CHECK_TOLERANCE, `${CHECK_FILE}: the untruncated series are off by ${worst}`);
  return { count, worst };
}

/** The shortest literal that reads back as exactly `value`. @param {number} value */
function literal(value) {
  const text = String(value);
  ensure(Number.isFinite(value) && Number(text) === value, `cannot write ${value} as a literal`);
  return text;
}

/** @param {Term} term */
function emitTerm(term) {
  const phase = term.phaseText === PI_AS_PRINTED ? 'Math.PI' : literal(term.phase);
  return `      [${literal(term.amplitude)}, ${phase}, ${literal(term.frequency)}],`;
}

/** `MERCURY` → `Mercury`. @param {string} name */
function capitalised(name) {
  return name.charAt(0) + name.slice(1).toLowerCase();
}

/**
 * The kept terms of one variable, one list per power of τ; trailing powers without terms are dropped.
 * @param {Body} body @param {number} variable @returns {Term[][]}
 */
function keptPowers(body, variable) {
  const powers = body.blocks
    .filter((block) => block.variable === variable)
    .sort((a, b) => a.power - b.power)
    .map((block, index) => {
      ensure(block.power === index, `${body.name} variable ${variable}: the powers of T are not consecutive`);
      return block.terms.filter((term) => term.kept);
    });
  while (powers.at(-1)?.length === 0) powers.pop();
  return powers;
}

/**
 * The worst of the measured deviations of the planets, with the body it belongs to.
 * @param {{ body: Body, worstArcsec: number, kept: number }[]} summary
 * @returns {{ body: Body, worstArcsec: number }}
 */
function worstPlanet(summary) {
  const [first, ...rest] = summary.filter(({ body }) => body.name !== EARTH);
  if (first === undefined) throw new Error('no planet to measure');
  return rest.reduce((worst, entry) => (entry.worstArcsec > worst.worstArcsec ? entry : worst), first);
}

/**
 * @param {{ body: Body, worstArcsec: number, kept: number }[]} summary
 * @param {{ count: number, worst: number } | undefined} check
 * @returns {string[]}
 */
function emitHeader(summary, check) {
  const checked =
    check === undefined
      ? `// The official check file \`${CHECK_FILE}\` was not in the input directory, so the untruncated series were\n// not compared with it.`
      : `// The untruncated series reproduce the ${check.count} VSOP87D entries of the official \`${CHECK_FILE}\` to\n// ${check.worst.toExponential(1)} rad or au.`;
  const worst = worstPlanet(summary);
  return [
    '// Truncated VSOP87D series (Bretagnon & Francou 1988, Astron. Astrophys. 202, 309):',
    '// heliocentric longitude L, latitude B (radians) and radius vector R (au), dynamical',
    '// ecliptic and equinox of the date.',
    '//',
    '// GENERATED FILE, do not edit by hand. Produced by `scripts/generate-vsop87.mjs` from the files',
    '// `VSOP87D.mer`, `.ven`, `.ear`, `.mar`, `.jup`, `.sat`, `.ura` and `.nep` of',
    `// <${SOURCE_URL}> (IMCCE, Observatoire de Paris). To regenerate, put those`,
    `// files (and, to have the full series verified, \`${CHECK_FILE}\`) in a directory and run, in \`frontend/\`:`,
    '//',
    '//     node scripts/generate-vsop87.mjs <directory>',
    '//',
    '// The declared term count of every series was checked while parsing.',
    checked,
    '//',
    '// Cut rule: a term `A·cos(B + C·τ)` of the series multiplied by `τ^α` is kept when',
    `// \`A·${TAU_MAX}^α ≥ ε\` (L and B) or \`A·${TAU_MAX}^α ≥ ε·R₀\` (R, with R₀ the constant term of the radius`,
    `// vector); ${TAU_MAX} millennia is |τ| in 1800, the far end of the supported range. The ε of each body is a`,
    '// fixed constant of the generator.',
    '//',
    `// Accuracy of the truncation, measured by the generator at ${EPOCH_COUNT} epochs spread evenly over`,
    "// 1800–2050 (last column below): the Earth's heliocentric direction and relative distance stay",
    `// within ${EARTH_BOUND_ARCSEC}″ of the untruncated series, and a planet's geocentric direction (truncated planet`,
    `// seen from the truncated Earth) within ${PLANET_BOUND_ARCSEC}″ (worst measured ${worst.worstArcsec.toFixed(2)}″, ${capitalised(worst.body.name)}) of the full`,
    '// theory. The generator refuses to write a table that exceeds these bounds. Outside 1800–2050 the',
    '// truncation error is not controlled.',
    '//',
    `// A phase printed as ${PI_AS_PRINTED} in the files is π itself (the term is a constant −A): it`,
    '// is written as `Math.PI` here.',
    '//',
    '// | body | ε (rad) | terms in the files | terms kept | worst deviation |',
    '// |---|---|---|---|---|',
    ...summary.map(
      ({ body, worstArcsec, kept }) =>
        `// | ${capitalised(body.name)} | ${body.epsilon.toExponential(0)} | ${body.termCount} | ${kept} | ${worstArcsec.toFixed(3)}″ |`,
    ),
    '',
    "import type { Series } from './vsop87';",
    '',
  ];
}

/** @param {string} inputDirectory @param {string} outputFile */
function generate(inputDirectory, outputFile) {
  const bodies = BODIES.map(({ extension, name, epsilon }) =>
    parseBody(
      readFileSync(join(inputDirectory, `VSOP87D.${extension}`), 'ascii'),
      `VSOP87D.${extension}`,
      name,
      epsilon,
    ),
  );
  bodies.forEach(applyCut);
  const checkPath = join(inputDirectory, CHECK_FILE);
  const check = existsSync(checkPath) ? verifyAgainstCheckFile(readFileSync(checkPath, 'ascii'), bodies) : undefined;
  const deviations = measureDeviations(bodies);

  /** @type {{ body: Body, worstArcsec: number, kept: number }[]} */
  const summary = [];
  /** @type {string[]} */
  const sections = [];
  for (const body of bodies) {
    const worstArcsec = deviations.get(body.name);
    if (worstArcsec === undefined) throw new Error(`${body.name}: no deviation measured`);
    const bound = body.name === EARTH ? EARTH_BOUND_ARCSEC : PLANET_BOUND_ARCSEC;
    ensure(
      worstArcsec <= bound,
      `${body.name}: the truncated series deviate by ${worstArcsec.toFixed(3)}″, more than the ${bound}″ stated in the header`,
    );
    const variables = VARIABLES.map(({ number, field }) => ({ field, powers: keptPowers(body, number) }));
    const kept = variables.reduce(
      (sum, { powers }) => sum + powers.reduce((count, terms) => count + terms.length, 0),
      0,
    );
    summary.push({ body, worstArcsec, kept });
    sections.push(
      `/** ${capitalised(body.name)}: ${kept} of ${body.termCount} terms. */`,
      `export const ${body.name}: Series = {`,
      ...variables.flatMap(({ field, powers }) => [
        `  ${field}: [`,
        ...powers.flatMap((terms) => ['    [', ...terms.map(emitTerm), '    ],']),
        '  ],',
      ]),
      '};',
      '',
    );
  }
  const lines = [...emitHeader(summary, check), ...sections];
  writeFileSync(outputFile, `${lines.join('\n').trimEnd()}\n`, 'utf8');

  for (const { body, worstArcsec, kept } of summary) {
    stdout.write(
      `${body.name.padEnd(8)} eps ${body.epsilon.toExponential(0)}  terms ${String(body.termCount).padStart(5)}  kept ${String(kept).padStart(4)}  worst ${worstArcsec.toFixed(3)}"\n`,
    );
  }
  stdout.write(
    check === undefined
      ? `${CHECK_FILE} not found: untruncated series not verified\n`
      : `${CHECK_FILE}: ${check.count} VSOP87D entries, worst difference ${check.worst.toExponential(1)}\n`,
  );
  stdout.write(`wrote ${outputFile}\n`);
}

const [inputDirectory, outputFile = DEFAULT_OUTPUT] = argv.slice(2);
if (inputDirectory === undefined) {
  stderr.write('usage: node scripts/generate-vsop87.mjs <directory with the VSOP87D files> [output file]\n');
  exit(1);
}
generate(resolve(inputDirectory), resolve(outputFile));
