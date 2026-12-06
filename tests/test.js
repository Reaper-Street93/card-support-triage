// Run: npm test. Checks every sample ticket lands in the expected queue and no personal data leaks.
const assert = require('assert');
const { redact } = require('../src/redact.js');
const { triage } = require('../src/classify.js');
const { tickets } = require('../src/samples.js');
const expected = { 'T-1001':'urgent','T-1002':'security','T-1003':'urgent','T-1004':'billing','T-1005':'general','T-1006':'security','T-1007':'security','T-1008':'urgent','T-1009':'review','T-1010':'billing','T-1011':'review','T-1012':'urgent' };
let pass = 0;
for (const t of tickets) {
  const r = triage({ ...t, subject: redact(t.subject).text, message: redact(t.message).text });
  const out = JSON.stringify(r);
  assert.strictEqual(r.queue, expected[t.ticket_id], `${t.ticket_id}: got ${r.queue} (${r.reason})`);
  for (const leak of ['4929 1234 5678 9012', '07911 123456', 'finance@example.co.uk', 'GB29 NWBK', '9268 19']) assert(!out.includes(leak), `${t.ticket_id} leaks ${leak}`);
  if (r.queue === 'security') assert(r.auto_reply === null && r.checklist.length === 4, `${t.ticket_id} security must never auto-reply`);
  console.log(`${t.ticket_id}  ${r.priority}  ${r.queue.padEnd(8)}  auto=${String(r.automated).padEnd(5)}  ${r.reason}`);
  pass++;
}
console.log(`\n${pass}/${tickets.length} tickets routed as expected, no personal data leaked.`);

// The browser demo must run exactly the same rules as the n8n Code nodes.
const vm = require('vm');
const fs = require('fs');
const path = require('path');
const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../docs/triage.js'), 'utf8'), sandbox);
const D = sandbox.window.CardTriage;
for (const t of tickets) {
  const a = triage({ ...t, subject: redact(t.subject).text, message: redact(t.message).text });
  const b = D.triage({ ...t, subject: D.redact(t.subject).text, message: D.redact(t.message).text });
  assert.deepStrictEqual(JSON.parse(JSON.stringify(b)), JSON.parse(JSON.stringify(a)), `${t.ticket_id}: demo differs from n8n code`);
}
console.log('Browser demo matches the n8n code on all 12 tickets.');
