# Card Support Triage (n8n)

An n8n workflow that does the first pass on card-support tickets, the way a good support desk would: it protects the customer's data first, sends anything that looks like fraud straight to a person, explains card decline codes in plain English, and only answers automatically when it is sure.

I built it from four years on the support desk at an FCA-regulated card provider, where most of the day is declined cards, fee questions and the occasional compromised account. The rules here are a simplified, made-up version of that work. No real customer data is used.

**Live demo: [reaper-street93.github.io/card-support-triage](https://reaper-street93.github.io/card-support-triage/)**. Type a ticket and watch it get masked, triaged and routed. The page runs the same JavaScript as the workflow's Code nodes, in your browser.

![The workflow in the n8n editor](docs/workflow.webp)

## What happens to a ticket

1. **Comes in** through a webhook (`POST /webhook/support-ticket`, one ticket or a list), or from 12 sample tickets when you click *Execute workflow*.
2. **Redact personal data** (JavaScript Code node). Card numbers are masked to the last 4 digits; IBANs, sort codes, emails, UK phone numbers and postcodes are replaced with labels *before* anything is logged, alerted or replied to. Any field triage doesn't need (names, addresses) is dropped.
3. **Triage and draft** (JavaScript Code node). Each ticket gets a queue, priority, target response time, a reason, the next action and, where it's safe, a drafted reply:

| Queue | Priority | Target | What happens |
|---|---|---|---|
| Security | P1 | Immediately | Alert with a 4-step checklist (block account, cancel cards, contact customer, raise a suspicious activity report to compliance). **Never auto-replied.** |
| Decline | P2 | 1 hour | A known decline code gets a plain-English reply explaining it and what to do next. No code, or an unknown one: an agent investigates. |
| Billing | P3 | 1 working day | Dormancy-fee questions get an explanation; anything else goes to an agent. |
| General | P4 | 2 working days | Help-centre reply. |
| Human review | P3 | 1 working day | No clear signal, or more than one kind of problem. A person reads it. |

4. **Reply to webhook** with every triaged ticket, and **Route by queue** (Switch node) to one of five branches. Each branch ends in a placeholder node marking where the real integration plugs in (a Slack alert for P1, the helpdesk reply for the rest).

## Design choices

- **Security always wins.** A missed fraud ticket costs far more than a false alarm, so any security signal (or decline code 41 lost / 43 stolen) overrides everything else. Phone-keyboard apostrophes (“didn’t”) are normalised so fraud reports typed on a phone aren't missed.
- **Only automate when confident.** If a ticket matches more than one kind of problem ("declined *and* charged a fee"), it goes to a person rather than getting the wrong canned answer.
- **Data minimisation by default.** Redaction is the first step, so nothing downstream ever sees a full card number. It errs on the side of masking: a false mask costs nothing, a missed one leaks data.
- **The tested code is the code that runs.** `npm run build` copies `src/` into the n8n Code nodes and the browser demo. `npm test` fails if either is out of date, and checks the demo gives exactly the same answers as the workflow.

## Run it

**In n8n:** create a workflow, then *⋯ → Import from File* and choose `workflow.json`. Click *Execute workflow* to run the 12 sample tickets, then click each queue to see where they landed (3 security, 4 decline, 2 billing, 1 general, 2 human review).

**Through the webhook** (once the workflow is published):

```bash
curl -X POST https://<your-n8n>/webhook/support-ticket \
  -H 'Content-Type: application/json' \
  -d '{"ticket_id":"T-2002","customer_type":"business","subject":"Declined","message":"Our card was declined","decline_code":"61"}'
```

Returns a JSON list with one triaged ticket per ticket sent: `queue`, `priority`, `sla`, `reason`, `action`, `auto_reply` and, for security cases, the `checklist` and a redacted `handoff_note` for compliance. A body that isn't a JSON ticket object or list is rejected with an error.

The webhook has no authentication, which is fine for a demo. In production, add n8n's Header Auth to the Webhook node so only your helpdesk can call it.

**Tests:** `npm test` (Node 18+, no dependencies). 19 tests covering:

- all 12 samples land in the expected queue, and nothing personal leaks into the output
- security tickets never auto-reply and always carry the checklist
- masking of cards, IBANs, sort codes, emails, mobiles, landlines and postcodes (upper and lower case), without touching amounts or decline codes
- edge cases: phone-keyboard apostrophes, plurals, `code: 05`, a decline code on its own, unknown codes, missing ticket ids
- the browser demo matches the workflow, and the built files are up to date

Tested on n8n 2.50: sample run, a webhook call with a list of tickets, and a bad request.

## Files

```
workflow.json            import this into n8n (generated)
src/redact.js            personal-data masking
src/triage.js            triage rules, decline codes, reply drafts
src/samples.js           12 made-up sample tickets
tests/triage.test.js     npm test
build_workflow.js        npm run build: writes workflow.json and docs/triage.js from src/
docs/                    live demo (GitHub Pages)
```

## What I'd add next

- Log every ticket to a Google Sheet or n8n Data Table for a daily volume report by queue.
- Replace the placeholder queue nodes: a Slack or Teams alert for P1, helpdesk replies for the rest.
- For tickets in *Human review*, use an LLM step to suggest a queue, but keep a person approving it (the same "automate only above a confidence bar" idea as my Sortcode project).
