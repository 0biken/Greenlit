"""
mix.py — Greenlit Dark Tech Keynote soundtrack, foley & voiceover mixer.
Driven by events.json + lines.json + voices/*.wav (Kokoro TTS 24 kHz).

Mix rules (dark-keynote/STYLE.md §7 & TECHNIQUE.md §4):
  - Two sound families: scattered detuned disorder (0–6.5s) -> digital zero pause -> unified 120 BPM order.
  - Voiceover compressed cleanly and balanced ~10 dB above music.
  - Music ducks -8 dB and foley ducks -4 dB under voice with smooth 120ms attack / 260ms release.
"""

import json
import math
import os
import sys
import numpy as np
import soundfile as sf
from scipy.signal import resample_poly

SR = 48000


def add_stereo(buf, mono, at_s, gain=1.0, pan=0.0):
    i0 = int(round(at_s * SR))
    n = len(mono)
    if i0 >= len(buf) or i0 + n <= 0:
        return
    src_start = max(0, -i0)
    dst_start = max(0, i0)
    length = min(n - src_start, len(buf) - dst_start)
    if length <= 0:
        return
    seg = mono[src_start:src_start + length] * gain
    gl = math.cos((pan + 1.0) * math.pi * 0.25)
    gr = math.sin((pan + 1.0) * math.pi * 0.25)
    buf[dst_start:dst_start + length, 0] += seg * gl
    buf[dst_start:dst_start + length, 1] += seg * gr


def synth_mallet(freq, dur=0.8, decay=6.5, bright=0.25):
    n = int(SR * dur)
    t = np.arange(n, dtype=np.float64) / SR
    env = np.minimum(1.0, t / 0.003) * np.exp(-decay * t)
    sig = (
        np.sin(2 * np.pi * freq * t)
        + bright * np.sin(2 * np.pi * freq * 2.0 * t) * np.exp(-decay * 1.4 * t)
        + (bright * 0.35) * np.sin(2 * np.pi * freq * 3.98 * t) * np.exp(-decay * 2.8 * t)
    )
    return sig * env


def synth_click(freq=950.0, decay=95.0, dur=0.05):
    n = int(SR * dur)
    t = np.arange(n, dtype=np.float64) / SR
    env = np.exp(-decay * t)
    return env * (0.7 * np.sin(2 * np.pi * freq * t) + 0.3 * np.sin(2 * np.pi * freq * 2.4 * t))


def synth_thump(f0=140.0, f1=44.0, dur=0.22, decay=20.0):
    n = int(SR * dur)
    t = np.arange(n, dtype=np.float64) / SR
    env = np.minimum(1.0, t / 0.002) * np.exp(-decay * t)
    phase = 2 * np.pi * (f1 * t + (f0 - f1) * (1.0 - np.exp(-16.0 * t)) / 16.0)
    return env * np.sin(phase)


def synth_shimmer(dur=1.4, base_freq=587.33):
    n = int(SR * dur)
    t = np.arange(n, dtype=np.float64) / SR
    env = np.sin(np.pi * np.clip(t / dur, 0, 1)) ** 1.6
    sig = (
        0.5 * np.sin(2 * np.pi * base_freq * t)
        + 0.35 * np.sin(2 * np.pi * base_freq * 1.5 * t)
        + 0.25 * np.sin(2 * np.pi * base_freq * 2.0 * t)
    )
    return sig * env * 0.35


def compress_voice(x, thresh=0.18, ratio=3.5):
    """Smooth RMS-style dynamic compression for crisp keynote narration."""
    peak = np.max(np.abs(x)) + 1e-9
    y = x / peak * 0.85
    mag = np.abs(y)
    over = np.maximum(0.0, mag - thresh)
    gain = np.where(mag > thresh, (thresh + over / ratio) / (mag + 1e-9), 1.0)
    y = y * gain
    # Normalise voice RMS to ~0.18 (strong, clear broadcast presence)
    rms = np.sqrt(np.mean(y ** 2) + 1e-9)
    return np.clip(y * (0.18 / rms), -0.92, 0.92)


def build_duck_envelope(n_samples, windows, duck_db, atk_s=0.10, rel_s=0.24):
    """Return a gain multiplier array (1.0 normally, 10^(duck_db/20) during voice)."""
    target = 10.0 ** (duck_db / 20.0)
    mask = np.zeros(n_samples, dtype=np.float64)
    atk = int(atk_s * SR)
    rel = int(rel_s * SR)
    for t0, t1 in windows:
        i0 = max(0, int(t0 * SR) - atk)
        i1 = min(n_samples, int(t1 * SR) + rel)
        s0 = max(0, int(t0 * SR))
        s1 = min(n_samples, int(t1 * SR))
        if s0 > i0:
            mask[i0:s0] = np.maximum(mask[i0:s0], np.linspace(0.0, 1.0, s0 - i0))
        mask[s0:s1] = 1.0
        if i1 > s1:
            mask[s1:i1] = np.maximum(mask[s1:i1], np.linspace(1.0, 0.0, i1 - s1))
    return 1.0 - mask * (1.0 - target)


def main():
    events_path = sys.argv[1]
    out_wav = sys.argv[2]
    here = os.path.dirname(os.path.abspath(events_path))
    data = json.load(open(events_path, encoding="utf-8"))
    dur = float(data.get("dur", 42.0))
    events = data.get("ev", [])
    n_samples = int(SR * dur)

    music = np.zeros((n_samples, 2), dtype=np.float64)
    foley = np.zeros((n_samples, 2), dtype=np.float64)
    voice = np.zeros((n_samples, 2), dtype=np.float64)
    rng = np.random.default_rng(2026)

    # 1. Restless disorder pulse (0.0 – 6.48s)
    t_cur = 0.25
    step = 0
    while t_cur < 6.45:
        sub = 0.25 if t_cur < 3.5 else 0.125
        freq = 146.83 if (step % 4 == 0) else 220.0 * (1.0 + (rng.random() - 0.5) * 0.04)
        add_stereo(music, synth_mallet(freq, dur=0.22, decay=14.0, bright=0.4), t_cur, gain=0.14, pan=(rng.random() - 0.5) * 0.5)
        t_cur += sub
        step += 1

    # 2. Unified 120 BPM keynote process (10.50 – 36.2s)
    beat = 0.50
    pattern = [146.83, 220.0, 293.66, 329.63, 440.0, 329.63, 293.66, 220.0]
    t_cur = 10.50
    step = 0
    while t_cur < 36.2:
        if t_cur >= 34.5 and (step % 2 == 1):
            t_cur += beat * 0.5
            step += 1
            continue
        gain = 0.05 if (29.5 <= t_cur < 30.25) else 0.13
        freq = pattern[step % len(pattern)]
        pan = -0.22 if (step % 2 == 0) else 0.22
        add_stereo(music, synth_mallet(freq, dur=0.65, decay=6.0, bright=0.22), t_cur, gain=gain, pan=pan)
        if step % 4 == 0 and t_cur < 34.5:
            add_stereo(music, synth_thump(95.0, 55.0, dur=0.18, decay=18.0), t_cur, gain=0.16, pan=0.0)
        t_cur += beat * 0.5
        step += 1

    # 3. Event-locked foley from film.js
    for e in events:
        et = float(e["t"])
        tp = e["type"]
        if tp == "spawn" and et < 6.45:
            detune = 2.0 ** ((rng.random() - 0.5) * 0.08)
            base = 1150.0 if e.get("red") else 780.0
            add_stereo(foley, synth_click(base * detune, decay=70.0), et, gain=0.14, pan=float(e.get("pan", 0.0)))
        elif tp == "focal_land":
            add_stereo(foley, synth_thump(150.0, 52.0), et, gain=0.25)
        elif tp == "click_press":
            add_stereo(foley, synth_thump(130.0, 46.0, dur=0.28, decay=14.0), et, gain=0.42)
            add_stereo(foley, synth_click(1320.0, decay=80.0), et, gain=0.22)
            add_stereo(music, synth_shimmer(1.1, 440.0), et + 0.12, gain=0.26)
        elif tp == "streams_start":
            for k, f in enumerate([293.66, 329.63, 440.0, 587.33, 659.25]):
                add_stereo(music, synth_mallet(f, dur=0.5, decay=8.0, bright=0.35), et + k * 0.14, gain=0.13, pan=-0.3 + k * 0.15)
        elif tp in ("key_j", "key_k"):
            f = 1040.0 if tp == "key_j" else 1240.0
            add_stereo(foley, synth_click(f, decay=110.0), et, gain=0.20)
        elif tp == "expand_gate":
            add_stereo(music, synth_shimmer(0.7, 329.63), et - 0.15, gain=0.18)
        elif tp == "step_tick":
            add_stereo(foley, synth_click(920.0, decay=95.0), et, gain=0.16)
        elif tp == "policy_lock":
            add_stereo(foley, synth_thump(165.0, 62.0, dur=0.18, decay=24.0), et, gain=0.32)
            add_stereo(foley, synth_click(620.0, decay=80.0), et, gain=0.18)
        elif tp == "evidence_drop":
            add_stereo(foley, synth_click(1180.0, decay=90.0), et, gain=0.20)
            add_stereo(music, synth_mallet(440.0, dur=0.45, decay=7.5), et, gain=0.15)
        elif tp == "verified_chime":
            add_stereo(music, synth_mallet(440.0, dur=1.2, decay=3.5, bright=0.3), et, gain=0.24, pan=-0.12)
            add_stereo(music, synth_mallet(587.33, dur=1.4, decay=3.0, bright=0.3), et + 0.09, gain=0.26, pan=0.12)
        elif tp == "light_sweep":
            add_stereo(music, synth_shimmer(1.5, 587.33), et - 0.15, gain=0.30)
        elif tp == "digit_lock":
            add_stereo(foley, synth_click(1420.0, decay=120.0), et, gain=0.22)
        elif tp == "number_chord":
            for f, p in [(146.83, -0.2), (220.0, 0.2), (293.66, -0.1), (369.99, 0.1), (587.33, 0.0)]:
                add_stereo(music, synth_mallet(f, dur=2.2, decay=2.0, bright=0.25), et, gain=0.16, pan=p)
        elif tp == "signoff_stamp":
            add_stereo(foley, synth_thump(135.0, 50.0, dur=0.22, decay=20.0), et, gain=0.28)
        elif tp == "putaway":
            for k in range(4):
                add_stereo(foley, synth_click(980.0 - k * 90.0, decay=100.0), et + k * 0.25, gain=0.16)
        elif tp == "crt_off":
            add_stereo(foley, synth_thump(220.0, 42.0, dur=0.26, decay=18.0), et, gain=0.26)
        elif tp == "tick_reveal":
            add_stereo(music, synth_shimmer(1.2, 587.33), et, gain=0.24)
            for f, p in [(146.83, -0.25), (220.0, 0.25), (293.66, -0.12), (369.99, 0.12), (659.25, 0.0)]:
                add_stereo(music, synth_mallet(f, dur=4.8, decay=0.95, bright=0.22), et, gain=0.18, pan=p)
        elif tp == "demo_badge":
            add_stereo(foley, synth_click(1260.0, decay=105.0), et, gain=0.16)

    # 4. Enforce digital-zero silence on music + foley during The Freeze (6.50s – 9.98s)
    music[int(6.50 * SR):int(9.98 * SR), :] = 0.0
    foley[int(6.50 * SR):int(9.98 * SR), :] = 0.0

    # 5. Mix Kokoro voiceover lines (if voices/ exists) with -8 dB music duck & -4 dB foley duck
    lines_path = os.path.join(here, "lines.json")
    voices_dir = os.path.join(here, "voices")
    voice_windows = []
    if os.path.exists(lines_path) and os.path.isdir(voices_dir):
        lines = json.load(open(lines_path, encoding="utf-8"))
        for L in lines:
            wav_p = os.path.join(voices_dir, f"{L['id']}.wav")
            if not os.path.exists(wav_p):
                continue
            v_sig, v_sr = sf.read(wav_p, dtype="float64")
            if v_sig.ndim > 1:
                v_sig = v_sig.mean(axis=1)
            if v_sr != SR:
                g = math.gcd(SR, v_sr)
                v_sig = resample_poly(v_sig, SR // g, v_sr // g)
            v_sig = compress_voice(v_sig)
            t0 = float(L["t"])
            t1 = t0 + len(v_sig) / SR
            voice_windows.append((t0, t1))
            add_stereo(voice, v_sig, t0, gain=1.65, pan=0.0)
        print(f"Mixed {len(voice_windows)} voiceover lines from {voices_dir}")

    m_duck = build_duck_envelope(n_samples, voice_windows, duck_db=-8.0)
    f_duck = build_duck_envelope(n_samples, voice_windows, duck_db=-4.0)

    # Scale music slightly down when voiceover is present so narrator sits ~10 dB above bed
    bed_scale = 0.72 if voice_windows else 1.0
    buf = (music * bed_scale) * m_duck[:, None] + foley * f_duck[:, None] + voice

    # Soft-clip headroom before mux.sh two-pass loudnorm (-14 LUFS)
    buf = np.tanh(buf * 0.92) * 0.88
    os.makedirs(os.path.dirname(os.path.abspath(out_wav)), exist_ok=True)
    sf.write(out_wav, buf, SR, subtype="PCM_16")
    print(f"Wrote {out_wav} ({dur:.1f}s, {SR} Hz stereo)")


if __name__ == "__main__":
    main()
