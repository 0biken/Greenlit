"""Write subtitles.srt from the keynote toast captions + closing voiceover line."""
import sys

SUBS = [
    (0.85,  5.80, "Fixes get marked Done. Retests get skipped."),
    (7.10,  9.80, "A closed ticket is not proof."),
    (11.45, 17.60, "QA Inbox surfaces every unretested fix, failed retest and stale test."),
    (19.05, 25.80, "Developers cannot verify their own fixes. Every pass needs evidence."),
    (26.85, 29.30, "Release readiness, unambiguous."),
    (32.05, 34.40, "Signed off with an immutable audit trail."),
    (37.65, 41.80, "Greenlit. Interactive demo launching soon. Ship with proof."),
]


def fmt(s):
    h = int(s // 3600)
    m = int((s % 3600) // 60)
    sec = int(s % 60)
    ms = int(round((s - int(s)) * 1000))
    return f"{h:02d}:{m:02d}:{sec:02d},{ms:03d}"


out = sys.argv[1] if len(sys.argv) > 1 else "subtitles.srt"
lines = []
for i, (t0, t1, txt) in enumerate(SUBS, 1):
    lines.append(f"{i}\n{fmt(t0)} --> {fmt(t1)}\n{txt}\n")
with open(out, "w", encoding="utf-8") as f:
    f.write("\n".join(lines))
print(f"Wrote {out} ({len(SUBS)} cues)")
