// Runs the receiver tests in Node: node receiver/test/run-node.mjs
import { tests as timingTests } from './timing.test.js';
import { tests as messageTests } from './messages.test.js';
import { tests as backstopTests } from './backstop.test.js';
import { tests as viewTests } from './view.test.js';
import { tests as accentTests } from './accent.test.js';

const tests = [...timingTests, ...messageTests, ...backstopTests, ...viewTests, ...accentTests];

let failed = 0;
for (const { name, fn } of tests) {
  try {
    await fn();
    console.log(`  ok   ${name}`);
  } catch (e) {
    failed++;
    console.log(`  FAIL ${name}\n       ${e.message}`);
  }
}
console.log(`\n${tests.length - failed}/${tests.length} passed`);
process.exit(failed ? 1 : 0);
