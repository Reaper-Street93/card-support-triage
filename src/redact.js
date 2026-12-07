// Data minimisation: mask personal details before anything is logged, alerted or replied to.
// Order matters: card numbers go first so their digits are never read as a phone number.
const RULES = [
  { kind: 'card_number', re: /\b(?:\d[ -]?){12,15}(\d{4})\b/g, mask: (m, last4) => `[CARD ****${last4}]` },
  { kind: 'iban', re: /\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){2,7}(?:\s?[A-Z0-9]{1,3})?\b/g, mask: () => '[IBAN]' },
  { kind: 'sort_code', re: /\b\d{2}-\d{2}-\d{2}\b/g, mask: () => '[SORT CODE]' },
  { kind: 'email', re: /[\w.+-]+@[\w-]+\.[\w.-]+/g, mask: () => '[EMAIL]' },
  // UK mobiles and landlines: +44 or 0, then 9 or 10 more digits with optional spaces or dashes.
  { kind: 'phone', re: /(?:\+44\s?|\b0)\d(?:[ -]?\d){8,9}\b/g, mask: () => '[PHONE]' },
  // Case-insensitive: customers often type postcodes in lower case. Masking too much is safer than too little.
  { kind: 'postcode', re: /\b[A-Z]{1,2}\d[A-Z\d]?\s?\d[A-Z]{2}\b/gi, mask: () => '[POSTCODE]' },
];

// Matches the labels above, so a page can highlight what was masked.
const MASK_RE = /(\[(?:CARD \*{4}\d{4}|IBAN|SORT CODE|EMAIL|PHONE|POSTCODE)\])/;

function redact(text) {
  let out = String(text ?? '');
  const found = new Set();
  for (const r of RULES) {
    out = out.replace(r.re, (...args) => { found.add(r.kind); return r.mask(...args); });
  }
  return { text: out, redacted: [...found] };
}

// Keeps only the fields triage needs, with free text masked. Anything else in the
// payload (names, addresses, account ids) is dropped on purpose.
function redactTicket(t, fallbackId) {
  const subject = redact(t.subject);
  const message = redact(t.message);
  const code = t.decline_code == null ? '' : String(t.decline_code).trim();
  return {
    ticket_id: String(t.ticket_id || fallbackId),
    channel: t.channel || 'email',
    customer_type: t.customer_type === 'business' ? 'business' : 'personal',
    decline_code: code || null,
    subject: subject.text,
    message: message.text,
    redacted: [...new Set([...subject.redacted, ...message.redacted])],
  };
}

module.exports = { redact, redactTicket, MASK_RE };
