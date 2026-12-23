import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** Runs every experiment, two at a time so that they do not slow each other down. Results go to docs/results. */
const pilot = existsSync(new URL('../data/sample_conversations.jsonl', import.meta.url));
const queue = ['writes', 'crash', 'budget', ...(pilot ? ['noise', 'readback'] : [])];
if (!pilot) console.log('noise and readback need the client pilot conversations, which are not in the public repo: skipped');
let failed = 0;
await Promise.all([0, 1].map(async () => {
  for (let name; (name = queue.shift());) await new Promise<void>((resolve) => {
    let out = ''; const p = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', fileURLToPath(new URL(`./${name}.ts`, import.meta.url))]);
    p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; });
    p.on('exit', (code) => { if (code) failed++; console.log(`\n## ${name}${code ? ` (exit ${code})` : ''}\n${out.trim()}`); resolve(); });
  });
}));
process.exit(failed ? 1 : 0);
