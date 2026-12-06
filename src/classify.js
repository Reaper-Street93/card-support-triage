// n8n Code node: "Triage and draft" (Run Once for All Items)
// Routes each ticket by risk, explains card decline codes in plain English,
// and only auto-replies when the rules are confident. Everything else goes to a person.

const DECLINE_CODES = {
  '05': { meaning: 'Do not honour: the card issuer declined without giving a reason', fix: 'Check the card is active and try again. If it keeps happening we will look into it with you.' },
  '14': { meaning: 'Invalid card number', fix: 'Please re-enter the card number carefully, or use the card details shown in the app.' },
  '41': { meaning: 'Card reported lost', fix: null },   // security
  '43': { meaning: 'Card reported stolen', fix: null }, // security
  '51': { meaning: 'Insufficient funds', fix: 'Top up the card or check your balance in the app, then try again.' },
  '54': { meaning: 'Expired card', fix: 'Use your replacement card, or request a new one in the app.' },
  '57': { meaning: 'Transaction not permitted for this card', fix: 'Some merchant types are blocked on this card. We can confirm which ones for you.' },
  '61': { meaning: 'Exceeds the amount limit', fix: 'This payment is above your limit. Try a smaller amount or ask us about your limits.' },
  '65': { meaning: 'Exceeds the frequency limit, or strong customer authentication needed', fix: 'Approve the payment in the app or enter your PIN, then try again.' },
  '91': { meaning: 'Card issuer or network unavailable', fix: 'This is temporary. Please wait a few minutes and try again.' },
};

const QUEUES = {
  security: { priority: 'P1', sla: 'Immediately', team: 'Security / compliance' },
  urgent:   { priority: 'P2', sla: 'Within 1 hour', team: 'Support' },
  billing:  { priority: 'P3', sla: 'Within 1 working day', team: 'Support' },
  general:  { priority: 'P4', sla: 'Within 2 working days', team: 'Support' },
  review:   { priority: 'P3', sla: 'Within 1 working day', team: 'Support (human review)' },
};

const SIGNALS = {
  security: ["didn't make", 'did not make', "don't recognise", 'do not recognise', 'unauthorised', 'unauthorized', 'hacked', 'compromised', 'fraud', 'scam', 'scammed', 'stolen', 'lost my card', 'someone else', 'not me', 'locked out', 'password changed'],
  urgent: ['declined', 'decline', 'not working', "won't work", 'rejected', 'abroad', 'on holiday', 'at the till', 'failed', 'card load', 'top up failed'],
  billing: ['dormancy', 'fee', 'charged', 'charge', 'refund', 'exchange rate', 'fx rate'],
  general: ['how do i', 'how to', 'set up', 'setup', 'activate', 'pin', 'app', 'which currencies', 'open an account', 'statement'],
};

function triage(t) {
  const text = `${t.subject} ${t.message}`.toLowerCase();
  const hits = {};
  // Whole-word matching, so "app" does not fire on "applied".
  const has = w => new RegExp(`(^|[^a-z])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z])`).test(text);
  for (const [q, words] of Object.entries(SIGNALS)) hits[q] = words.filter(has);
  const code = t.decline_code ? String(t.decline_code).padStart(2, '0') : (text.match(/\bcode\s*(\d{2})\b/) || [])[1] || null;
  const decline = code ? DECLINE_CODES[code] || null : null;

  let queue, reason;
  // 1. Security always wins: a missed fraud ticket costs far more than a false alarm.
  if (hits.security.length || code === '41' || code === '43') {
    queue = 'security';
    reason = hits.security.length ? `Security words: ${hits.security.join(', ')}` : `Decline code ${code}: ${decline.meaning}`;
  } else {
    const scored = ['urgent', 'billing', 'general'].map(q => [q, hits[q].length]).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
    // Only automate when the signal is clear. No signal, or more than one kind of problem: a person reads it.
    if (scored.length === 0) { queue = 'review'; reason = 'No clear signal'; }
    else if (scored.length > 1) { queue = 'review'; reason = `Mixed signals: ${scored.map(s => s[0]).join(' / ')}`; }
    else { queue = scored[0][0]; reason = `Matched: ${hits[queue].join(', ')}`; }
  }

  let auto_reply = null, checklist = null, handoff_note = null;
  const hello = t.customer_type === 'business' ? 'Hello,' : 'Hi,';
  if (queue === 'security') {
    checklist = ['Block the account', 'Cancel the affected cards', 'Contact the customer to confirm activity', 'Raise a suspicious activity report to compliance if confirmed'];
    handoff_note = `Ticket ${t.ticket_id} (${t.customer_type}) flagged for possible account compromise. ${reason}. Redacted message: "${t.message}"`;
  } else if (queue === 'urgent' && decline && decline.fix) {
    auto_reply = `${hello} sorry your payment didn't go through. The decline code was ${code} (${decline.meaning.toLowerCase()}). ${decline.fix} If it still fails, reply here and a member of the team will pick it up within the hour.`;
  } else if (queue === 'urgent') {
    reason += '; no decline code, so a person investigates';
  } else if (queue === 'billing' && hits.billing.includes('dormancy')) {
    auto_reply = `${hello} a dormancy fee applies after 12 months with no activity on the account. Using your card or app resets this. If you think a fee was charged in error, reply and we'll review it within 1 working day.`;
  } else if (queue === 'general') {
    auto_reply = `${hello} thanks for getting in touch. Our help centre has step-by-step guides for setup and using the app. If that doesn't answer it, reply and we'll get back to you within 2 working days.`;
  }

  return { ...t, queue, ...QUEUES[queue], decline_code: code, decline_meaning: decline ? decline.meaning : null,
           reason, automated: auto_reply !== null, auto_reply, checklist, handoff_note };
}

// --- n8n entry point ---
if (typeof $input !== 'undefined') {
  return $input.all().map(item => ({ json: triage(item.json) }));
}
module.exports = { triage, DECLINE_CODES };
