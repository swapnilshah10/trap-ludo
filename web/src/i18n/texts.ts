// Collects the texts that the source hands to `t`, for the test next to it.
// Not part of the app.
import { parseAstAsync } from 'vite';

export interface Use { text: string; file: string; line: number }
export interface Found { uses: Use[]; mistakes: string[] }

interface Node { type: string; start: number; [key: string]: unknown }
const isNode = (x: unknown): x is Node => typeof x === 'object' && x !== null && typeof (x as Node).type === 'string';

export const placeholders = (text: string): string[] =>
  [...new Set([...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]!))].sort();

/** The text of a plain string, or null for anything that is put together at run time. */
function literal(node: Node | undefined): string | null {
  if (node?.type === 'Literal' && typeof node.value === 'string') return node.value;
  if (node?.type !== 'TemplateLiteral' || (node.expressions as Node[]).length > 0) return null;
  return (node.quasis as { value: { cooked: string } }[])[0]!.value.cooked;
}

export async function collect(file: string, source: string): Promise<Found> {
  const uses: Use[] = [];
  const mistakes: string[] = [];
  const tree = await parseAstAsync(source, { lang: file.endsWith('x') ? 'tsx' : 'ts' });

  // The local name of `t`, so that another function called t does not count.
  const names = new Set<string>();
  for (const node of tree.body as unknown as Node[]) {
    if (node.type !== 'ImportDeclaration' || !/(^|\/)i18n(\/index)?$/.test((node.source as { value: string }).value)) continue;
    for (const s of node.specifiers as { imported?: { name: string }; local: { name: string } }[]) {
      if (s.imported?.name === 't') names.add(s.local.name);
    }
  }
  if (names.size === 0) return { uses, mistakes };

  const visit = (node: Node) => {
    const callee = node.callee as Node | undefined;
    if (node.type === 'CallExpression' && callee?.type === 'Identifier' && names.has(callee.name as string)) {
      const [first, values] = node.arguments as Node[];
      const line = source.slice(0, node.start).split('\n').length;
      const text = literal(first);
      if (text === null) mistakes.push(`${file}:${line} t() needs a plain text, so that it can be found and translated`);
      else {
        uses.push({ text, file, line });
        // Values that are not written out as an object here are left to the type check.
        const given = values?.type !== 'ObjectExpression' ? (values ? null : [])
          : (values.properties as Node[]).map((p) => (p.key as { name?: string; value?: string } | undefined)?.name ?? (p.key as { value?: string } | undefined)?.value ?? '');
        for (const name of given === null ? [] : placeholders(text)) {
          if (!given!.includes(name)) mistakes.push(`${file}:${line} {${name}} gets no value`);
        }
      }
    }
    for (const value of Object.values(node)) for (const child of Array.isArray(value) ? value : [value]) if (isNode(child)) visit(child);
  };
  visit(tree as unknown as Node);
  return { uses, mistakes };
}
