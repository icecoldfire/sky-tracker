// Name lookup through the CDS Sesame service in Strasbourg (SIMBAD, NED, VizieR), straight from
// the browser. It is the only request this app ever sends to another party, and it is sent only
// when the user asks for a lookup; it carries the name typed and nothing else. The CDS host may
// redirect the request to one of its mirror sites (at the time of writing: CfA Harvard), which
// the browser follows.
//
// Sesame answers `GET <endpoint>?<url-encoded name>` with a small XML document. A match looks like
//
//   <Sesame><Target option="SNV"><name>M87</name>
//     <Resolver name="Sc=Simbad (CDS, via client/server)">
//       <otype>AGN</otype><jpos>12:30:49.42 +12:23:28.0</jpos>
//       <jradeg>187.70593077</jradeg><jdedeg>12.39112325</jdedeg>
//       <oname>M  87</oname>
//     </Resolver></Target></Sesame>
//
// and a miss has no <Resolver> element, only <INFO> *** Nothing found *** </INFO>.

import { FULL_TURN_DEG, MAX_DEC_DEG } from '../astro/angles';
import type { LookupFailure, Problem } from '../model/problem';
import type { LookupResult } from '../model/types';

/** XML output (`-oxp`), resolvers SIMBAD, NED, VizieR in that order (`SNV`). */
export const SESAME_ENDPOINT = 'https://cds.unistra.fr/cgi-bin/nph-sesame/-oxp/SNV';
const LOOKUP_TIMEOUT_MS = 10_000;
const LOOKUP_NAME_MAX_CHARS = 100;
/** SIMBAD marks proper names with this prefix ("NAME Cas A"). */
const SIMBAD_NAME_PREFIX = 'NAME ';
const HEX_RADIX = 16;
const DECIMAL_NUMBER = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
/** Characters `encodeURIComponent` leaves alone although RFC 3986 does not call them unreserved. */
const SUB_DELIMITERS = /[!'()*]/g;

type LookupErrorKind =
  /** The name cannot be looked up as it is (empty or too long); nothing was sent. */
  | 'invalid_name'
  /** The service answered, but knows no object of that name. */
  | 'not_found'
  /** The service could not be reached, timed out or answered something unusable. */
  | 'failed';

export class LookupError extends Error {
  readonly kind: LookupErrorKind;
  readonly problem: Problem;

  constructor(kind: LookupErrorKind, problem: Problem) {
    super(problem.code);
    this.name = 'LookupError';
    this.kind = kind;
    this.problem = problem;
  }
}

const notFound = (): LookupError => new LookupError('not_found', { code: 'lookup_not_found' });
const failed = (failure: LookupFailure): LookupError => new LookupError('failed', { code: 'lookup_failed', failure });

/** What Sesame knows about a name. */
export type Resolved = Omit<LookupResult, 'name'>;

/** Percent-encodes everything except the RFC 3986 unreserved characters. */
export function percentEncode(text: string): string {
  return encodeURIComponent(text).replace(
    SUB_DELIMITERS,
    (character) => `%${character.charCodeAt(0).toString(HEX_RADIX).toUpperCase()}`,
  );
}

export function sesameUrl(name: string): string {
  return `${SESAME_ENDPOINT}?${percentEncode(name)}`;
}

/** Collapses the padding SIMBAD puts inside identifiers ("M  87" → "M 87") and drops its "NAME " prefix. */
export function tidyName(raw: string): string {
  const collapsed = raw.trim().split(/\s+/).join(' ');
  return collapsed.startsWith(SIMBAD_NAME_PREFIX) ? collapsed.slice(SIMBAD_NAME_PREFIX.length) : collapsed;
}

/** Trimmed text of the first `tag` element inside `parent`, or null when there is none. */
function textOf(parent: Element, tag: string): string | null {
  return parent.getElementsByTagName(tag).item(0)?.textContent.trim() ?? null;
}

function numberOf(parent: Element, tag: string): number | null {
  const text = textOf(parent, tag);
  return text !== null && DECIMAL_NUMBER.test(text) ? Number(text) : null;
}

/**
 * Extracts the first match from a Sesame XML document.
 *
 * @throws LookupError `not_found` when the document holds no match with coordinates, `failed`
 * when it is not a usable Sesame answer.
 */
export function parseSesame(xml: string): Resolved {
  const document = new DOMParser().parseFromString(xml, 'application/xml');
  const root = document.documentElement;
  if (root.localName !== 'Sesame' || document.getElementsByTagName('parsererror').length > 0) {
    throw failed({ code: 'format' });
  }
  // Each <Resolver> element is one service's answer; the first one wins.
  const resolver = root.getElementsByTagName('Resolver').item(0);
  if (resolver === null) throw notFound();
  const raDeg = numberOf(resolver, 'jradeg');
  const decDeg = numberOf(resolver, 'jdedeg');
  if (raDeg === null || decDeg === null) throw notFound();
  if (raDeg < 0 || raDeg >= FULL_TURN_DEG || Math.abs(decDeg) > MAX_DEC_DEG) throw failed({ code: 'coordinates' });
  const resolvedName = tidyName(textOf(resolver, 'oname') ?? '');
  if (resolvedName === '') throw failed({ code: 'no_name' });
  const objectType = tidyName(textOf(resolver, 'otype') ?? '');
  return {
    resolved_name: resolvedName,
    ra_deg: raDeg,
    dec_deg: decDeg,
    object_type: objectType === '' ? null : objectType,
  };
}

/**
 * Looks `name` up at CDS.
 *
 * The request is given up after `timeoutMs`. When `signal` aborts, the promise rejects with the
 * abort error of the request, like `fetch` does.
 *
 * @throws LookupError `invalid_name`, `not_found` or `failed`.
 */
export async function resolveName(
  name: string,
  signal: AbortSignal,
  timeoutMs: number = LOOKUP_TIMEOUT_MS,
): Promise<LookupResult> {
  const query = name.trim();
  if (query === '') throw new LookupError('invalid_name', { code: 'lookup_name_required' });
  if (Array.from(query).length > LOOKUP_NAME_MAX_CHARS) {
    throw new LookupError('invalid_name', { code: 'lookup_name_length', max: LOOKUP_NAME_MAX_CHARS });
  }

  const request = new AbortController();
  const timeout = new DOMException('The lookup took too long.', 'TimeoutError');
  const timer = setTimeout(() => {
    request.abort(timeout);
  }, timeoutMs);
  const abortRequest = () => {
    request.abort();
  };
  signal.addEventListener('abort', abortRequest, { once: true });
  if (signal.aborted) abortRequest();

  let status: number;
  let body: string;
  try {
    // No cookies and no referrer: the service learns the name asked for, not who asks from where.
    const response = await fetch(sesameUrl(query), {
      signal: request.signal,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
    status = response.status;
    body = response.ok ? await response.text() : '';
  } catch (e) {
    if (signal.aborted) throw e;
    throw failed({ code: request.signal.reason === timeout ? 'timeout' : 'request' });
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', abortRequest);
  }
  if (status < 200 || status >= 300) throw failed({ code: 'http', status });
  return { name: query, ...parseSesame(body) };
}
