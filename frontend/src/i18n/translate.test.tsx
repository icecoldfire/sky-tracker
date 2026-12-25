import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, expectTypeOf, it } from 'vitest';
import type { ArgumentsOf, MarkedKey, MessageKey, ParametersOf, ParameterValue, PlainKey } from './messageKeys';
import { createTranslator } from './translate';

const en = createTranslator('en');
const nl = createTranslator('nl');

describe('t', () => {
  it('gives the message of the language', () => {
    expect(en.t('common.close')).toBe('Close');
    expect(nl.t('common.close')).toBe('Sluiten');
    expect([en.locale, nl.locale]).toEqual(['en-GB', 'nl-BE']);
  });

  it('fills in texts as they are and numbers the way the language writes them', () => {
    expect(en.t('plan.dateTime', { zone: 'CET' })).toBe('Date and time (CET)');
    expect(en.t('objects.descriptionHelp', { max: 1500.5 })).toBe('At most 1,500.5 characters.');
    expect(nl.t('objects.descriptionHelp', { max: 1500.5 })).toBe('Hoogstens 1.500,5 tekens.');
    expect(nl.t('objects.descriptionHelp', { max: '1500.5' })).toBe('Hoogstens 1500.5 tekens.');
    expect(en.t('objects.descriptionHelp', { max: -5 })).toBe('At most \u22125 characters.');
  });

  it.each([
    [0, 'There are 0 custom objects.', 'Er zijn 0 eigen objecten.'],
    [1, 'There is 1 custom object.', 'Er is 1 eigen object.'],
    [2, 'There are 2 custom objects.', 'Er zijn 2 eigen objecten.'],
  ])('chooses the plural form for %i', (count, english, dutch) => {
    expect(en.t('objects.count', { count })).toBe(english);
    expect(nl.t('objects.count', { count })).toBe(dutch);
  });

  it('has keys and parameters the compiler checks', () => {
    expectTypeOf<'common.close'>().toExtend<MessageKey>();
    expectTypeOf<'common.clsoe'>().not.toExtend<MessageKey>();
    expectTypeOf<'common'>().not.toExtend<MessageKey>();
    expectTypeOf<'objects.count.one'>().not.toExtend<MessageKey>();
    expectTypeOf<ArgumentsOf<'common.close'>>().toEqualTypeOf<[]>();
    expectTypeOf<ParametersOf<'plan.dateTime'>>().toEqualTypeOf<{ readonly zone: ParameterValue }>();
    expectTypeOf<ParametersOf<'objects.count'>>().toEqualTypeOf<{ readonly count: number }>();
    // A message with marks is for `rich` only: `t` would show the tags.
    expectTypeOf<'pointing.declination'>().toExtend<MarkedKey>();
    expectTypeOf<'pointing.declination'>().not.toExtend<PlainKey>();
  });
});

describe('rich', () => {
  const shown = (node: ReactNode) => render(<p>{node}</p>).container.innerHTML;

  it('hands each marked fragment to its own renderer in the words of the language', () => {
    const values = { declination: '+21.2°' };
    const marks = { value: (text: string) => <i>{text}</i> };
    expect(shown(en.rich('pointing.declination', values, marks))).toBe('<p>Pointing at declination <i>+21.2°</i></p>');
    expect(shown(nl.rich('pointing.declination', values, marks))).toBe('<p>Gericht op declinatie <i>+21.2°</i></p>');
  });

  it('chooses plural forms too', () => {
    const marks = { beam: (text: string) => <b>{text}</b> };
    expect(shown(en.rich('sky.crossBeam', { count: 1, window: '24 h' }, marks))).toBe(
      '<p><b>1</b> object in the beam in the 24 h window</p>',
    );
    expect(shown(nl.rich('sky.crossBeam', { count: 3, window: '24 u' }, marks))).toBe(
      '<p><b>3</b> objecten in de bundel in het tijdvenster van 24 u</p>',
    );
  });

  it('keeps a value that looks like a mark or a tag as text', () => {
    const marks = { name: (text: string) => <b>{text}</b> };
    expect(shown(en.rich('lookup.foundNoType', { name: '<name>x</name>' }, marks))).toContain(
      '<b>&lt;name&gt;x&lt;/name&gt;</b>',
    );
  });
});
