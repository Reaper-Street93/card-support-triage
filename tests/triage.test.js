// Run with `npm test` (Node 18+, no dependencies).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { redact, redactTicket, MASK_RE } = require('../src/redact.js');
const { triage, DECLINE_CODES } = require('../src/triage.js');
const { tickets } = require('../src/samples.js');
const { build } = require('../build_workflow.js');

// Same path a ticket takes through the n8n workflow.
const run = (t, id = 'T-TEST') => triage(redactTicket(t, id));
const ticket = (message, extra = {}) => ({ customer_type: 'personal', subject: '', message, ...extra });

const EXPECTED = {
  'T-1001': 'urgent', 'T-1002': 'security', 'T-1003': 'urgent', 'T-1004': 'billing',
  'T-1005': 'general', 'T-1006': 'security', 'T-1007': 'security', 'T-1008': 'urgent',
  'T-1009': 'review', 'T-1010': 'billing', 'T-1011': 'review', 'T-1012': 'urgent',
};
const SECRETS = ['4929 1234 5678 9012', '07911 123456', 'finance@example.co.uk', 'GB29 NWBK', '9268 19'];

test('every sample ticket lands in the expected queue', () => {
  for (const t of tickets) assert.equal(run(t).queue, EXPECTED[t.ticket_id], `${t.ticket_id}: ${run(t).reason}`);
});

test('no personal data from the samples reaches the output', () => {
  const out = JSON.stringify(tickets.map(t => run(t)));
  for (const s of SECRETS) assert.ok(!out.includes(s), `leaked ${s}`);
});

test('security tickets never get an automatic reply, and always get the checklist', () => {
  const security = tickets.map(t => run(t)).filter(r => r.queue === 'security');
  assert.equal(security.length, 3);
  for (const r of security) {
    assert.equal(r.auto_reply, null);
    assert.equal(r.automated, false);
    assert.equal(r.checklist.length, 4);
    assert.match(r.handoff_note, new RegExp(r.ticket_id));
  }
});

test('masks card numbers, IBANs, sort codes, emails, phone numbers and postcodes', () => {
  const cases = [
    ['card 4111 1111 1111 1111', 'card [CARD ****1111]'],
    ['card 4111-1111-1111-1111', 'card [CARD ****1111]'],
    ['IBAN GB29 NWBK 6016 1331 9268 19.', 'IBAN [IBAN].'],
    ['sort code 20-00-00', 'sort code [SORT CODE]'],
    ['mail jo.bloggs+x@test.co.uk now', 'mail [EMAIL] now'],
    ['call 07911 123456', 'call [PHONE]'],
    ['call 07911 123 456', 'call [PHONE]'],
    ['call +44 7911 123456', 'call [PHONE]'],
    ['call 020 7946 0000', 'call [PHONE]'],
    ['live at SW1A 1AA', 'live at [POSTCODE]'],
    ['live at sw1a 1aa', 'live at [POSTCODE]'],
  ];
  for (const [input, want] of cases) assert.equal(redact(input).text, want, input);
});

test('leaves ordinary text, amounts and decline codes alone', () => {
  for (const s of ['My card was declined, code 05', 'I paid £120.50 on 3 March', 'Ticket T-1001 still open']) {
    assert.equal(redact(s).text, s);
  }
});

test('every mask label can be highlighted by the demo page', () => {
  const masked = redact('4111 1111 1111 1111 GB29 NWBK 6016 1331 9268 19 20-00-00 a@b.co 07911 123456 SW1A 1AA').text;
  const labels = masked.split(MASK_RE).filter((_, i) => i % 2);
  assert.equal(labels.length, 6);
});

test('drops fields triage does not need, and fills in a missing ticket id', () => {
  const r = redactTicket({ message: 'hi', customer_name: 'Jo Bloggs', home_address: '1 High St' }, 'T-FALLBACK');
  assert.deepEqual(Object.keys(r).sort(), ['channel', 'customer_type', 'decline_code', 'message', 'redacted', 'subject', 'ticket_id']);
  assert.equal(r.ticket_id, 'T-FALLBACK');
  assert.equal(r.customer_type, 'personal');
});

test('spots fraud written with a phone keyboard apostrophe', () => {
  assert.equal(run(ticket('I didn’t make these payments')).queue, 'security');
});

test('counts plurals: "fees" is a billing word', () => {
  assert.equal(run(ticket('Why are there so many fees?')).queue, 'billing');
});

test('does not match inside longer words: "applied" is not "app"', () => {
  assert.deepEqual(run(ticket('What rate was applied?')).queue, 'review');
});

test('reads a decline code from the message, with or without a colon', () => {
  assert.equal(run(ticket('Top up failed, code 05')).decline_code, '05');
  assert.equal(run(ticket('Top up failed, code: 05')).decline_code, '05');
  assert.equal(run(ticket('Payment failed with error 51')).decline_code, '51');
  assert.equal(run(ticket('Card declined', { decline_code: 5 })).decline_code, '05');
});

test('a decline code on its own is enough to treat the ticket as a decline', () => {
  const r = run(ticket('Help please', { decline_code: '51' }));
  assert.equal(r.queue, 'urgent');
  assert.equal(r.automated, true);
});

test('lost and stolen card codes go to security even without security words', () => {
  for (const code of ['41', '43']) assert.equal(run(ticket('Payment did not work', { decline_code: code })).queue, 'security');
});

test('an unknown decline code goes to a person, and says why', () => {
  const r = run(ticket('Card declined', { decline_code: '99' }));
  assert.equal(r.queue, 'urgent');
  assert.equal(r.automated, false);
  assert.match(r.reason, /code 99 is not in the lookup table/);
});

test('every known non-security code has a reply, written as a full sentence', () => {
  for (const [code, d] of Object.entries(DECLINE_CODES)) {
    const r = run(ticket('My card was declined', { decline_code: code }));
    if (d.security) { assert.equal(r.queue, 'security'); continue; }
    assert.match(r.auto_reply, new RegExp(`code ${code} \\(${d.label}\\), which means ${d.plain}\\.`));
  }
});

test('greets business customers more formally', () => {
  assert.match(run(ticket('Card declined', { decline_code: '51', customer_type: 'business' })).auto_reply, /^Hello,/);
  assert.match(run(ticket('Card declined', { decline_code: '51' })).auto_reply, /^Hi,/);
});

test('every ticket gets a next action', () => {
  for (const t of tickets) assert.ok(run(t).action.length > 10);
});

test('the browser demo runs exactly the same code', () => {
  const sandbox = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../docs/triage.js'), 'utf8'), sandbox);
  const D = sandbox.window.CardTriage;
  const inputs = [...tickets, ticket('I didn’t make this, call 020 7946 0000'), ticket('Help', { decline_code: '99' })];
  for (const t of inputs) {
    const a = run(t);
    const b = D.triage(D.redactTicket(t, 'T-TEST'));
    assert.deepEqual(JSON.parse(JSON.stringify(b)), JSON.parse(JSON.stringify(a)));
  }
});

test('workflow.json and docs/triage.js are up to date with src/ (run `npm run build`)', () => {
  const { workflow, bundle } = build();
  assert.equal(fs.readFileSync(path.join(__dirname, '../workflow.json'), 'utf8'), workflow);
  assert.equal(fs.readFileSync(path.join(__dirname, '../docs/triage.js'), 'utf8'), bundle);
});
