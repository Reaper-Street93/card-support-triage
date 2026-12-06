// n8n Code node: "Redact personal data" (Run Once for All Items)
// Data minimisation: mask personal details before anything is logged, alerted or replied to.
const RULES = [
  { kind: 'card_number', re: /\b(?:\d[ -]?){12,15}(\d{4})\b/g, mask: (m, last4) => `[CARD ****${last4}]` },
  { kind: 'iban', re: /\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){2,7}(?:\s?[A-Z0-9]{1,3})?\b/g, mask: () => '[IBAN]' },
  { kind: 'sort_code', re: /\b\d{2}-\d{2}-\d{2}\b/g, mask: () => '[SORT CODE]' },
  { kind: 'email', re: /[\w.+-]+@[\w-]+\.[\w.-]+/g, mask: () => '[EMAIL]' },
  { kind: 'uk_phone', re: /(?:\+44\s?|\b0)7\d{3}\s?\d{6}\b/g, mask: () => '[PHONE]' },
  { kind: 'postcode', re: /\b[A-Z]{1,2}\d[A-Z\d]?\s?\d[A-Z]{2}\b/g, mask: () => '[POSTCODE]' },
];

function redact(text) {
  let out = String(text || '');
  const found = [];
  for (const r of RULES) {
    out = out.replace(r.re, (...args) => { found.push(r.kind); return r.mask(...args); });
  }
  return { text: out, redacted: [...new Set(found)] };
}

// --- n8n entry point ---
if (typeof $input !== 'undefined') {
  return $input.all().map(item => {
    const t = item.json;
    const subject = redact(t.subject);
    const message = redact(t.message);
    return { json: {
      ticket_id: t.ticket_id, channel: t.channel || 'email', customer_type: t.customer_type || 'personal',
      decline_code: t.decline_code || null,
      subject: subject.text, message: message.text,
      redacted: [...new Set([...subject.redacted, ...message.redacted])],
    } };
  });
}
module.exports = { redact };
