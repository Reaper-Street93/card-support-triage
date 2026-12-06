// n8n Code node: "Sample tickets": 12 made-up tickets based on common card-support contacts.
const tickets = [
  { ticket_id: 'T-1001', channel: 'phone', customer_type: 'personal', subject: 'Card declined in Spain', message: "I'm on holiday and my card keeps getting declined at the till.", decline_code: '51' },
  { ticket_id: 'T-1002', channel: 'email', customer_type: 'personal', subject: 'Transactions I did not make', message: "There are 3 payments on card 4929 1234 5678 9012 that I didn't make. Call me on 07911 123456.", decline_code: null },
  { ticket_id: 'T-1003', channel: 'email', customer_type: 'business', subject: 'Top up failed', message: 'Our card load failed this morning, code 05.', decline_code: null },
  { ticket_id: 'T-1004', channel: 'email', customer_type: 'personal', subject: 'Dormancy fee', message: 'Why was I charged a dormancy fee? I never got a warning.', decline_code: null },
  { ticket_id: 'T-1005', channel: 'chat', customer_type: 'personal', subject: 'New card', message: 'How do I activate my card and set up the app?', decline_code: null },
  { ticket_id: 'T-1006', channel: 'email', customer_type: 'personal', subject: 'Payment rejected', message: 'My payment was rejected online.', decline_code: '43' },
  { ticket_id: 'T-1007', channel: 'email', customer_type: 'business', subject: 'Account access', message: 'I think our account has been hacked, the password changed and we are locked out. Email me at finance@example.co.uk', decline_code: null },
  { ticket_id: 'T-1008', channel: 'email', customer_type: 'personal', subject: 'Card not working', message: 'Card not working at the airport.', decline_code: null },
  { ticket_id: 'T-1009', channel: 'email', customer_type: 'personal', subject: 'Question', message: 'Hello, quick question about my account please.', decline_code: null },
  { ticket_id: 'T-1010', channel: 'email', customer_type: 'business', subject: 'Exchange rate', message: 'What exchange rate was applied to our transfer to IBAN GB29 NWBK 6016 1331 9268 19?', decline_code: null },
  { ticket_id: 'T-1011', channel: 'email', customer_type: 'personal', subject: 'Declined and charged', message: 'My card was declined but I was still charged a fee.', decline_code: '65' },
  { ticket_id: 'T-1012', channel: 'phone', customer_type: 'personal', subject: 'Expired card', message: 'My card failed when I tried to pay.', decline_code: '54' },
];
if (typeof $input !== 'undefined') { return tickets.map(t => ({ json: t })); }
module.exports = { tickets };
