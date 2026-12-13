// Arguments that a mutator's own zod schema takes, for the fuzz tests (fuzz-mutators.test.ts): random arguments are
// refused at the check (99 % `invalid-args` in 8000), so they never reach the rows. Ids come from a small pool, so
// they name the seeded rows or none; texts sometimes sit at their most; dates, times and moments look like them.
// Only the zod types the schemas use (object, string, number, boolean, enum, literal, union, array, optional,
// nullable, pipe, transform, unknown); another is a failure here, to be added.
import * as fc from 'fast-check';
import type { z } from 'zod';

/** A zod 4 schema's definition, as far as it is read here. */
type Def = {
  type: string;
  shape?: Record<string, z.ZodType>;
  innerType?: z.ZodType;
  element?: z.ZodType;
  in?: z.ZodType;
  options?: z.ZodType[];
  entries?: Record<string, string | number>;
  values?: unknown[];
  checks?: Record<string, { def: CheckDef }>[];
};
type CheckDef = { check: string; minimum?: number; maximum?: number; value?: number; format?: string; pattern?: RegExp };
const defOf = (s: z.ZodType) => (s as unknown as { def: Def }).def;
/** Where zod 4 keeps a check's definition: it has no public one, unlike a schema's `def`. */
const INTERNALS = '_zod';

/** Each check's numbers, by kind. */
function checks(d: Def) {
  const out: { min?: number; max?: number; gte?: number; lte?: number; int?: boolean; pattern?: RegExp } = {};
  for (const c of d.checks ?? []) {
    const k = c[INTERNALS]!.def;
    if (k.check === 'min_length') out.min = k.minimum;
    else if (k.check === 'max_length') out.max = k.maximum;
    else if (k.check === 'greater_than') out.gte = k.value;
    else if (k.check === 'less_than') out.lte = k.value;
    else if (k.check === 'number_format') out.int = true;
    else if (k.check === 'string_format' && k.pattern) out.pattern = k.pattern;
  }
  return out;
}

const AT = 1_800_000_000_000;

/** A text as the key's name says it is: an id, a date, a time, an address, a colour, or text up to its most. */
function text(key: string, c: ReturnType<typeof checks>, ids: string[]): fc.Arbitrary<string> {
  // stringMatching takes no `i`; what matches without it matches with it.
  if (c.pattern) return fc.stringMatching(new RegExp(c.pattern.source, c.pattern.flags.replace('i', '')));
  if (/(^id|Id|Ids|^ids|^from)$/.test(key)) return fc.constantFrom(...ids);
  if (/date|Date/.test(key)) return fc.constantFrom('2026-12-20', '2026-12-24', '2027-02-28', '2026-02-30', 'idag');
  if (/time|Time/.test(key)) return fc.constantFrom('10:00', '23:59', '00:00', '24:00', '9');
  if (/url|Url/.test(key)) return fc.constantFrom('https://example.org/a.ics', 'webcal://example.org/b', 'http://127.0.0.1/', 'javascript:alert(1)');
  const min = c.min ?? 0;
  const max = c.max ?? 200;
  return fc.oneof(
    { weight: 6, arbitrary: fc.string({ minLength: min, maxLength: Math.min(max, 24), unit: 'grapheme' }) },
    fc.constant('x'.repeat(max)),
    fc.constant('  '),
  );
}

/** A number in its range: a moment near the seed's time for `at`, a small index or count otherwise. */
function number(key: string, c: ReturnType<typeof checks>): fc.Arbitrary<number> {
  const min = c.gte ?? (key === 'at' || key === 'now' || key.endsWith('At') ? AT - 1000 : -2);
  const max = c.lte ?? (min >= AT - 1000 ? AT + 100_000 : 12);
  return fc.oneof({ weight: 5, arbitrary: fc.integer({ min: Math.ceil(min), max: Math.floor(max) }) }, fc.constantFrom(min, max));
}

/** Arguments `schema` takes; `key` is the name its value has in the object around it. */
export function fromZod(schema: z.ZodType, ids: string[], key = '', depth = 0): fc.Arbitrary<unknown> {
  const d = defOf(schema);
  switch (d.type) {
    case 'object': {
      const shape = Object.entries(d.shape!);
      const parts = Object.fromEntries(shape.map(([k, v]) => [k, fromZod(v, ids, k, depth + 1)]));
      const required = shape.filter(([, v]) => defOf(v).type !== 'optional').map(([k]) => k);
      return fc.record(parts, { requiredKeys: required });
    }
    case 'optional':
      return fromZod(d.innerType!, ids, key, depth);
    case 'nullable':
      return fc.option(fromZod(d.innerType!, ids, key, depth), { nil: null, freq: 4 });
    case 'pipe':
      return fromZod(d.in!, ids, key, depth);
    case 'string':
      return text(key, checks(d), ids);
    case 'transform':
      return text(key, {}, ids);
    case 'number':
      return number(key, checks(d));
    case 'boolean':
      return fc.boolean();
    case 'enum':
      return fc.constantFrom(...Object.values(d.entries!));
    case 'literal':
      return fc.constantFrom(...d.values!);
    case 'union':
      return fc.oneof(...d.options!.map((o) => fromZod(o, ids, key, depth)));
    case 'array': {
      const c = checks(d);
      // Deep arrays (a page's elements, a theme's parts) kept short, so a run stays small.
      const most = Math.min(c.max ?? 4, depth > 2 ? 1 : 4);
      return fc.array(fromZod(d.element!, ids, key.replace(/s$/, ''), depth + 1), { minLength: Math.min(c.min ?? 0, most), maxLength: most });
    }
    case 'unknown':
      return fc.jsonValue({ maxDepth: 1 });
    default:
      throw new Error(`fromZod: no arbitrary for zod's ${d.type} (at ${key || 'the top'})`);
  }
}
