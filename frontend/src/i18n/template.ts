// The notation of the messages: `{name}` stands for a value, `<name>text</name>` marks a fragment
// that is shown in its own way (as a link, say).

const PLACEHOLDER = /\{(\w+)\}/g;
const MARKED = /<(\w+)>(.*?)<\/\1>/g;

/** A stretch of a message; `mark` is the name of the tag around it, null outside any. */
export interface Fragment {
  readonly mark: string | null;
  readonly text: string;
}

function namesIn(text: string, pattern: RegExp): string[] {
  return [...new Set([...text.matchAll(pattern)].flatMap(([, name]) => (name === undefined ? [] : [name])))].sort();
}

/** The names of the placeholders in `text`, sorted. */
export const placeholdersIn = (text: string): string[] => namesIn(text, PLACEHOLDER);

/** The names of the marks in `text`, sorted. */
export const marksIn = (text: string): string[] => namesIn(text, MARKED);

/** `text` with every placeholder replaced by what `valueOf` gives for its name. */
export function fill(text: string, valueOf: (name: string) => string): string {
  return text.replace(PLACEHOLDER, (_, name: string) => valueOf(name));
}

/** `text` cut up at its marks, in order; empty stretches are left out. */
export function fragmentsOf(text: string): Fragment[] {
  const fragments: Fragment[] = [];
  let end = 0;
  for (const match of text.matchAll(MARKED)) {
    const [whole, mark = null, inner = ''] = match;
    fragments.push({ mark: null, text: text.slice(end, match.index) }, { mark, text: inner });
    end = match.index + whole.length;
  }
  fragments.push({ mark: null, text: text.slice(end) });
  return fragments.filter((fragment) => fragment.text !== '');
}
