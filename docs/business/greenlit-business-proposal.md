# Greenlit: business proposal

**Market, pricing and launch plan** · Draft for review · 26 November 2026

For the founders, advisors, investors and design partners. Figures marked *proposed* are targets to confirm; figures marked *assumption* have not been tested with customers. Competitor prices were checked on 25 to 26 November 2026 and are listed with sources at the end. Requirement and task IDs (FR-…, M…, E…) point to the [PRD](../../Greenlit%20PRD%20v2.md), [TASKS.md](../../TASKS.md) and [LAUNCH-TASKS.md](../../LAUNCH-TASKS.md).

---

## 1. Summary

**The problem.** QA teams keep their test plans in spreadsheets and Word files, their evidence in screenshot folders and chat, and their bugs in Jira. Nothing checks that a fix was retested before the ticket closed, and a release report for a client takes hours to assemble. Known bugs ship, and nobody can prove what was tested.

**What Greenlit is.** The QA record that links requirements, tests, evidence and defects, and shows what is still open before a release ships. It replaces the spreadsheets and Word reports. It does **not** replace Jira: it sits beside it, keeps QA verification separate from the ticket status, and flags when the two disagree.

**Who pays first.** QA agencies and freelance QA engineers testing three or more client products at once. They answer to each client for what shipped, so a signed, evidence-backed release report is something they can sell on.

**How we win against bigger tools.** TestRail, Qase, Xray, Zephyr and PractiTest manage test cases well, and most now draft test cases with AI. None of them is built around *closing the loop*: unretested fixes, tickets closed after a failed retest, runs with no evidence, and a sign-off a client can trust. Greenlit leads with that accountability layer, and the AI drafting is a time-saver on top, not the headline.

**How we make money.** A per-seat subscription where only the people who write QA work pay. Developers and client stakeholders join free, which is how Greenlit spreads. A free solo plan for freelancers, a Team plan, and an Agency plan for many client projects. *Proposed* prices: Team at $19 and Agency at $29 per QA seat a month on annual billing, about half of TestRail Professional, with local-currency pricing for Nigeria.

**What we need to prove next.** The problem has come from the founders' own experience and a few informal conversations, none written down. Before any launch spending, the next six weeks go on 20 structured customer conversations and 3 to 5 committed design partners (section 7).

**12-month goal (*proposed*).** 5 design partners by the end of February 2027, general launch by June 2027, and 30 paying organisations by November 2027.

---

## 2. The problem, and what we know about it

Issue trackers record tickets. They do not check that QA closed the loop. These are the failures Greenlit is built to catch (PRD §2):

| What happens | Result |
| --- | --- |
| Bug found, never filed | Lost in a screenshot folder |
| Bug fixed, never retested | Nobody confirms the fix works |
| Ticket closed after a failed retest | A known bug ships |
| Test case exists, never run | Coverage figures are wrong |
| Run recorded with no evidence | The result cannot be checked later |
| Requirement changed, tests not updated | Tests check old behaviour |

On top of these, the release report: a QA lead copies results, screenshots and open bugs into a Word file for each client, release after release.

**What is evidence and what is belief**

| Claim | Status |
| --- | --- |
| The founders lose time and miss retests on real projects | Known, from the founders' own work |
| Other QA teams have the same problems | *Assumption*: a few informal conversations, no notes |
| Agencies spend hours a release on client reports | *Assumption* |
| Teams would switch from spreadsheets for this | *Assumption*, and the PRD's biggest risk |
| Teams will pay without the AI features | Unknown (PRD open question) |
| Read-only Jira sync is enough at first | Unknown (PRD open question) |

The validation plan in section 7 is designed to turn each of these into a fact, or to kill it.

---

## 3. Who the customer is

**Beachhead: QA agencies and freelance QA engineers** testing three or more client products at once (PRD §4).

Why them first:

- **They answer to clients.** An in-house QA team can say "trust us". An agency has to show a client what was tested, and a signed report with evidence is a product they can put their name on.
- **They feel the multi-client pain most.** Every client has its own Jira, its own spreadsheet layout and its own report format. Greenlit gives one place with each client walled off (row-level tenancy is already built).
- **They bring their clients in.** Every report link and every invited developer or client reviewer sees Greenlit. That is the growth loop in section 8.
- **They are reachable.** Agencies list themselves, go to QA events and sit in QA communities.

**Who uses it and who buys it**

| Person | In Greenlit | Pays? | What they need to hear |
| --- | --- | --- | --- |
| QA engineer | Daily user | Seat | "Your Inbox shows exactly what to test or retest today." |
| QA lead | Approves plans, signs off | Seat; often the buyer in small teams | "Know if a release is safe, with proof for the client." |
| Agency lead / owner | Sees every client | **The buyer** | "Client reports in minutes, and nothing slips between projects." |
| Developer | Marks fixes ready, reads failures | Free | "Exactly what failed and how to reproduce it." |
| Client stakeholder | Reads reports, may co-sign | Free | "Who tested this, and who signed it off?" |

**Second segment (later):** in-house QA teams of 3 to 15 testers at product companies, who need the same accountability but buy for audit and release confidence instead of client reporting. One in-house design partner is included in the beta to test this (E1).

**Markets:** Nigeria and Europe first, matching the PRD's performance targets and the founders' networks. Pricing for each is in section 6.

---

## 4. Positioning against the competition

**One line:** *Greenlit is the QA record your clients can trust: every fix retested, every result backed by evidence, every release signed off.*

**What Greenlit replaces:** test-plan spreadsheets, Word release reports, screenshot folders and chat threads used as evidence.
**What Greenlit works with:** Jira (and later GitHub and Figma). It never becomes an issue tracker (PRD "Never" list).

### The competitive field

| Tool | Price (USD, per user a month, annual) | Strong at | Where it leaves a gap for Greenlit |
| --- | --- | --- | --- |
| Excel / Google Sheets + Word | Already paid for | Flexible, everyone knows it | No links between requirement, test, evidence and bug; reports by hand; nothing flags an unretested fix |
| TestRail | $22 Essentials, $38 to $39 Professional, $78 Enterprise | Mature test-case management; AI test generation since 2025 | Version control and audit features sit in the $78 Enterprise tier; no separate QA-verification status; built for in-house teams |
| Qase | Free (up to 4 users), $35 Teams (5-seat minimum), $10 collaborator seats | Modern UI, free tier, AI drafting (credit-based) | Same test-case-management framing; reports are dashboards, not signed client documents |
| Xray / Zephyr (Jira apps) | About $7 per **Jira** user (11 to 100 users) | Lives inside Jira; cheap per head | Billed on every Jira user, not just testers; tied to one Jira site, so awkward for agencies working across many clients' Jiras |
| PractiTest | About $47 to $54, 5-seat minimum | End-to-end QA management, strong reporting | Expensive for small agencies; enterprise sales motion |
| Testmo | Block pricing, from about $59 a month for 5 users | Unified manual and automated results | Results-focused; no verification gate or client sign-off |

Prices are from public pricing pages and third-party reviews (see Sources); several sources disagree, so treat them as approximate.

### Why we do not fight on test-case management

The PRD listed "incumbents add AI test generation" as a risk. That has already happened: TestRail shipped it in 2025 and Qase sells it on credits. Competing on "AI writes your test cases" puts Greenlit against tools with years of features and large sales teams.

Greenlit competes on what they do not do:

1. **Two statuses per defect.** The tracker owns the ticket; Greenlit owns QA verification. "Fixed but not retested" and "Closed after a failed retest" are flagged, never hidden (FR-DEF-01 to 05).
2. **The QA Inbox.** One list per person of everything open, with escalation at 48 and 96 hours (FR-INB-01 to 04).
3. **Evidence or it did not happen.** A run cannot be completed while failed results lack evidence (FR-RUN-05); retests need evidence both ways.
4. **A client-ready, signed release report** with a read-only link that shows the signed version (FR-RPT-01 to 04).
5. **Built for many clients.** One organisation per client or one agency organisation with walled-off projects, with isolation enforced in the database.

The AI drafting (PRD to test plan, screenshots to test ideas, old reports to defects) is the reason a team can *switch* in an afternoon, not the reason they stay.

---

## 5. Jira and Excel: what we replace and what we connect to

**Excel and Word: replace, and make switching easy.**

- Today a team can bring in work by uploading a PRD or typing. Most target teams already have hundreds of test cases in a spreadsheet, and there is no import for them.
- **Proposed new task:** CSV and Excel import of existing test cases and requirements, with column mapping and a preview. This is different from the phase 2 "CSV and JSON *result* import" (E7), which brings in automated run results. Without it, the first hour in Greenlit is retyping, and the switch stalls.
- Old Word and PDF QA reports already have an import path (M7-04, M7-05) that turns them into defects with evidence.
- The release report and its PDF export replace the Word report.

**Jira: connect, never replace.**

| Stage | What happens | Source |
| --- | --- | --- |
| v1 (now) | No sync. Greenlit holds the tracker status itself; developers can mark a fix ready in Greenlit for free | FR-DEF-02 |
| Phase 2, first | Read-only Jira sync: tickets and status flow in; Greenlit flags disagreements | E7, DATA §7 |
| Phase 2, later | Two-way sync, with an explicit "Reopen in tracker" action | FR-DEF-03 |
| Never | Boards, sprints, developer task management | PRD non-goals |

**Pitch line for teams on Jira:** "Keep Jira for the developers. Greenlit tells you which of those tickets were actually verified."

**Risk:** without Jira sync, teams type defects twice (PRD risk table). Ask about it in every customer conversation (section 7); if most design partners say it blocks them, move read-only sync ahead of other beta work.

---

## 6. Business model and pricing

### Principles

1. **Charge the people who write QA work; everyone else is free.** QA engineers, QA leads and admins take a paid seat. Developers, client stakeholders and viewers never do. That removes the main objection to Jira apps (paying for every Jira user) and lets every client and developer see Greenlit.
2. **Never put the accountability features behind a paywall.** The verification gate, the Inbox, the audit log and data export are on every plan, including free. They are the product; restricting them would make the free plan untrustworthy.
3. **Charge for scale and for client-facing polish:** more client projects, branded reports, client co-sign, more AI and storage.
4. **AI is metered with credits.** The app already meters it: a credit is 1,000 model tokens, each organisation has a monthly allowance (2,000 by default), and the cost of every AI call is logged (`api/apps/ai/usage.py`, `api/config/settings/base.py`).

### Proposed plans

| | **Solo** | **Team** | **Agency** |
| --- | --- | --- | --- |
| For | Freelancers, trying it out | One QA team, one product line | Agencies and multi-client teams |
| Price (USD, per QA seat a month) | Free | $19 annual · $23 monthly | $29 annual · $35 monthly |
| Price (Nigeria, per QA seat a month) | Free | ₦12,000 annual | ₦18,000 annual |
| QA seats | 1 | Up to 15 | Unlimited |
| Developers, clients, viewers | Up to 5 | Unlimited, free | Unlimited, free |
| Projects | 2 | 5 | Unlimited client projects |
| AI credits a month (per organisation) | 300 | 1,000 per QA seat | 1,500 per QA seat |
| Evidence storage | 2 GB | 10 GB (PRD starter) | 50 GB + 10 GB per seat |
| Verification gate, Inbox, audit log, export | Yes | Yes | Yes |
| Release report and share link | Yes, with a small "Signed off in Greenlit" footer | Yes | Yes, with the agency's own brand |
| Client co-sign on a release | No | No | Yes |
| Digest and reminders | Yes | Yes | Yes, plus per-client digests |
| Support | Email | Email | Priority, with an onboarding call |

All prices and limits are *proposed*. Every number here comes before any customer has paid, and the design partners' answers (section 7) should change them.

**Why these numbers**

- **Below the incumbents, above Jira apps.** Team at $19 is about half of TestRail Professional ($38 to $39) and Qase Teams ($35). A five-tester agency pays $95 a month on Team or $145 on Agency, against about $195 on TestRail and $175 on Qase, and its developers and clients are free.
- **Per QA seat, not per project.** Agencies asked about per-client pricing (PRD open question). Per-project pricing punishes the agencies we most want, the ones with many small clients. Instead, the project limit on Team is the natural moment to move to Agency.
- **Nigeria:** prices in naira through a local payment provider (Paystack or Flutterwave), at roughly 45% of the dollar price, annual by default. Dollar card payments often fail with Nigerian banks, and naira prices remove the exchange-rate worry. Review the naira prices every six months.
- **Annual first:** annual plans are shown first, at about two months free, which helps cash flow and cuts monthly churn.

### Where people meet an upgrade (paywall moments)

Each prompt appears only after the person has used the thing it relates to, and always has a clear "Not now".

| Moment | Plan change | What the screen says |
| --- | --- | --- |
| Creating a 3rd project on Solo | Solo → Team | "Solo covers 2 projects. Team covers 5, with your whole QA team." Options: upgrade, or archive a project |
| Inviting a 2nd QA engineer on Solo | Solo → Team | Shows that developers and clients can still be invited free |
| Creating a 6th project on Team | Team → Agency | "Agency gives every client their own project, with your brand on their reports." |
| Sharing a release report with a client | Team → Agency (soft) | Preview of the report with the agency's own logo; sharing still works on Team |
| AI credits at 80% and 100% | Buy a credit pack or move up a plan | Already built: email at 80%, drafting pauses at 100% and nothing else stops (`test_at_the_allowance_new_ai_work_stops_and_nothing_else_does`) |
| Storage at 90% | Larger plan | Shows which projects use the most |

**What we will not do:** block a retest, a sign-off or an export behind a paywall; hide the close button; fake countdowns; lock someone out of their own data when a plan lapses (it becomes read-only, and export always works).

### Add-ons (*proposed*)

- **AI credit packs:** 5,000 credits for $15. Price set once real cost per credit is measured from the logged costs.
- **Extra storage:** 50 GB for $10 a month.

### Unit economics (*assumption*; measure before launch)

| Item | Estimate | How we will measure it |
| --- | --- | --- |
| AI cost per credit (1,000 tokens) | Depends on the provider chosen (decision D-008) | `ai_call.cost_usd` divided by tokens, during beta |
| Credits to turn one 20-page PRD into a reviewed plan | 50 to 150 | Logged per generation |
| Storage and hosting per active QA seat | Under $2 a month | Hosting bill divided by seats, during beta |
| Target gross margin | Above 75% | Revenue minus AI, storage and hosting |

**Rule:** a plan's AI allowance must cost us less than 25% of that plan's price. If measured costs break this, cut the allowance before raising the price.

### What one customer is worth (*proposed* targets)

An average Agency customer with 4 QA seats on annual billing pays $1,392 a year. A Team customer with 3 seats pays $684. If the average customer stays three years, a customer is worth roughly $2,000 to $4,000, which caps what we can spend to win one (aim to spend under a third of that).

---

## 7. Validation plan: talk to customers before spending on launch

This is task P0-01 (interviews) and P0-05 (the gate), which are still open. The aim is facts about what QA teams *already do*, not opinions about Greenlit.

### What we need to learn

| Question (PRD §11 and this proposal) | What would count as an answer |
| --- | --- |
| Do other QA teams lose track of retests and evidence? | Specific recent stories: "last month a fix shipped without a retest because…" |
| How long does a client release report take today? | Hours per release, named tools, who does it |
| At agencies, who retests fixes: the agency or the client? | Answers from at least 5 agencies |
| What retest window do teams actually work to? | Times from real recent releases, not "we try to do it quickly" |
| Is read-only Jira sync enough? | How defects move between them and Jira today, and who types what |
| What do they pay now, and who signs off spending? | Named tools, amounts, the budget holder |
| Would they pay without the AI features? | Whether their worst problem is drafting tests or closing the loop |

### Conversation rules (the Mom Test)

1. **Talk about their work, not Greenlit.** Do not show or describe Greenlit until the last five minutes, if at all.
2. **Ask about the past, not the future.** "Tell me about the last release" beats "Would you use a tool that…".
3. **Listen.** They should talk 80% of the time.
4. **Deflect compliments** ("That sounds great!") back to facts: "What do you do about that today?"
5. **End every conversation with an ask** (below). A friendly "keep me posted" is a no.

### Interview script (30 minutes)

**Opening:** "I'm trying to learn how QA teams handle releases, especially across several clients. Can you walk me through how your last release went?"

**Their recent past**
- Walk me through the last release you tested, from getting the requirements to telling someone it was ready.
- Where did the test cases live? Where did the screenshots and evidence go?
- When did a developer last mark something fixed? What happened next? How did you know it was retested?
- Tell me about the last time a bug reached production that you had already found. What happened?
- How did you report the last release to the client or your manager? How long did that take? Who read it?

**Tools and money**
- What tools do you use for test cases and bugs today? What else have you tried? Why did you stop?
- What do you pay for them? Who approved that spend?
- How do defects get from your notes into the client's Jira? Who types them?

**Their priorities**
- Of everything you've described, what costs you most: time, client trust, or bugs that ship?
- Who else should I talk to about this?

**Only if it fits, at the end:** a 2-minute look at the Inbox and the release report, then: "What would stop you using something like this on your next release?"

### The ask: commitment ladder

| Level | Ask | What it proves |
| --- | --- | --- |
| Time | A 20-minute follow-up to show a prototype on their own last release | Real interest |
| Reputation | An intro to another QA lead or agency owner; permission to use their (anonymised) old report in the AI test set (P0-02) | They'd vouch for the problem |
| Money | A design-partner agreement with a paid commitment after the free beta (section 8) | They will pay |

### Where to find 20 conversations

- The founders' own networks and past clients: list 30 names this week.
- QA agencies in Lagos, Abuja, Nairobi and Europe found on LinkedIn, Clutch and agency directories: a short note asking to learn from their experience, no pitch.
- QA communities: Ministry of Testing (forums and local meetups), Nigerian tech community groups, QA groups on LinkedIn. Take part and help first; ask second.
- Freelance QA engineers on Upwork and Toptal profiles who list several clients.
- Every conversation ends with "Who else should I talk to?".

### Keeping score

A shared sheet with one row per conversation: who, date, role, team size, number of clients, tools, what they pay, recent stories (facts only, in their words), what we interpret, commitment given, and which of our beliefs it changes. Review together every week and update three beliefs: the problem, the customer, the plan.

### The gate (*proposed* thresholds)

| After 15 to 20 conversations | Decision |
| --- | --- |
| 8 or more describe a specific recent unretested fix or escaped bug, **and** 3 or more agree to be paying design partners | Go: run the beta as planned |
| The problem is confirmed but few will commit | Change the segment (try in-house teams) or the offer, and talk to 10 more |
| Fewer than 5 have recent, specific stories | Stop and re-plan; do not launch (PRD release plan rule) |

**Timeline (*proposed*):** 26 November to 9 January: 20 conversations. Week of 12 January: gate decision.

---

## 8. Launch plan

### Is v1 ready to launch? (simple, lovable, complete)

The test: one clear job, done so well people would choose it, with no obvious holes.

| Check | Today | What it needs |
| --- | --- | --- |
| **Simple:** one job | Yes: close the QA loop for a release | Keep phase 2 features out of the beta pitch |
| **Lovable:** people would choose it | Unknown until design partners use it | Customer-zero release (M10-01); beta feedback |
| **Complete:** no holes in that job | Not yet | The release report (M8-04, M8-05) is the agency's main reason to buy and is not built; spreadsheet import (section 5) is the switching ramp; billing (F4) does not exist |

**Do not add features beyond these three before the beta.** Everything else in phase 2 waits for what design partners ask for.

### Phases

| Phase | When (*proposed*) | What happens | Exit when |
| --- | --- | --- | --- |
| 0. Validate | Now to mid-January 2027 | 20 conversations; AI test set (P0-02); clickable mock-ups (P0-03) | Gate in section 7 passed |
| 1. Customer zero | December 2026 to January 2027 | Greenlit's own release run end to end through Greenlit (M10-01); finish release report and import | Beta gate M10-01 to M10-06 met |
| 2. Design partners | February to April 2027 | 3 to 5 partners: at least one agency, one in-house team, one in Nigeria, one in Europe (E1). Data processing agreement signed first | 3 partners have each run a real release and want to keep going |
| 3. Private beta | April to May 2027 | Invite-only, from a waitlist, in batches of 5 to 10 organisations; read-only Jira sync if partners need it (E7) | Paid conversions from the waitlist; reminder action rate at least 40% |
| 4. General launch | June 2027 | Public pricing page and self-serve sign-up (F4); security page (F5); announcement | Self-serve sign-ups converting to paid |

### The design-partner offer

- **Free** for the beta (three months), with full Agency features and hands-on onboarding.
- **In return:** run at least one real release in Greenlit, a 30-minute call every two weeks, honest feedback, and permission to write up the result as a case study if it goes well.
- **The paid commitment:** a letter of intent to continue at 50% off the Agency price for the first year ("founding partner" price), cancellable if Greenlit does not do what it promised. A partner who will not sign this is a signal, not a failure (section 7).

### Channels

**Owned (build these first; everything else should lead back here)**
- A waitlist and short newsletter for QA leads: one practical piece every two weeks, for example "How we stopped closing tickets after failed retests" or real (anonymised) release numbers from customer zero.
- Free downloads that solve a small piece of the problem now: a release sign-off checklist, a client release-report template, a retest-tracking spreadsheet. Each one ends with "or let Greenlit do this for you".
- The product itself: every shared release report carries "Signed off in Greenlit" on Solo and Team. **This is the main growth loop:** agencies send reports to clients, clients see Greenlit, some of their in-house teams sign up.

**Borrowed (other people's audiences)**
- Talks and posts in QA communities (Ministry of Testing meetups and articles, Nigerian tech meetups and events).
- Guest spots on QA and testing podcasts and newsletters, with customer-zero numbers as the story.
- Agency partners: once design partners succeed, a referral offer (for example a month free per referred paying organisation).

**Rented (social platforms)**
- LinkedIn, where QA leads and agency owners already are: founder posts on real QA failures and what fixed them, linking to the newsletter.
- Product Hunt and similar sites only at general launch, prepared in advance; expect a short spike, so capture sign-ups to the newsletter.

### General launch checklist

**Before:** pricing page live and tested in USD and naira; self-serve sign-up and billing (F4); onboarding with a sample project and a "your first release" guide (E2); comparison pages (Greenlit vs spreadsheets, vs TestRail, vs Xray and Zephyr); at least two design-partner case studies; security page (F5); analytics on sign-up, first plan approved, first retest, first sign-off.

**On the day:** email to the waitlist and newsletter; LinkedIn posts from both founders; community posts; founders answering every comment all day; in-app banner for beta users.

**After:** onboarding emails for new sign-ups; follow up with everyone who engaged; announce every later feature (Jira sync, Figma import) as its own launch moment.

---

## 9. Metrics and 12-month targets

**Product (from the PRD):** verified coverage (North Star), retest lag under 2 working days, zero escaped closures per release, time to first plan under 1 hour, reminder action rate at least 40%, reopen rate under 5%. Tracked during the beta (E5, M6-09).

**Business (*proposed* targets)**

| By | Target |
| --- | --- |
| Mid-January 2027 | 20 conversations held and written up; gate decision made |
| End of February 2027 | 5 design partners signed (letters of intent) |
| End of April 2027 | 3 partners have each run a real release; first paid conversion |
| June 2027 | General launch; waitlist of 300 QA leads |
| November 2027 | 30 paying organisations, about 120 paid QA seats, about $3,000 monthly recurring revenue; AI cost under 25% of revenue per plan; monthly paid churn under 3% |

**Activation (the moment a team "gets it"):** a new organisation approves its first test plan and records its first retest with evidence within 7 days. Measure the share of sign-ups that get there; that number decides most onboarding work.

---

## 10. Risks and open questions

| Risk | What it would cause | What we do |
| --- | --- | --- |
| The pain is weaker than we think | Nobody switches from spreadsheets | The gate in section 7, before launch spending |
| Incumbents copy the verification gate | Our difference shrinks | Move fast on agency features (multi-client, branded reports, client co-sign) that in-house tools neglect; build trust with partners |
| AI drafting is no longer a difference | AI alone does not sell | Lead with accountability; AI is the switching ramp |
| Prices too high for Nigerian agencies | Slow sales in our home market | Naira pricing; test the price with design partners before launch |
| Prices too low to be taken seriously in Europe | Lower revenue, "cheap tool" image | Test both price points with European partners |
| No Jira sync means typing defects twice | Low adoption | Ask in every conversation; bring read-only sync forward if partners need it |
| Two-step sign-in is friction for agency owners | Drop-off at sign-up | Keep it (it protects client data) but explain why at the moment it appears |
| AI costs grow faster than revenue | Losses per customer | Credits already metered and capped; the 25% rule in section 6 |
| A small team spread too thin | Slow launch | Do the three "complete" items only before beta; everything else waits for partner requests |

**Open questions to answer in conversations:** who retests at agencies; the real retest window; Jira needs; what teams pay now; whether they would pay without AI; whether "Greenlit" is free as a name and domain in Nigeria and key markets.

---

## 11. What we're asking for

**From advisors**
- Introductions to 5 QA agency owners or QA leads each, for the validation conversations.
- A critical read of the pricing and the gate thresholds.

**From investors**
- *To be set by the founders:* the amount, and what it pays for. The plan above needs roughly 12 months of one full-time engineer plus the founders, hosting, AI and the beta. What investors get: a product mostly built (milestones M0 to M6 done), a tested security base (database-enforced tenant isolation), and a clear gate with numbers before launch spending.

**From design partners**
- Run your next real release in Greenlit, free for three months, with our help.
- Thirty minutes every two weeks to tell us what works and what does not.
- If it works, a founding-partner price of 50% off for the first year.

---

## Appendix A. Proposed changes to the build plan

For the founders to accept or reject; nothing here changes TASKS.md until they do.

| Proposal | Why | Fits where |
| --- | --- | --- |
| CSV and Excel import of existing test cases and requirements | Teams cannot switch without it | Before the beta, alongside M7 |
| Plans, limits and billing (USD and naira) | No way to charge yet | E8 and F4; limits partly exist (AI allowance) |
| Branded release reports and client co-sign | Agency plan's main reasons to upgrade | After M8-04 and M8-05 |
| "Signed off in Greenlit" footer on shared reports for Solo and Team | Main growth loop | With M8-08 share links |
| Activation tracking (first plan approved, first retest with evidence) | Measures whether onboarding works | With E5 metrics |

## Appendix B. Design-partner one-pager

**Greenlit founding design partners, 2027**

Greenlit is the QA record that shows what was tested, fixed and verified before a release ships, with a signed report your clients can trust. It works beside your Jira, not instead of it.

**You get:** three months free with every feature; hands-on setup, including bringing in your existing test cases and old reports; a direct line to the founders; a say in what we build next.

**We ask:** run one real release in Greenlit; a 30-minute call every two weeks; honest feedback; a case study if it goes well.

**After the beta:** 50% off the Agency plan for your first year.

---

## Sources

Checked 25 to 26 November 2026. Third-party figures differ from each other; confirm on vendors' own pages before quoting them externally.

- TestRail: [TestRail pricing](https://www.testrail.com/pricing/); [PractiTest on TestRail pricing](https://www.practitest.com/testrail-pricing/); [QA Sphere](https://qasphere.com/blog/testrail-pricing/); [TestRail AI test generation](https://www.testrail.com/blog/testrail-9-5/); [TestRail 10.5](https://www.testrail.com/blog/testrail-10-5/)
- Qase: [Kualitee review](https://www.kualitee.com/review/qase-review/); [PractiTest on Qase pricing](https://www.practitest.com/resource-center/blog/qase-pricing/); [AnyGen](https://www.anygen.io/showcase/qase-pricing/index.html); [Autonoma](https://getautonoma.com/blog/qase-pricing)
- Xray and Zephyr: [aqua cloud Xray review](https://aqua-cloud.io/xray-review-2026-features-pricing/); [Sanplex Xray vs Zephyr](https://www.sanplex.com/blog/xray-vs-zephyr); [Tuskr](https://tuskr.app/article/jira-test-management-tools); [getbestest](https://getbestest.com/blog/best-jira-test-management-tools/)
- PractiTest: [Katalon vs PractiTest](https://katalon.com/resources-center/blog/katalon-vs-practitest); [aqua cloud PractiTest review](https://aqua-cloud.io/practitest-review-2026-features-pricing-verdict/)
- Testmo: [G2 Testmo pricing](https://www.g2.com/products/testmo/pricing); [Kualitee Testmo review](https://www.kualitee.com/review/testmo-review/)
- Nigeria pricing and payments: [Guardian on Zoho naira pricing](https://guardian.ng/?p=2560262); [Dodo Payments on naira](https://dodopayments.com/currency/ngn); [Subscriptions in Africa](https://dominuskelvin.pages.dev/blog/subscriptions-might-kill-your-saas)
- Greenlit's own facts: [PRD v2](../../Greenlit%20PRD%20v2.md), [TASKS.md](../../TASKS.md), [LAUNCH-TASKS.md](../../LAUNCH-TASKS.md), `api/apps/ai/usage.py`, `api/config/settings/base.py`
