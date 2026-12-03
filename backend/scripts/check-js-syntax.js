import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const roots = ['src', 'scripts', 'prisma', 'e2e', 'test', '../js'];
const ignoredParts = new Set(['node_modules', 'migrations']);
const files = [];

function collect(dir) {
  for (const entry of readdirSync(dir)) {
    if (ignoredParts.has(entry)) continue;
    const fullPath = join(dir, entry);
    const stat = statSync(fullPath);
    if (stat.isDirectory()) {
      collect(fullPath);
    } else if (entry.endsWith('.js')) {
      files.push(fullPath);
    }
  }
}

for (const root of roots) {
  collect(root);
}
files.push('playwright.config.js', '../server.js');

const failures = [];

for (const file of files) {
  const result = spawnSync(process.execPath, ['--check', file], {
    encoding: 'utf8'
  });

  if (result.status !== 0) {
    failures.push({
      file,
      output: `${result.stdout || ''}${result.stderr || ''}`.trim()
    });
  }
}

if (failures.length) {
  console.error(`JavaScript syntax check failed for ${failures.length} file(s).`);
  for (const failure of failures) {
    console.error(`\n${failure.file}\n${failure.output}`);
  }
  process.exitCode = 1;
} else {
  console.log(`JavaScript syntax check passed for ${files.length} file(s).`);
}
