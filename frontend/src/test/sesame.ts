// A stand-in for the CDS Sesame service: answers lookups of a few known names with documents of
// the same form as the real ones, and everything else with Sesame's "nothing found".
import { SESAME_ENDPOINT } from '../lookup/sesame';

interface Known {
  oname: string;
  raDeg: number;
  decDeg: number;
  otype: string | null;
}

/** Keyed by the name in lower case with everything but letters and digits removed. */
const KNOWN: Readonly<Record<string, Known>> = {
  m31: { oname: 'M  31', raDeg: 10.684708, decDeg: 41.26875, otype: 'AGN' },
  '3c84': { oname: 'NGC  1275', raDeg: 49.950667, decDeg: 41.511695, otype: 'Sy2' },
  '3c295': { oname: '3C 295', raDeg: 212.835495, decDeg: 52.20277, otype: 'Sy2' },
  '3c48': { oname: '3C  48', raDeg: 24.422081, decDeg: 33.159759, otype: 'QSO' },
  '3c147': { oname: '3C 147', raDeg: 85.650575, decDeg: 49.852009, otype: 'Sy1' },
  '3c345': { oname: '3C 345', raDeg: 250.745042, decDeg: 39.810276, otype: 'QSO' },
  '3c286': { oname: '3C 286', raDeg: 202.784533, decDeg: 30.509155, otype: 'QSO' },
  w3: { oname: 'W   3', raDeg: 36.75, decDeg: 62.066667, otype: null },
  w51: { oname: 'W  51', raDeg: 290.925, decDeg: 14.513333, otype: 'HII' },
  vela: { oname: 'NAME Vela Pulsar', raDeg: 128.835833, decDeg: -45.176389, otype: 'Psr' },
};

/** Names starting with this make the service unreachable, to exercise the failure state. */
const OFFLINE_PREFIX = 'offline';

const escapeXml = (text: string): string =>
  text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');

function answer(name: string, known: Known | undefined): string {
  const match =
    known === undefined
      ? '<INFO> *** Nothing found *** </INFO>'
      : `<Resolver name="Sca=Simbad (CfA, via client/server)">
    ${known.otype === null ? '' : `<otype>${known.otype}</otype>`}
    <jradeg>${known.raDeg}</jradeg>
    <jdedeg>${known.decDeg}</jdedeg>
    <oname>${escapeXml(known.oname)}</oname>
  </Resolver>`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<Sesame xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
<Target option="SNV">
  <name>${escapeXml(name)}</name>
  ${match}
</Target>
</Sesame>
`;
}

export const isSesameUrl = (url: string): boolean => url.startsWith(`${SESAME_ENDPOINT}?`);

/** What `fetch` does for a Sesame lookup address. */
export function fakeSesame(url: string): Promise<Response> {
  const name = decodeURIComponent(url.slice(SESAME_ENDPOINT.length + 1));
  const key = name.toLowerCase().replace(/[^a-z0-9]/g, '');
  if (key.startsWith(OFFLINE_PREFIX)) return Promise.reject(new TypeError('Failed to fetch'));
  return Promise.resolve(new Response(answer(name, KNOWN[key]), { headers: { 'Content-Type': 'text/xml' } }));
}
