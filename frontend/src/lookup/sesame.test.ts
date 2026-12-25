import { afterEach, describe, expect, it, vi } from 'vitest';
import { LookupError, parseSesame, percentEncode, resolveName, sesameUrl, tidyName } from './sesame';

/** Verbatim response for "Cas A", captured 2026-12-24. */
const CAS_A = `<?xml version="1.0" encoding="UTF-8"?>
<Sesame xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
 xsi:noNamespaceSchemaLocation="https://vizier.cds.unistra.fr/xml/sesame_4x.xsd">
<Target option="SNV">
  <name>Cas A</name>
  <!-- Q131075 #1 -->
  <Resolver name="Sca=Simbad (CfA, via client/server)"><!--delay: 0ms [0] -->
    <INFO>from cache</INFO>
    <oid>127807</oid>
    <otype>SNR</otype>
    <jpos>23:23:26.01 +58:48:40.6</jpos>
    <jradeg>350.8584</jradeg>
    <jdedeg>58.8113</jdedeg>
    <refPos>2022A&amp;A...661A..38P</refPos>
    <errRAmas>5000</errRAmas><errDEmas>5000</errDEmas>
    <oname>NAME Cas A</oname>
    <nrefs>3097</nrefs>
  </Resolver>
</Target>
</Sesame>
<!--- ====Done (2026-Dec-24,07:30:35z)==== -->
`;

/** Verbatim response for "M87" (abridged after <jdedeg>), captured 2026-12-24. */
const M87 = `<?xml version="1.0" encoding="UTF-8"?>
<Sesame xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">
<Target option="SNV">
  <name>M87</name>
  <Resolver name="Sca=Simbad (CfA, via client/server)"><!--delay: 0ms [0] -->
    <oid>1937204</oid>
    <otype>AGN</otype>
    <jpos>12:30:49.42 +12:23:28.0</jpos>
    <jradeg>187.70593077</jradeg>
    <jdedeg>12.39112325</jdedeg>
    <z><v>0.00420</v><e>0.00012</e><q>E</q><r>2009ApJS..182..543A</r></z>
    <MType>E-E/S0</MType>
    <oname>M  87</oname>
    <nrefs>8002</nrefs>
  </Resolver>
</Target>
</Sesame>
`;

/** Verbatim response for an unknown name, captured 2026-12-24. */
const NOTHING = `<?xml version="1.0" encoding="UTF-8"?>
<Sesame xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
 xsi:noNamespaceSchemaLocation="https://vizier.cds.unistra.fr/xml/sesame_4x.xsd">
<Target option="SNV">
  <name>zzzznotanobject</name>
  <!-- Q131078 #1 -->
  <INFO> *** NNNothing found *** </INFO>
</Target>
</Sesame>
`;

async function lookupErrorOf(run: () => unknown): Promise<LookupError> {
  try {
    await run();
  } catch (e) {
    if (e instanceof LookupError) return e;
    throw e;
  }
  throw new Error('expected a LookupError');
}

const parseErrorOf = (xml: string) => lookupErrorOf(() => parseSesame(xml));

describe('parseSesame', () => {
  it('parses matches', () => {
    expect(parseSesame(CAS_A)).toEqual({
      resolved_name: 'Cas A',
      ra_deg: 350.8584,
      dec_deg: 58.8113,
      object_type: 'SNR',
    });
    const m87 = parseSesame(M87);
    expect(m87.resolved_name).toBe('M 87');
    expect(m87.object_type).toBe('AGN');
    expect(m87.ra_deg).toBeCloseTo(187.70593077, 9);
    expect(m87.dec_deg).toBeCloseTo(12.39112325, 9);
  });

  it('reports a missing type as null', () => {
    expect(parseSesame(CAS_A.replace('<otype>SNR</otype>', '')).object_type).toBeNull();
    expect(parseSesame(CAS_A.replace('<otype>SNR</otype>', '<otype> </otype>')).object_type).toBeNull();
  });

  it('takes the first resolver that answered', () => {
    const second = '<Resolver name="N=NED"><jradeg>1</jradeg><jdedeg>2</jdedeg><oname>Other</oname></Resolver>';
    expect(parseSesame(CAS_A.replace('</Target>', `${second}</Target>`)).resolved_name).toBe('Cas A');
  });

  it('decodes XML entities in names', () => {
    const named = (oname: string) => parseSesame(CAS_A.replace('NAME Cas A', oname)).resolved_name;
    expect(named('NAME Kepler&apos;s SN')).toBe("Kepler's SN");
    expect(named('A&amp;A')).toBe('A&A');
    expect(named('&amp;lt;')).toBe('&lt;');
    expect(named('a &lt; b &gt; &quot;c&quot;')).toBe('a < b > "c"');
  });

  it('tells "not found" from an unusable answer', async () => {
    expect((await parseErrorOf(NOTHING)).kind).toBe('not_found');
    expect((await parseErrorOf(NOTHING)).problem).toEqual({ code: 'lookup_not_found' });

    const garbage = await parseErrorOf('<html><body>502 Bad Gateway</body></html>');
    expect(garbage.kind).toBe('failed');
    expect(garbage.problem).toEqual({ code: 'lookup_failed', failure: { code: 'format' } });
    expect((await parseErrorOf('')).kind).toBe('failed');
    expect((await parseErrorOf('Service temporarily unavailable')).kind).toBe('failed');
  });

  it('treats a match without usable coordinates as not found', async () => {
    expect((await parseErrorOf(CAS_A.replace('<jdedeg>58.8113</jdedeg>', ''))).kind).toBe('not_found');
    expect((await parseErrorOf(CAS_A.replace('<jradeg>350.8584</jradeg>', '<jradeg>n/a</jradeg>'))).kind).toBe(
      'not_found',
    );
    expect((await parseErrorOf(CAS_A.replace('<jradeg>350.8584</jradeg>', '<jradeg></jradeg>'))).kind).toBe(
      'not_found',
    );
  });

  it('refuses coordinates out of range and a match without a name', async () => {
    const outOfRange = await parseErrorOf(CAS_A.replace('58.8113', '158.8113'));
    expect(outOfRange.problem).toEqual({ code: 'lookup_failed', failure: { code: 'coordinates' } });
    expect((await parseErrorOf(CAS_A.replace('350.8584', '360.5'))).kind).toBe('failed');
    // The range is 0 ≤ ra < 360: a full turn is not a right ascension.
    expect((await parseErrorOf(CAS_A.replace('350.8584', '360'))).problem).toEqual({
      code: 'lookup_failed',
      failure: { code: 'coordinates' },
    });
    expect(parseSesame(CAS_A.replace('350.8584', '359.9999')).ra_deg).toBe(359.9999);
    expect(parseSesame(CAS_A.replace('350.8584', '0')).ra_deg).toBe(0);
    expect((await parseErrorOf(CAS_A.replace('350.8584', '-1'))).kind).toBe('failed');

    const nameless = await parseErrorOf(CAS_A.replace('<oname>NAME Cas A</oname>', ''));
    expect(nameless.problem).toEqual({ code: 'lookup_failed', failure: { code: 'no_name' } });
    expect((await parseErrorOf(CAS_A.replace('NAME Cas A', '  '))).kind).toBe('failed');
  });

  it('treats an answer that was cut off as unusable', async () => {
    const truncated = CAS_A.slice(0, CAS_A.indexOf('<jdedeg>'));
    expect((await parseErrorOf(truncated)).problem).toEqual({ code: 'lookup_failed', failure: { code: 'format' } });
  });

  it('does not mistake <oname> for a shorter tag', () => {
    const answer =
      '<Sesame><Resolver><o>wrong</o><jradeg>1</jradeg><jdedeg>2</jdedeg><oname> right </oname></Resolver></Sesame>';
    expect(parseSesame(answer)).toEqual({ resolved_name: 'right', ra_deg: 1, dec_deg: 2, object_type: null });
  });
});

describe('tidyName', () => {
  it("drops SIMBAD's NAME prefix and collapses its padding", () => {
    expect(tidyName('NAME Cas A')).toBe('Cas A');
    expect(tidyName('M   1')).toBe('M 1');
    expect(tidyName('  NAME   Crab  Nebula ')).toBe('Crab Nebula');
    expect(tidyName('NAMELESS 1')).toBe('NAMELESS 1');
  });
});

describe('percentEncode', () => {
  it('encodes everything except unreserved characters', () => {
    expect(percentEncode('Cas A')).toBe('Cas%20A');
    expect(percentEncode('PSR B0329+54')).toBe('PSR%20B0329%2B54');
    expect(percentEncode('a&b=c?d#e')).toBe('a%26b%3Dc%3Fd%23e');
    expect(percentEncode('é')).toBe('%C3%A9');
    expect(percentEncode('NGC_7027-x.y~')).toBe('NGC_7027-x.y~');
    expect(percentEncode("!'()*")).toBe('%21%27%28%29%2A');
  });

  it('builds the lookup address', () => {
    expect(sesameUrl('Cas A')).toBe('https://cds.unistra.fr/cgi-bin/nph-sesame/-oxp/SNV?Cas%20A');
  });
});

describe('resolveName', () => {
  const live = () => new AbortController().signal;
  const xml = (body: string, status = 200): Response =>
    new Response(body, { status, headers: { 'Content-Type': 'text/xml' } });

  function stubFetch(implementation: typeof fetch) {
    const fetchMock = vi.fn<typeof fetch>(implementation);
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  }

  /** A request that only ends when it is aborted, like one to a server that never answers. */
  const hangingFetch: typeof fetch = (_input, init) =>
    new Promise((_resolve, reject) => {
      init?.signal?.addEventListener('abort', () => {
        reject(new DOMException('The operation was aborted.', 'AbortError'));
      });
    });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('asks CDS for the trimmed name and returns the match', async () => {
    const fetchMock = stubFetch(() => Promise.resolve(xml(CAS_A)));
    await expect(resolveName('  Cas A ', live())).resolves.toEqual({
      name: 'Cas A',
      resolved_name: 'Cas A',
      ra_deg: 350.8584,
      dec_deg: 58.8113,
      object_type: 'SNR',
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(url).toBe('https://cds.unistra.fr/cgi-bin/nph-sesame/-oxp/SNV?Cas%20A');
    expect(init?.credentials).toBe('omit');
    expect(init?.referrerPolicy).toBe('no-referrer');
    expect(init?.method).toBeUndefined();
    expect(init?.headers).toBeUndefined();
  });

  it('sends nothing for a name that is empty or too long', async () => {
    const fetchMock = stubFetch(() => Promise.resolve(xml(CAS_A)));
    const empty = await lookupErrorOf(() => resolveName('   ', live()));
    expect([empty.kind, empty.problem]).toEqual(['invalid_name', { code: 'lookup_name_required' }]);
    const long = await lookupErrorOf(() => resolveName('x'.repeat(101), live()));
    expect([long.kind, long.problem]).toEqual(['invalid_name', { code: 'lookup_name_length', max: 100 }]);
    await expect(resolveName('x'.repeat(100), live())).resolves.toBeDefined();
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('reports an unknown name', async () => {
    stubFetch(() => Promise.resolve(xml(NOTHING)));
    expect((await lookupErrorOf(() => resolveName('zzzznotanobject', live()))).kind).toBe('not_found');
  });

  it('reports an error status, without reading the body as an answer', async () => {
    stubFetch(() => Promise.resolve(xml(CAS_A, 503)));
    const error = await lookupErrorOf(() => resolveName('Cas A', live()));
    expect([error.kind, error.problem]).toEqual([
      'failed',
      { code: 'lookup_failed', failure: { code: 'http', status: 503 } },
    ]);
  });

  it('reports a network failure', async () => {
    stubFetch(() => Promise.reject(new TypeError('Failed to fetch')));
    const error = await lookupErrorOf(() => resolveName('Cas A', live()));
    expect([error.kind, error.problem]).toEqual(['failed', { code: 'lookup_failed', failure: { code: 'request' } }]);
  });

  it('reports a body that cannot be read', async () => {
    stubFetch(() => {
      const response = xml(CAS_A);
      vi.spyOn(response, 'text').mockRejectedValue(new TypeError('network error'));
      return Promise.resolve(response);
    });
    expect((await lookupErrorOf(() => resolveName('Cas A', live()))).problem).toEqual({
      code: 'lookup_failed',
      failure: { code: 'request' },
    });
  });

  it('gives up after the timeout', async () => {
    vi.useFakeTimers();
    const fetchMock = stubFetch(hangingFetch);
    const pending = lookupErrorOf(() => resolveName('Cas A', live(), 10_000));
    await vi.advanceTimersByTimeAsync(9_999);
    expect(fetchMock.mock.calls[0]?.[1]?.signal?.aborted).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const error = await pending;
    expect([error.kind, error.problem]).toEqual(['failed', { code: 'lookup_failed', failure: { code: 'timeout' } }]);
    expect(fetchMock.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
  });

  it('stops the timer once the answer is in', async () => {
    vi.useFakeTimers();
    stubFetch(() => Promise.resolve(xml(CAS_A)));
    await resolveName('Cas A', live());
    expect(vi.getTimerCount()).toBe(0);
  });

  it('passes an abort by the caller through as an abort, not as a failed lookup', async () => {
    stubFetch(hangingFetch);
    const controller = new AbortController();
    const pending = resolveName('Cas A', controller.signal);
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });

    const aborted = new AbortController();
    aborted.abort();
    stubFetch((_input, init) =>
      init?.signal?.aborted === true
        ? Promise.reject(new DOMException('The operation was aborted.', 'AbortError'))
        : Promise.resolve(xml(CAS_A)),
    );
    await expect(resolveName('Cas A', aborted.signal)).rejects.toMatchObject({ name: 'AbortError' });
  });
});
