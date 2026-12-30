# Beta page: one release, taken apart

Status: **approved by the owner on 2026-12-29**, with one change: no new form fields. Based on `origin/main` at `b4d0a18` and the live page on 2026-12-29.

## Why

`/beta` describes the product before the visitor has recognised a problem. The new page walks from the problem to the invitation as one story, and ends with applications we can judge.

**Goals:** a stranger can say what Greenlit does within 5 seconds; every claim is true of the product today; every number has a source we have opened; the form tells us who to invite.

**Not in scope:** rebuilding the landing page at `/`, the onboarding flow, new product features.

**It has failed if** it is pretty but slow, traps the scroll, or claims something a tester finds missing.

## What the audit found

| Finding | Evidence | Severity |
| --- | --- | --- |
| No problem, cost or alternatives | The hero goes straight to "We are opening a private beta" | Critical |
| 16 features listed as text, no product shown | That section is 2,289 of 6,458 px on a phone. The page has four stock photographs and no screenshot | Critical |
| No apply button for a long stretch on phones | Buttons at 392 px and 3,974 px, with nothing between | High |
| The form does not qualify people | No role, bottleneck or "do you have a release to bring?" | High |
| Text waits for JavaScript | The HTML body is an empty `#root` plus a five-line `<noscript>` | High |
| Nothing says what is unfinished, or how AI uses a PRD | Not on the page. The Gemini terms (D-008) are still unconfirmed | High |

**Already good, keep it:** the form's errors, focus handling, "keeps what you typed" and spam trap, all with end-to-end tests; no sideways scroll at 375 px; privacy wording beside the form.

Not tested: a real submission on the live site, because it would create a record. Load time was not judged: this laptop's connection was too slow for a fair number.

## Positioning

**Do not claim "we compare your PRD with your screens".** Greenlit does not do it: the screenshot job sends only the images, never the requirements (`api/apps/screens/jobs.py`). Others already sell close versions: BrowserStack's generator takes PRDs, Figma files and screenshots and looks for untested areas; Testsigma sells coverage-gap detection.

**Do not claim to be the only tool** linking requirements, tests and evidence. Katalon has traceability and release readiness. TestRail generates cases from requirements.

**Say this instead:** AI made building fast. Checking, retesting and deciding still belong to people, and that work gets lost between tools. Greenlit keeps one release's proof together and names the person who signed it off. This is a position, not a claim that nobody else does it.

First audience: small product teams and agencies that ship often without a large QA team.

## The numbers

| Figure | Checked against | Use |
| --- | --- | --- |
| 65% of the code respondents commit is generated or significantly assisted by AI | Sonar's own post, Nov 2026; 1,026 developers and engineering managers | **Yes, section 2** |
| 39% completely agree they always check AI code before committing it (48% a year earlier) | Same | **Yes, section 2** |
| 76% say they generate AI code faster than they can verify it | Same | **Yes, section 2** |
| 58% of teams say rapid releases lead to defects reaching production | TestRail 4th edition PDF, page 9; 2,751 responses, page 62 | **Yes, section 4** |
| 33% name end-to-end testing across integrated systems as a top challenge (23% in 2023) | Same PDF, page 55 | Reserve |
| 24.7% report a rework rate of 16–32% (DORA 2025) | Secondary sources agree; the report itself would not open | Not until someone checks page 21 |
| "24% lack time", "20% lack QA staff" (TestRail) | Not found in the PDF's text. The nearest figure, 80% lacking time, covers only the 7% who are dissatisfied | **No** |
| 11% at optimised QA maturity (Katalon) | Search summary of Katalon's page only | No: adds nothing |
| $2.41tn (CISQ), $59.5bn (NIST 2002) | Not re-checked | **No:** too broad, too old |

Sonar and TestRail both sell in this market and their figures are self-reported. The page says "in a survey by Sonar" beside the number, with a link.

## The AI and human metric

1. **Industry, on the page:** 65% AI-assisted, 39% always checked. This is the hook.
2. **Greenlit's own build, not on the page yet.** From git, 2026-10-06 to 2026-12-29:
   - 92 of 163 commits (56%) are labelled as AI work: 84 Claude, 8 Codex.
   - 73% of the Python, TypeScript and CSS lines added came in those commits.
   - 58 commits carry no label, so the true AI share may be higher. 13 more came from Railway's tooling.
   - 44 of 61 merges were made from people's accounts, 17 from tool accounts. Git does not show how closely anyone reviewed them.

   Publishing "built with AI, checked by people" needs a review record we do not have. Start one: label every AI commit, and name a human reviewer on each pull request.
3. **Per customer, later:** the share of AI drafts accepted, edited and rejected. The AI spec already asks for this. It would be the strongest proof on the page once real teams have used it.

## Approaches

| | What it is | Trade-off |
| --- | --- | --- |
| A. Copy only | New story and form in today's layout | Quickest and safest. No story mode |
| **B. One object, one pinned scene (recommended)** | The landing page's glass record sheets become the thread: whole, taken apart, put back with a sign-off. Everything else is real product UI and type | Story mode with one heavy asset, loaded late. Reuses `heroScene.ts` |
| C. Eight animated chapters | A pinned scene per chapter, as the chat proposed | Longest build, heaviest on phones, and buries the form |

The chat advised against Three.js, but you invoked the 3D skills. B fits both: `three` is already installed and in use, and there is one scene, not a 3D website.

## The page

Seven sections. "Apply for the beta" is the only main action, and it stays in the header after the hero.

**1. Hero**
> # Software ships faster than teams can check it.
> Greenlit takes one release from requirement to a named sign-off, and shows what still needs a test, a retest or a decision.
> **[Apply for the beta]**
> Private beta, by invitation.

Visual: the assembled stack of record sheets.

**2. The shift**
> ## AI writes more of the code. Fewer people always check it.
> **65%** of the code developers commit is now written or heavily assisted by AI.
> **39%** say they always check it before committing. A year ago it was 48%.
> 76% say they produce AI code faster than they can verify it.
> *Sonar developer survey, November 2026. 1,026 developers and engineering managers.*

Visual: two bars, 65 and 39, on one scale.

**3. Today** (the pinned scene)
> ## Every release leaves a trail. It ends up in six places.
> **The requirement** is in a document. It changed last week.
> **The test** is in a spreadsheet. It covers the old version.
> **The bug** is in a tracker, marked fixed.
> **The retest** is in somebody's head.
> **The evidence** is a screenshot in a chat.
> **The decision** was a thumbs-up.

Visual: the stack comes apart, one sheet per line. The retest sheet is an empty outline.

**4. The cost**
> ## The bug is the cheap part.
> Find it again. Reproduce it. Fix it. Retest it. Ship again. None of that was in the plan.
> **58%** of teams say rapid releases let defects slip into production.
> *TestRail, Software Testing & Quality Report, 4th edition. 2,751 responses.*

Visual: a one-line release timeline with five unplanned steps pushed in.

**5. Greenlit**
> ## One release. One record. One name on the decision.
> **Draft from your PRD.** Greenlit proposes requirements and test cases. You approve them.
> **Nothing closes quietly.** A fix is not done until it is retested, with evidence.
> **Someone signs.** Who approved the release, when, and why, kept as it was.

Visual: the stack closes and the tick draws once, then three real screens: draft review, QA Inbox, sign-off. Screens use the app's sample data. Below them, the comparison:

| I want to… | Spreadsheet | Jira | Test management tool | Greenlit |
| --- | --- | --- | --- | --- |
| Track work and bugs | By hand | ✓ | Varies | Bugs, yes. Not a project tracker |
| Link tests to requirements | By hand | With add-ons | ✓ | ✓ |
| Run automated browser tests | – | With add-ons | Varies | **Not today** |
| See fixes nobody has retested | By hand | With setup | Varies | ✓ |
| Keep a named release sign-off | By hand | With setup | Some plans | ✓ |

> Keep Jira and your test scripts. Greenlit holds the proof.

Every competitor cell must be checked against vendor documentation, with the date recorded, before this table ships. If one cannot be, its row goes.

**6. The beta, honestly**
> ## What works, and what doesn't yet.
> **Works now:** requirements and cases drafted from a PRD · runs, defects and retests with evidence · readiness, named sign-off and a shareable report
> **Not yet:** Jira, Figma and GitHub connections · running automated tests · AI drafts need your review, and we are still measuring how good they are
> **You get:** early access, a direct line to the people building it, and a say in what comes next.

One line on what happens to an uploaded PRD goes here. **It cannot be written until the Gemini terms are confirmed (D-008).**

**7. Apply**
> ## Bring one real release.
> Tell us how you test today. If the beta fits, we email you an invitation.

| Field | Type | Status |
| --- | --- | --- |
| Name, work email, company | Text | Exists |
| Your team | Agency, in-house, something else | Exists |
| Your role | Founder, product, engineering, QA, other | **New** |
| What slows your releases most? | Writing tests, retesting fixes, knowing what is covered, getting sign-off, other | **New** |
| Do you have a release to test in the next month? | Yes, not yet | **New** |
| How do you test a release today? | Text, optional | Exists |

After sending, keep today's confirmation. Add "within N working days" only once someone commits to N.

## Motion

Desktop, 1024 px and wider, about three screens of scroll for section 3:

| Scroll through section 3 | Stack | Words |
| --- | --- | --- |
| 0–10% | Whole | Heading |
| 10–75% | One sheet leaves every 11% | The matching line reaches full strength |
| 75–90% | Holds apart, labels on, retest outline empty | All six lines readable |
| 90–100% | Holds; the page moves on | – |

In section 5 the sheets close over 900 ms, once, and the tick draws. Nothing else on the page moves with the scroll.

- Native scroll throughout: CSS `position: sticky`, never a hijacked wheel.
- **Phones:** no pinning and no WebGL. The six lines stack, each beside a still drawing of its sheet.
- **Reduced motion, no WebGL or a failed load:** the same stills. All words are always in the page.
- 3D budget: one canvas, pixel ratio capped at 2, under 50 draw calls, no shadow maps, drawn only when on screen and changing, loaded after the hero text.

## Libraries

| Library | Decision |
| --- | --- |
| `three` | **Use.** Installed. Extend `heroScene.ts` with a progress value from 0 to 1 |
| GSAP + ScrollTrigger | **Add**, for the section 3 timeline only, loaded with the scene. Free, including for commercial use |
| Playwright | **Use.** Installed, with beta tests to extend |
| Lenis | No. Smooth scrolling fights native scroll and adds nothing here |
| Motion for React | No. It overlaps GSAP and the existing CSS tokens |
| React Hook Form + Zod | No. The present form is small and tested; swapping it adds risk for no gain |
| PostHog | **Not now.** The cookies page promises no analytics cookies. Start with applications by source and a cookie-free page counter; PostHog needs consent wording and a vendor-list entry first |

## Build order

1. **Story, form and static HTML.** Sections 1 to 7 with still visuals. Three form fields: model, migration, serializer, Admin Portal columns, `pnpm gen:api`. Pre-render the words into the page at build. This can ship alone.
2. **Real screens.** Capture the three product views from sample data at desktop and phone sizes.
3. **The scene.** Exploding stack, labels, GSAP timeline, stills for phones.
4. **Checks.** Playwright at 1440, 1024, 768, 390 and 320; axe; keyboard; reduced motion; JavaScript off; CSP; a real application sent end to end on the live site with the owner's agreement.

**Done when** all of those pass, the words are readable with JavaScript off, the main content paints within 2.5 s on a mid-range phone profile, and every number links to its source.

## Changes made while building

- **Form:** unchanged, at the owner's request. The three "New" fields and their API work are dropped.
- **Comparison table:** replaced by a plain list of what each kind of tool is good for. The claims about what Jira and test management tools lack could not be confirmed from their documentation.
- **Static HTML:** the whole story is written into `beta.html` inside `<noscript>`, for crawlers and people without JavaScript. The page itself still waits for the app to start before it paints.
- **Stock photographs:** three stay, at the owner's request, in a new "who it is for" section. They show the kind of team; nothing calls the people in them users or customers. Real product screens carry the proof.

- **Top bar:** one floating glass bar with section links and a theme button, shared with the home page.
- **"AI drafts you can trust unread":** removed from the "Not yet" list at the owner's request. The page still says that people approve every draft.

## Decisions for the owner

1. **Approach B**, and this copy.
2. **7 January.** The current plan says open beta, but new organisations are invite-only and none of the beta gate (M10) is ticked. This draft says "Private beta, by invitation". Recommendation: open *applications* on 7 January, not the product.
3. **Gemini terms (D-008)**, before the page asks anyone for a real PRD.

## Sources

- [Sonar, State of Code developer survey 2027](https://www.sonarsource.com/blog/state-of-code-developer-survey-report-2027/)
- [TestRail, Software Testing & Quality Report, 4th edition](https://content.testrail.com/hubfs/Downloadables/Fourth-Edition-Software-Testing-and-Quality-Report.pdf)
- [DORA 2025](https://dora.dev/research/2025/dora-report/), and [Solidafy's table of its figures](https://www.solidafy.com/docs/engineering-delivery/performance-levels)
- [BrowserStack test case generator](https://www.browserstack.com/blog/introducing-the-test-case-generator-agent-create-test-cases-in-minutes/), [Testsigma coverage gaps](https://testsigma.com/coverage-gap-detection), [Katalon True Platform](https://docs.katalon.com/katalon-platform/about-katalon-true-platform), [TestRail AI cases](https://www.testrail.com/blog/ai-test-case-generation/)
- [GSAP licence](https://gsap.com/community/standard-license/)
