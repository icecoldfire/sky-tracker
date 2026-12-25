/**
 * Turns a name into a lowercase ASCII slug: letters a-z and digits are kept, every run of other
 * characters becomes one hyphen, and there is no hyphen at either end. Object ids are slugs.
 */
export function slug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}
