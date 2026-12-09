import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// A dict file that exists but is not imported and spread in vi.ts/en.ts makes its keys render raw
// (e.g. a merge dropped `cotpx` and `newlesson`). Every dict must be registered in both.
test('every dict file is imported and spread in vi.ts and en.ts', () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const names = readdirSync(join(here, 'dict'))
    .filter((f) => f.endsWith('.ts') && !f.endsWith('.test.ts'))
    .map((f) => f.replace(/\.ts$/, ''));
  const missing: string[] = [];
  for (const lang of ['vi', 'en'] as const) {
    const src = readFileSync(join(here, `${lang}.ts`), 'utf8');
    for (const n of names) {
      const imp = new RegExp(String.raw`import \* as (\w+) from '\./dict/${n}';`).exec(src);
      if (!imp) {
        missing.push(`${lang}.ts import ${n}`);
        continue;
      }
      if (!src.includes(`...${imp[1]}.${lang},`)) missing.push(`${lang}.ts spread ${imp[1]}.${lang}`);
    }
  }
  assert.deepEqual(missing, [], `unregistered dicts: ${missing.join('; ')}`);
});
