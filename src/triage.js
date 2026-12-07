// Routes each (already redacted) ticket by risk, explains card decline codes in plain
// English, and only auto-replies when the rules are confident. Everything else goes to a person.

const DECLINE_CODES = {
  '05': { label: 'Do not honour', plain: 'the card issuer declined it without giving a reason', fix: 'Check the card is active in the app and try again.' },
  '14': { label: 'Invalid card number', plain: 'the card number was not recognised', fix: 'Re-enter the card number carefully, or copy it from the app.' },
  '41': { label: 'Lost card', plain: 'the card has been reported lost', security: true },
  '43': { label: 'Stolen card', plain: 'the card has been reported stolen', security: true },
  '51': { label: 'Insufficient funds', plain: 'there was not enough money on the card', fix: 'Top up the card or check your balance in the app, then try again.' },
  '54': { label: 'Expired card', plain: 'the card has expired', fix: 'Use your replacement card, or order a new one in the app.' },
  '57': { label: 'Not permitted', plain: 'this type of payment is blocked on the card', fix: 'Reply and we will confirm which payment types the card allows.' },
  '61': { label: 'Over the amount limit', plain: 'the payment is above the card’s limit', fix: 'Try a smaller amount, or reply and we can check your limits.' },
  '65': { label: 'Extra check needed', plain: 'the payment needed an extra security check', fix: 'Approve the payment in the app or enter your PIN, then try again.' },
  '91': { label: 'Issuer unavailable', plain: 'the card issuer could not be reached', fix: 'This is usually temporary, so please try again in a few minutes.' },
};

const QUEUES = {
  security: { priority: 'P1', label: 'Security', sla: 'Immediately', team: 'Security / compliance', next_step: 'Alert the security team and follow the 4-step account protection checklist' },
  urgent:   { priority: 'P2', label: 'Decline', sla: 'Within 1 hour', team: 'Support', next_step: 'Agent investigates the decline within 1 hour' },
  billing:  { priority: 'P3', label: 'Billing', sla: 'Within 1 working day', team: 'Support', next_step: 'Agent reviews within 1 working day' },
  general:  { priority: 'P4', label: 'General', sla: 'Within 2 working days', team: 'Support', next_step: 'Agent replies within 2 working days' },
  review:   { priority: 'P3', label: 'Human review', sla: 'Within 1 working day', team: 'Support', next_step: 'A person reads it, because the rules were not confident enough to answer' },
};

const SIGNALS = {
  security: ["didn't make", 'did not make', "don't recognise", 'do not recognise', 'unauthorised', 'unauthorized', 'hacked', 'compromised', 'fraud', 'scam', 'scammed', 'stolen', 'lost my card', 'someone else', 'not me', 'locked out', 'password changed'],
  urgent: ['declined', 'decline', 'not working', "won't work", 'rejected', 'abroad', 'on holiday', 'at the till', 'failed', 'card load', 'top up failed'],
  billing: ['dormancy', 'fee', 'charged', 'charge', 'refund', 'exchange rate', 'fx rate'],
  general: ['how do i', 'how to', 'set up', 'setup', 'activate', 'pin', 'app', 'which currencies', 'open an account', 'statement'],
};

// Whole-word match with an optional plural, built once: "app" must not fire on "applied", but "fees" counts as "fee".
const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const PATTERNS = Object.fromEntries(Object.entries(SIGNALS).map(([q, words]) =>
  [q, words.map(w => ({ w, re: new RegExp(`(?:^|[^a-z])${escapeRe(w)}s?(?![a-z])`) }))]));

const CHECKLIST = ['Block the account', 'Cancel the affected cards', 'Contact the customer to confirm activity', 'Raise a suspicious activity report to compliance if confirmed'];

function triage(t) {
  // Lower case, and turn phone-keyboard curly quotes into plain ones so "didn’t" matches "didn't".
  const text = `${t.subject ?? ''} ${t.message ?? ''}`.toLowerCase().replace(/[‘’]/g, "'");
  const hits = {};
  for (const [q, list] of Object.entries(PATTERNS)) hits[q] = list.filter(p => p.re.test(text)).map(p => p.w);

  const raw = t.decline_code || (text.match(/\b(?:code|error)\s*[:#]?\s*(\d{2})\b/) || [])[1];
  const code = raw ? String(raw).padStart(2, '0') : null;
  const decline = code ? DECLINE_CODES[code] : undefined;
  if (code) hits.urgent.push(`decline code ${code}`); // a decline code is itself a decline signal

  let queue, reason;
  if (hits.security.length || decline?.security) {
    // Security always wins: a missed fraud ticket costs far more than a false alarm.
    queue = 'security';
    reason = hits.security.length ? `Security words: ${hits.security.join(', ')}` : `Decline code ${code}: ${decline.label}`;
  } else {
    // Only automate when the signal is clear. No signal, or more than one kind of problem: a person reads it.
    const matched = ['urgent', 'billing', 'general'].filter(q => hits[q].length);
    if (matched.length === 0) { queue = 'review'; reason = 'No clear signal'; }
    else if (matched.length > 1) { queue = 'review'; reason = `Mixed signals: ${matched.join(' and ')}`; }
    else { queue = matched[0]; reason = `Matched: ${hits[queue].join(', ')}`; }
  }

  const hello = t.customer_type === 'business' ? 'Hello,' : 'Hi,';
  let auto_reply = null;
  if (queue === 'urgent' && decline?.fix) {
    auto_reply = `${hello} sorry your payment didn't go through. It was declined with code ${code} (${decline.label}), which means ${decline.plain}. ${decline.fix} If it still doesn't work, reply here and someone from the team will pick it up within the hour.`;
  } else if (queue === 'urgent') {
    reason += code ? `; code ${code} is not in the lookup table, so a person investigates` : '; no decline code, so a person investigates';
  } else if (queue === 'billing' && hits.billing.includes('dormancy')) {
    auto_reply = `${hello} a dormancy fee applies after 12 months with no activity on the account, and using your card or app resets the clock. If you think a fee was charged in error, reply and we'll review it within 1 working day.`;
  } else if (queue === 'general') {
    auto_reply = `${hello} thanks for getting in touch. Our help centre has step-by-step guides for setting up and using the app. If that doesn't answer it, reply and we'll get back to you within 2 working days.`;
  }

  const security = queue === 'security';
  return {
    ...t, queue, ...QUEUES[queue], decline_code: code, decline_label: decline?.label ?? null, reason,
    automated: auto_reply !== null, auto_reply,
    action: auto_reply ? 'Send the automatic reply and keep the ticket open' : QUEUES[queue].next_step,
    checklist: security ? CHECKLIST : null,
    handoff_note: security ? `Ticket ${t.ticket_id} (${t.customer_type}) flagged for possible account compromise. ${reason}. Redacted message: "${t.message}"` : null,
  };
}

module.exports = { triage, DECLINE_CODES, QUEUES };
