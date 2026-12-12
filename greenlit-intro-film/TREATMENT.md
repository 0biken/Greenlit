# Greenlit — "What Greenlit Is" (35s Social Motion Film)

## 1. Essence & Format
- **Title:** Nothing ships without a record
- **Runtime:** `35.0s` (2,100 frames @ 60 fps; also supports 30 fps)
- **Aspect Ratio:** `16:9` (`1920 × 1080`)
- **Primary Channels:** LinkedIn, X/Twitter, landing page embed, CEO/CTO follow-up link
- **Aesthetic:** **Greenlit Editorial Audit Ledger** — tactile warm paper (`#F2EFE4`), crisp dark ink (`#161812`), a 1/6th-width left margin separated by a 1 px `#CBC8B5` hairline, hand-drawn 16 px status marks, zero drop shadows, and **Tick green (`#22A049`) held back until the final verified sign-off**.
- **Voice Rules:** Sentence case. British spelling. Exact IDs, numbers and dates. Level tone without drama. Zero exclamation marks, zero emoji.

---

## 2. Visual System (From `Greenlit_Brand_Guidelines_2.html`)
- **Surfaces:** Paper `#F2EFE4` (62%), Sheet `#FAF8F0` (elevated card/report), Paper 2 `#E8E4D3` (ID tags), Ink `#161812` (28% — text, primary pills, Verified badge).
- **Lines:** Rule `#CBC8B5` (1 px hairlines), Rule Soft `#DDDACA`. Corners `3px`.
- **Status Marks (16 px grid, 1.7 px round stroke, paired with label):**
  - `Hold` (`#8A5F00` / `#F5E8C6`): horizontal dash — *Needs retest*
  - `Fail` (`#A82B16` / `#F4DDD5`): cross — *Retest failed*
  - `Stale` (`#565950` / `#E6E3D5`): dashed square — *Stale · 42d*
  - `Verified` (`#161812` fill, `#F2EFE4` text, `#52D274` inner tick): circled tick — *Verified*
- **Hero Green:** Tick `#22A049` (6%) — **strictly absent in Beats 01–03**, hinted only inside the Ink Verified badge in Beat 04, and unleashed for the first time in Beat 05 when Release `2.4.1` is signed off and the Greenlit tick strokes into place.
- **Typography:**
  - Display / Headlines: `Newsreader` Medium 500 (italic 400 on one key word at a time)
  - UI & Body: `IBM Plex Sans` 400 / 500 / 600
  - IDs & Metadata: `IBM Plex Mono` 400 / 500

---

## 3. Motion Grammar
- **Physical referent:** An auditor's pen on heavy ledger paper and a mechanical date stamp — **never** bouncy, never floaty, never neon SaaS gradients.
- **Easing:** Fast, decisive cubic-out (`cubic-bezier(0.22, 1, 0.36, 1)`) for arrivals (220–360 ms); hard, crisp snaps (120 ms) for status flips and stamps; steady linear/ease-in-out strokes for 1 px hairline draws and the final hand-drawn tick.
- **Readability on Muted Autoplay:** Every beat holds for at least 1.8–2.5 s after its typography settles so a scrolling executive can read every word comfortably with sound off.

---

## 4. Beat-by-Beat Breakdown

### Beat 01 — The Problem (`0.0s – 6.2s`)
- **Margin:** `01` / `THE GAP` draws in on the left of the 1 px vertical hairline.
- **Visual:** A single tracker row settles across the ledger:
  - `BUG-1042` · *Payment times out on card checkout* · status badge flips from `Open` → `Closed in Jira`.
  - At `2.4s`, a quiet, exact stamp lands beneath it: `No retest evidence.`
- **Headline (`Newsreader`):** `A closed ticket is not proof.` (*proof* in italic).
- **Palette:** Paper + Ink only. Zero green.

### Beat 02 — Silent Slips (`6.2s – 13.4s`)
- **Margin:** `02` / `QA INBOX`.
- **Visual:** Three realistic ledger rows stagger in cleanly with their status marks pinned in the left margin:
  1. Hold dash (amber) | `BUG-1042` · *Payment times out on card checkout* · `Needs retest · 4d`
  2. Fail cross (red) | `BUG-1031` · *Cart total ignores discount code* · `Retest failed`
  3. Stale dashed box (graphite) | `TC-0021` · *Guest user completes checkout* · `Stale · 42d`
- **Headline (`Newsreader`):** `Jira tracks tickets.` / Sub-line: `Docs and screenshots drift. Silent slips reach production.`

### Beat 03 — The Immutable Chain (`13.4s – 21.0s`)
- **Margin:** `03` / `THE RECORD`.
- **Visual:** The rows clear; a crisp 1 px horizontal ledger line draws from left to right, connecting five mono ID nodes in sequence:
  - `REQ-102` (*Guest checkout*) → `TC-0042` (*Versioned test case*) → `RUN-019` (*Execution*) → `EV-0310` (*SHA-256 proof*) → `BUG-1042` (*Defect*)
- **Headline (`Newsreader`):** `One linked QA record.` / Sub-line: `Requirements, tests, evidence and defects — traceable from PRD to release.`

### Beat 04 — Fixer-Cannot-Verify Gate (`21.0s – 28.0s`)
- **Margin:** `04` / `VERIFICATION`.
- **Visual:** Close-up on `BUG-1042` inside a crisp Sheet card:
  - Step 1 (`21.5s`): `Developer marked Fixed` → attempting self-verify triggers a quiet, level inline rule: `Fixer cannot verify own fix.`
  - Step 2 (`23.6s`): `QA Engineer` attaches `EV-0310` (`SHA-256 · ClamAV clean`).
  - Step 3 (`25.2s`): Status chip snaps to Ink **`Verified`** (circled tick with `#52D274` tick inside).
  - Bottom bar: Release `2.4.1` readiness bar smoothly fills from `82%` → `100%` (`18 / 18 requirements verified with evidence`).
- **Headline (`Newsreader`):** `Verified by QA, backed by evidence.`

### Beat 05 — Release Sign-Off & Reveal (`28.0s – 35.0s`)
- **Margin:** `05` / `SIGN-OFF` (fades out gracefully at `31.0s` for the centered end-card).
- **Visual:**
  - `28.0s – 30.8s`: Release `2.4.1` card flips from `Not ready yet` to **`Ready`**; sign-off line stamps `Signed off by · S. Okafor · 11 Dec 2026`.
  - `31.0s – 35.0s`: Clean Paper `#F2EFE4` end-card.
    - Headline: `Nothing ships without a record.` (*record* in italic).
    - Official `greenlit` Newsreader wordmark settles; then — **for the first time in the film** — the hand-drawn **Tick `#22A049`** strokes cleanly into place.
    - Footer line in `Tick deep` `#15692C`: `Ship with proof.`

---

## 5. Audio Design (Synthesised, Understated)
- **No voiceover** — designed for instant legibility on muted social feeds, with tactile sound design when unmuted:
  - Soft warm low-mid pulse (88 BPM, muted felt-piano / sub-marimba tone) that stays gentle and never fights the visuals.
  - Crisp mechanical/paper foley hits synchronised to: hairline draw (`0.2s`), Jira close click (`1.8s`), stamp thud (`2.4s`), 3 inbox row ticks (`6.8s, 7.2s, 7.6s`), 5 chain node clicks (`14.2s–16.6s`), gate lock tone (`22.4s`), verified chime (`25.2s`), sign-off stamp (`29.0s`), and a clean warm major-third resolution chord as the Greenlit tick completes (`32.2s`).
