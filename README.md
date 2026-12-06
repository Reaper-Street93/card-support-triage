# Card Support Triage (n8n)

An n8n workflow that does the first pass on card-support tickets, the way a good support desk would: it protects the customer's data first, sends anything that looks like fraud straight to a person, explains card decline codes in plain English, and only answers automatically when it is sure.

I built it from four years on the support desk at an FCA-regulated card provider, where most of the day is declined cards, fee questions and the occasional compromised account. The rules here are a simplified, made-up version of that work. No real customer data is used.

**Live demo: [reaper-street93.github.io/card-support-triage](https://reaper-street93.github.io/card-support-triage/)**. Type a ticket and watch it get masked, triaged and routed. The page runs the same JavaScript as the workflow's Code nodes, in your browser.

![The workflow in the n8n editor](docs/workflow.webp)

## What happens to a ticket

1. **Comes in** through a webhook (`POST /webhook/support-ticket`), or from 12 sample tickets when you click *Test workflow*.
2. **Redact personal data** (JavaScript Code node). Card numbers are masked to the last 4 digits; IBANs, sort codes, emails, UK mobile numbers and postcodes are replaced with labels *before* anything is logged, alerted or replied to.
3. **Triage and draft** (JavaScript Code node). Each ticket gets a queue, priority and target response time:

| Queue | Priority | Target | What happens |
|---|---|---|---|
| Security | P1 | Immediately | Alert with a 4-step checklist (block account, cancel cards, contact customer, raise a suspicious activity report to compliance). **Never auto-replied.** |
| Urgent (declines) | P2 | 1 hour | If there is a decline code, a plain-English reply explaining it and what to do next. No code: an agent investigates. |
| Billing | P3 | 1 working day | Dormancy-fee questions get an explanation; anything else goes to an agent. |
| General | P4 | 2 working days | Help-centre reply. |
| Human review | P3 | 1 working day | No clear signal, or more than one kind of problem. A person reads it. |

4. **Route by queue** (Switch node) to the right branch.

## Design choices

- **Security always wins.** A missed fraud ticket costs far more than a false alarm, so any security signal (or decline code 41 lost / 43 stolen) overrides everything else.
- **Only automate when confident.** If a ticket matches more than one kind of problem ("declined *and* charged a fee"), it goes to a person rather than getting the wrong canned answer.
- **Data minimisation by default.** Redaction is the first step, so nothing downstream ever sees a full card number.
- **The tested code is the code that runs.** `build_workflow.js` copies the files in `src/` into the n8n Code nodes and into the browser demo, and `npm test` checks both.

## Run it

**In n8n:** create a workflow, then *⋯ → Import from File* and choose `workflow.json`. Click *Test workflow* to run the 12 sample tickets and click each branch to see where they landed.

**Through the webhook** (once the workflow is published):

```bash
curl -X POST https://<your-n8n>/webhook/support-ticket \
  -H 'Content-Type: application/json' \
  -d '{"ticket_id":"T-2002","customer_type":"business","subject":"Declined","message":"Our card was declined","decline_code":"61"}'
```

Returns the triaged ticket with `queue`, `priority`, `sla`, `reason`, `auto_reply` and, for security cases, the `checklist` and a redacted `handoff_note` for compliance.

**Tests:** `npm test` (Node 18+). Checks all 12 sample tickets land in the expected queue, security tickets never auto-reply, no card number, phone, email or IBAN leaks into the output, and the browser demo gives exactly the same result as the n8n code.

```
12/12 tickets routed as expected, no personal data leaked.
Browser demo matches the n8n code on all 12 tickets.
```

Tested on n8n 2.50 (manual run and live webhook).

## Files

```
workflow.json        import this into n8n
src/redact.js        personal-data masking (Code node)
src/classify.js      triage rules, decline codes, reply drafts (Code node)
src/samples.js       12 made-up sample tickets (Code node)
tests/test.js        routing, no-leak and demo-match checks
build_workflow.js    rebuilds workflow.json and docs/triage.js from src/
docs/                live demo (GitHub Pages)
```

## What I'd add next

- Log every ticket to a Google Sheet or n8n Data Table for a daily volume report by queue.
- Send P1 alerts to Slack or Teams.
- For tickets in *Human review*, use an LLM step to suggest a queue, but keep a person approving it (the same "automate only above a confidence bar" idea as my Sortcode project).
