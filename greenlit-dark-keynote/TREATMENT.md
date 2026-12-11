# Greenlit — Dark Tech Keynote Treatment
**"Every release, proved."** (42.0 s · 1920×1080 · 24 fps · 120 BPM)

---

## 1. Three Candidate Structures (and Choice)

1. **Candidate A — Split-Screen Race:** Left side runs a traditional Jira + Slack + Docs release (drowning in pings and missed retests); right side runs Greenlit and finishes clean in half the time.
   - *Why not:* Split screens shrink UI typography by half on mobile LinkedIn/X feeds and dilute the single-focal-point keynote feel.
2. **Candidate B — Countdown Checklist:** Start at 5 release blockers and tick down 5 → 4 → 3 → 2 → 1 → 0 → Shipped.
   - *Why not:* Repetitive rhythm; doesn't naturally highlight the three distinct Greenlit surfaces (QA Inbox, Fixer-Cannot-Verify gate, Release Dashboard) or the dramatic shift from chaos to order.
3. **Candidate C — Storm → Freeze → Three-Flow Cascade → Lone Number → Put-Away (CHOSEN):** Open inside a 2.5D storm of "Closed in Jira" tickets and missing screenshots; slam into a digital-zero **Freeze** on `BUG-1042`; click once to expand into Greenlit's three signature flows (**QA Inbox** → **Fixer-Cannot-Verify Gate** → **Release Dashboard**); hit a lone giant **`100%`** screen; then dismantle the UI beat-by-beat into the luminous `#52D274` Greenlit tick and **"Interactive demo launching soon."**
   - *Why chosen:* Gives every product flow full-frame keynote breathing room, uses `dark-keynote`'s strongest native moves (accumulation, freeze, type streams, light reveal, glyph-noise number, put-away), and lands on an unforgettable demo-launch hook.

---

## 2. Logline & Arc
- **Logline:** When a "Closed in Jira" release ticket hides missing retest proof, Greenlit freezes the chaos and snaps requirements, tests, fixer-blind verification, and release sign-off into one unambiguous record — interactive demo launching soon.
- **Setup (`0.0–6.5s`):** Release-day disorder: Slack pings, Jira tickets marked Done, unindexed screenshots, and red blocker counts piling up in 2.5D space.
- **Turn (`6.5–10.5s`):** **Freeze** at digital zero silence on `BUG-1042 · Marked Done · No retest evidence`. A single luminous `#52D274` cursor clicks, expanding the card into Greenlit.
- **Resolution (`10.5–42.0s`):** Three crisp flows execute on the 48 px snap grid (QA Inbox triage → Fixer-Cannot-Verify gate with `EV-0310` SHA-256 proof → Release Dashboard light sweep + lone `100%` number + Audited Sign-Off), then put away cleanly into the **Greenlit✓** demo launch reveal.

---

## 3. Benchmark (Grammar Only)
- **Reference 1:** Modern developer-tool launch films (high-contrast dark stage, 1 px grids, keyboard-driven UI snaps, one luminous accent).
  - *Learn:* Generous negative space, fast-out-with-settle easing, treating a single keyboard press or status flip as a dramatic event.
  - *Don't take:* Copycat UI chrome, purple gradients, or generic SaaS buzzwords.
- **Reference 2:** Precision kinetic hardware/software keynotes (light sweeps, a lone giant figure on black, digital-zero silence before the turn).
  - *Learn:* Contrast between dense disorder and stark empty space; holding a single number with zero caption clutter.
  - *Don't take:* Physical glass hardware renders or OS traffic-light window controls.

---

## 4. Visual System & Colour Logic
- **Stage:** Near-black `#080A0D` with upper-centre cool lift (`#101622`), subtle off-centre cool glow (`rgba(72,115,190,0.06)`), 52% corner vignette, 48 px hairline grid (white 3%, every 4th line 6%). Zero grain.
- **Surfaces:** 3 cool-neutral dark tiers (`#11151E`, `#171C28`, `#1F2736`), 1 px white-8% border, 1 px inner top highlight.
- **One Brand Accent:** Luminous **Greenlit Tick `#52D274`** (with soft glow `rgba(82,210,116,0.28)`) — reserved strictly for the protagonist cursor/tick, verified state, the giant `100%` figure, and the demo-launch badge.
- **Problem Colour:** `#E5484D` (red) — appears **only** in Shots 1–2 while disorder exists; never returns after `10.5s`.
- **Typography:** `Inter` (UI, headlines, bottom-centre toast captions), `Inter Tight 600` (giant `100%` at `-4.5%` tracking), `JetBrains Mono` (IDs, timestamps, status labels).

---

## 5. Shot List & Camera Grammar

| Shot | Time | Duration | Framing & Angle | Camera Move | Transition Out | Why |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **01 · Disorder** | `0.0–6.5s` | `6.5s` | Medium → Wide 2.5D stack, slight Dutch wobble (`±1.8°`) | Continuous log pull-back + rapid half-second insert spawns | Hard freeze on Beat 13 (`6.5s`) | Shows release-day QA chaos accumulating faster than humans can track. |
| **02 · The Freeze** | `6.5–10.5s` | `4.0s` | Tight close-up on `BUG-1042` card, dead-level | Slow push-in through frozen frame | UI expand from clicked card (`10.35s`) | Stops time at digital zero so the exact flaw (*Done ≠ Verified*) lands. |
| **03 · QA Inbox** | `10.5–18.5s` | `8.0s` | Full-frame plan over 48 px grid | Whip pull-out (1 beat) → subtle lateral settle | Selected row `BUG-1042` expands to fill frame (`18.35s`) | Proves chaos snaps into one keyboard-navigable triage cockpit (`j`/`k`). |
| **04 · Verify Gate** | `18.5–26.5s` | `8.0s` | Medium-close 2.5D tilted card (`rotY ≈ 10° → 0°`) | Log dive-in → locked presentation on Verified snap | Card collapses into Release Dashboard header (`26.35s`) | Makes **Fixer-Cannot-Verify** + SHA-256 evidence viscerally concrete. |
| **05 · Dashboard & 100%** | `26.5–34.5s` | `8.0s` | Wide dashboard → lone extreme-scale number → signed-off card | Near-locked frame while soft light sweeps → whip cut to `100%` → expand to sign-off | Put-away collapse beat-by-beat (`34.5s`) | Pairs flagship Release Dashboard with the lone giant `100%` keynote peak. |
| **06 · Demo Launch** | `34.5–42.0s` | `7.5s` | Centered hero on empty dark grid | Locked frame; panels retract until only the glowing tick + wordmark remain | Hold to `42.0s` | Clean, confident keynote closer announcing the upcoming interactive demo. |

---

## 6. Second-by-Second Beat Sheet & 120 BPM Cue Map
*(120 BPM = 0.50 s per beat, 2.00 s per 4/4 bar · 21 bars total = 42.0 s)*

- **Bar 1–3 (`0.0–6.0s`):** Generated accumulation — 18+ chaotic cards (Slack messages, *"BUG-1042 marked Done"*, `screenshot_final_v3.png`, red warnings) spawn accelerating from 1/beat to 4/beat. Toast (`0.8–5.6s`): *"Fixes get marked Done. Retests get skipped."*
- **Bar 4 (`6.0–6.5s`):** Final burst peaks; at `6.50s` **FREEZE** — motion halts, all audio cuts to digital zero.
- **Bar 4–5 (`6.5–10.5s`):** Camera pushes slowly into `BUG-1042 · Marked Done in Jira · No retest evidence`. Toast (`7.0–9.8s`): *"A closed ticket is not proof."* At `10.00s` (first sound after silence): luminous `#52D274` cursor clicks `BUG-1042`; card expands into Shot 3.
- **Bar 6–9 (`10.5–18.5s`):** **Flow 1 — QA Inbox.** Curved type-streams route items into 3 crisp groups: *Unretested fixes* (`BUG-1042 · 4d`), *Failed retests* (`BUG-1031`), *Stale tests* (`TC-0021 · 42d`). Keyboard keycap `J` / `K` taps step the `#52D274` focus bar cleanly down the inbox. Toast (`11.2–17.6s`): *"QA Inbox surfaces every unretested fix, failed retest and stale test."*
- **Bar 10–13 (`18.5–26.5s`):** **Flow 2 — Fixer-Cannot-Verify Gate.** `BUG-1042` expands with 2.5D tilt.
  - `19.2s`: Developer row (`Marked Fixed · 14:18 UTC`) attempts self-verify → crisp lock snaps: `Fixer cannot verify own fix`.
  - `21.8s`: QA Engineer attaches `EV-0310` (`SHA-256 · ClamAV clean`).
  - `23.5s`: Status snaps to luminous **`Verified`** (`#52D274`).
  - Toast (`19.0–25.8s`): *"Developers cannot verify their own fixes. Every pass needs evidence."*
- **Bar 14–17 (`26.5–34.5s`):** **Flow 3 — Release Dashboard & Giant Number.**
  - `26.5–29.5s`: Soft cool light band sweeps left-to-right across the **Release Dashboard** (`v2.4.1 · Hube Checkout`, requirement matrix, blocker count `0`). Toast (`27.0–29.4s`): *"Release readiness, unambiguous."*
  - `29.5–31.8s`: Hard UI collapse to black — **`100%`** scrambles from glyph noise in giant `Inter Tight 600` (`#52D274`), locking digit-by-digit on sixteenth notes. **No caption over the number.**
  - `31.8–34.5s`: Expands into **Audited Release Report** (`Ready to ship · Signed off by S. Okafor · 11 Dec 2026`).
- **Bar 18–21 (`34.5–42.0s`):** **Put-Away & Demo Launch.**
  - `34.5–36.5s`: Dashboard panels retract one per beat (4 beats) into the centre point.
  - `36.5–37.8s`: The luminous `#52D274` **Greenlit Tick** strokes cleanly into place beside the reversed white `greenlit` wordmark.
  - `37.8–42.0s`: Pill badge appears below: **`Interactive demo launching soon`** + sub-line **`Ship with proof.`** Hold cleanly to `42.0s`.

---

## 7. Sound Design Table (120 BPM · −14 LUFS · No Voiceover)

| Section | Time | Ambience | Foley | Music State |
| :--- | :--- | :--- | :--- | :--- |
| **01 · Disorder** | `0.0–6.5s` | Subtle low room hum (`−48 dB`) | Scattered detuned notification pings, glass clatter, paper/window pops (random pan) | Tense restless pulse dividing from 8ths to 16ths |
| **02 · Freeze** | `6.5–10.5s` | **Digital zero (`6.5–9.95s`)** | None until `10.00s`: single centred felt mallet + low sine click | **Digital zero** → J-cut shimmer into Shot 3 at `10.25s` |
| **03 · QA Inbox** | `10.5–18.5s` | Clean dark room (`−54 dB`) | In-key stream whooshes + crisp low-profile `j`/`k` key ticks | Additive 120 BPM marimba + sub-sine pulse in D minor/F major |
| **04 · Verify Gate** | `18.5–26.5s` | Clean dark room | Mechanical policy-lock thump (`19.8s`), evidence drop click (`21.8s`), harmonic two-note verified chime (`23.5s`) | Focused rhythmic pulse + vibraphone harmonic layer |
| **05 · Dashboard & 100%** | `26.5–34.5s` | Clean dark room | Soft light-sweep shimmer (`26.8s`), 16th-note digit-grain ticks (`29.5–30.2s`), sign-off stamp (`32.2s`) | Swells into clean chord on `100%` lock (`30.2s`) |
| **06 · Demo Launch** | `34.5–42.0s` | Clean dark room → silence | 4 crisp put-away ticks (`34.5–36.0s`), luminous tick stroke shimmer (`36.6s`) | Subtractive wind-down → warm Dmaj9 chord ringing cleanly to `42.0s` |

---

## 8. Subtitle & Title Design
- **Toast Captions:** Bottom-centre dark translucent pill (`rgba(16,20,28,0.88)`, `1px solid rgba(255,255,255,0.12)`, `Inter 500 32px`, small `#52D274` dot), rise+fade in `0.16s`, held ≥ 2.4s, never overlapping product UI, and **absent** on the giant `100%` screen and the final logo end-card.
- **Exported `.srt`:** `greenlit-dark-keynote/subtitles.srt` synced identically to every toast window.
