"""
Generate a clean, understated 35-second soundtrack + tactile foley WAV
for Greenlit's "Nothing ships without a record" motion film.

Pure Python stdlib (math, struct, wave) — zero third-party dependencies.
Output: greenlit-intro-film/audio.wav (48 kHz, 16-bit stereo).
"""

import math
import os
import struct
import wave

SAMPLE_RATE = 48000
DURATION = 35.0
NUM_SAMPLES = int(SAMPLE_RATE * DURATION)


def add_tone(buf_l, buf_r, start_s, dur_s, freq, amp, decay=6.0, pan=0.0, harmonics=(1.0, 0.25, 0.08)):
    """Soft felt-piano / muted marimba style harmonic pluck."""
    i0 = int(start_s * SAMPLE_RATE)
    n = int(dur_s * SAMPLE_RATE)
    g_l = math.cos((pan + 1.0) * math.pi * 0.25)
    g_r = math.sin((pan + 1.0) * math.pi * 0.25)
    for k in range(n):
        idx = i0 + k
        if idx < 0 or idx >= NUM_SAMPLES:
            continue
        t = k / SAMPLE_RATE
        # Smooth 4ms attack to prevent clicks
        env = min(1.0, t / 0.004) * math.exp(-decay * t)
        val = 0.0
        for h_idx, h_amp in enumerate(harmonics, start=1):
            val += h_amp * math.sin(2.0 * math.pi * freq * h_idx * t)
        s = amp * env * val
        buf_l[idx] += s * g_l
        buf_r[idx] += s * g_r


def add_click(buf_l, buf_r, start_s, amp=0.14, freq=900.0, decay=85.0):
    """Crisp mechanical ledger/pen click."""
    i0 = int(start_s * SAMPLE_RATE)
    n = int(0.06 * SAMPLE_RATE)
    for k in range(n):
        idx = i0 + k
        if idx < 0 or idx >= NUM_SAMPLES:
            continue
        t = k / SAMPLE_RATE
        env = math.exp(-decay * t)
        s = amp * env * (0.7 * math.sin(2.0 * math.pi * freq * t) + 0.3 * math.sin(2.0 * math.pi * (freq * 2.3) * t))
        buf_l[idx] += s
        buf_r[idx] += s


def add_stamp(buf_l, buf_r, start_s, amp=0.26):
    """Low, authoritative audit stamp thud."""
    i0 = int(start_s * SAMPLE_RATE)
    n = int(0.18 * SAMPLE_RATE)
    for k in range(n):
        idx = i0 + k
        if idx < 0 or idx >= NUM_SAMPLES:
            continue
        t = k / SAMPLE_RATE
        env = min(1.0, t / 0.002) * math.exp(-26.0 * t)
        f = 135.0 * math.exp(-14.0 * t) + 52.0
        s = amp * env * math.sin(2.0 * math.pi * f * t)
        buf_l[idx] += s
        buf_r[idx] += s


def main():
    buf_l = [0.0] * NUM_SAMPLES
    buf_r = [0.0] * NUM_SAMPLES

    # 1. Understated 88 BPM warm pulse (D minor / F major editorial feel — calm, exact)
    # Notes (Hz): D3=146.83, A3=220.00, C4=261.63, D4=293.66, E4=329.63, F4=349.23, A4=440.00
    beat = 60.0 / 88.0  # ~0.6818s
    pattern = [146.83, 220.00, 293.66, 220.00, 174.61, 220.00, 261.63, 220.00]
    t = 0.25
    step = 0
    while t < 31.2:
        freq = pattern[step % len(pattern)]
        fade_in = min(1.0, t / 1.5)
        fade_out = 1.0 if t < 29.5 else max(0.0, (31.2 - t) / 1.7)
        amp = 0.075 * fade_in * fade_out
        pan = -0.18 if (step % 2 == 0) else 0.18
        add_tone(buf_l, buf_r, t, 0.9, freq, amp, decay=4.2, pan=pan, harmonics=(1.0, 0.18, 0.04))
        t += beat
        step += 1

    # 2. Synchronised tactile foley cues (matching index.html beat timings)
    # Beat 01: hairline draw, Jira close click, "No retest evidence" stamp
    add_click(buf_l, buf_r, 0.20, amp=0.10, freq=780.0)
    add_click(buf_l, buf_r, 1.85, amp=0.16, freq=1050.0)
    add_stamp(buf_l, buf_r, 2.60, amp=0.28)

    # Beat 02: 3 QA Inbox rows landing
    for ts, f in [(7.20, 820.0), (7.62, 740.0), (8.04, 680.0)]:
        add_click(buf_l, buf_r, ts, amp=0.13, freq=f)

    # Beat 03: 5 traceability chain nodes lighting up (ascending pentatonic clarity)
    chain_notes = [293.66, 329.63, 392.00, 440.00, 523.25]
    for idx, freq in enumerate(chain_notes):
        ts = 14.35 + idx * 0.52
        add_click(buf_l, buf_r, ts, amp=0.11, freq=950.0 + idx * 80.0)
        add_tone(buf_l, buf_r, ts, 0.75, freq, 0.085, decay=5.5, pan=-0.3 + idx * 0.15)

    # Beat 04: Fixer-cannot-verify gate & Verified snap
    add_click(buf_l, buf_r, 21.65, amp=0.12, freq=820.0)
    add_stamp(buf_l, buf_r, 22.55, amp=0.22)  # Policy lock
    add_click(buf_l, buf_r, 23.70, amp=0.14, freq=1120.0)  # Evidence attached
    # Clean Verified two-note chime (A4 -> D5)
    add_tone(buf_l, buf_r, 25.00, 1.2, 440.00, 0.11, decay=3.8, pan=-0.1)
    add_tone(buf_l, buf_r, 25.12, 1.4, 587.33, 0.12, decay=3.4, pan=0.1)

    # Beat 05A: Release 2.4.1 Ready + Sign-off stamp
    add_tone(buf_l, buf_r, 28.75, 1.6, 587.33, 0.11, decay=3.0)
    add_stamp(buf_l, buf_r, 29.10, amp=0.24)

    # Beat 05B: End card — warm major resolution chord as Greenlit tick strokes in (32.15s)
    # D major 9 voicing: D3, A3, D4, F#4, E5
    chord = [(146.83, 0.11, -0.2), (220.00, 0.10, 0.2), (293.66, 0.11, -0.1), (369.99, 0.10, 0.1), (659.25, 0.06, 0.0)]
    for freq, amp, pan in chord:
        add_tone(buf_l, buf_r, 32.15, 2.8, freq, amp, decay=1.45, pan=pan, harmonics=(1.0, 0.22, 0.06))
    add_click(buf_l, buf_r, 32.15, amp=0.12, freq=1280.0, decay=70.0)

    # Soft-clip & write 16-bit stereo WAV
    out_path = os.path.join(os.path.dirname(os.path.abspath(__file__)), "audio.wav")
    with wave.open(out_path, "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(SAMPLE_RATE)
        frames = bytearray(NUM_SAMPLES * 4)
        for i in range(NUM_SAMPLES):
            sl = math.tanh(buf_l[i]) * 0.92
            sr = math.tanh(buf_r[i]) * 0.92
            struct.pack_into("<hh", frames, i * 4, int(sl * 32767), int(sr * 32767))
        wf.writeframes(frames)

    print(f"Generated {out_path} ({DURATION:.1f}s, {SAMPLE_RATE} Hz stereo)")


if __name__ == "__main__":
    main()
