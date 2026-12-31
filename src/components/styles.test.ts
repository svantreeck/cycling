/**
 * A page's styles are fetched with it, or ahead of it, and stay from then on: what its style sheet says about a class goes
 * for that class on every page. So a sheet may only be about what no other page has, unless that page loads the sheet too.
 */
const CODE = import.meta.glob<string>(['/src/**/*.{ts,tsx}', '!/src/**/*.test.*'], { query: '?raw', import: 'default', eager: true });
const SHEETS = import.meta.glob<string>('/src/**/*.css', { query: '?raw', import: 'default', eager: true });

const at = (from: string, to: string) => new URL(to, `file://${from}`).pathname;
const file = (path: string) => [path, `${path}.ts`, `${path}.tsx`].find((p) => p in CODE || p in SHEETS);

/** The start of the app, and where it says what the pages and the windows over them are. Home is there at once, the others are fetched later on. */
const START = '/src/main.tsx';
const PAGES = '/src/pages.ts';

const imports = (f: string, how: RegExp) => [...(CODE[f] ?? '').matchAll(how)].flatMap(([, path]) => file(at(f, path)) ?? []);
const atOnce = (f: string) => imports(f, /^(?:import|export)(?! type)[^;'"()=]*'(\.[^']+)'/gm);
const later = (f: string) => imports(f, /\bimport\('(\.[^']+)'\)/g);

/** What a page brings with it: every file that it imports, or that those do. What's on it whichever page is open isn't its own. */
function broughtBy(entry: string): Set<string> {
  const all = new Set([entry]);
  for (const f of all) if (f !== PAGES) for (const more of [...atOnce(f), ...later(f)]) all.add(more);
  return all;
}

/** the strings in some code, also those inside other ones */
function strings(code: string): string[] {
  return [...code.matchAll(/'([^']*)'|"([^"]*)"|`((?:[^`$]|\$(?!\{)|\$\{(?:[^`{}]|`[^`]*`|\{[^}]*\})*\})*)`/g)].flatMap(([, one, two, text]) => {
    if (text === undefined) return [one ?? two];
    const inside: string[] = [];
    const plain = text.replace(/\$\{((?:[^`{}]|`[^`]*`|\{[^}]*\})*)\}/g, (_, code: string) => (inside.push(...strings(code)), ' '));
    return [plain, ...inside];
  });
}

/** The classes that a component gives to what it draws. */
function classesOf(text: string): string[] {
  const all: string[] = [];
  for (const m of text.matchAll(/className=(?:"([^"]*)"|\{)/g)) {
    if (m[1] !== undefined) all.push(m[1]);
    else {
      let end = m.index + m[0].length;
      for (let open = 1; open && end < text.length; end++) open += text[end] === '{' ? 1 : text[end] === '}' ? -1 : 0;
      all.push(...strings(text.slice(m.index + m[0].length, end - 1)));
    }
  }
  return all.flatMap((s) => s.split(/\s+/)).filter(Boolean);
}

function commas(list: string): string[] {
  const parts = [''];
  let open = 0;
  for (const c of list) {
    if (c === ',' && !open) parts.push('');
    else parts[parts.length - 1] += c;
    open += c === '(' ? 1 : c === ')' ? -1 : 0;
  }
  return parts.map((p) => p.trim());
}
/** each of what it's about, one by one: `:is(.a, .b) i` is `.a i` and `.b i` */
function apart(selector: string): string[] {
  const m = /:(?:is|where)\(((?:[^()]|\([^()]*\))*)\)/.exec(selector);
  if (!m) return [selector];
  return commas(m[1]).flatMap((one) => apart(selector.slice(0, m.index) + one + selector.slice(m.index + m[0].length)));
}
/** Every selector in a sheet, and the names of its animations. */
function read(sheet: string) {
  const selectors: string[] = [];
  const animations: string[] = [];
  const open: string[] = [];
  let text = '';
  for (const c of sheet.replace(/\/\*[^]*?\*\//g, '')) {
    if (c === '{') {
      const head = text.trim();
      if (head.startsWith('@keyframes')) animations.push(head.slice(11));
      else if (!head.startsWith('@') && !open.some((o) => o.startsWith('@keyframes'))) selectors.push(...commas(head).flatMap(apart));
      open.push(head);
    }
    if (c === '}') open.pop();
    text = '{};'.includes(c) ? '' : text + c;
  }
  return { selectors, animations };
}

describe("a page's styles", () => {
  const always = broughtBy(START);
  const pages = [START, ...atOnce(PAGES).filter((f) => f.endsWith('.tsx')), ...later(PAGES)];

  it('are about nothing on another page', () => {
    const wrong = new Set<string>();
    for (const page of pages) {
      const brought = broughtBy(page);
      const drawn = new Set([...brought].flatMap((f) => (f.endsWith('.tsx') ? classesOf(CODE[f]) : [])));
      for (const [name, sheet] of Object.entries(SHEETS)) {
        if (always.has(name) || brought.has(name)) continue;
        for (const selector of read(sheet).selectors) {
          const classes = [...selector.replace(/:not\((?:[^()]|\([^()]*\))*\)/g, '').matchAll(/\.([\w-]+)/g)].map((m) => m[1]);
          if (classes.every((c) => drawn.has(c))) wrong.add(`${name}: "${selector}" is about something in ${page} too`);
        }
      }
    }
    expect([...wrong]).toEqual([]);
  });

  it('have names of their own for what they animate', () => {
    const names = Object.values(SHEETS).flatMap((sheet) => read(sheet).animations);
    expect(names.filter((n, i) => names.indexOf(n) !== i)).toEqual([]);
  });
});
