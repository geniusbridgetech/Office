# GBT Office sound set: original, synthesized (soft marimba / glass-bell tones). No samples from anywhere.
import math, struct, wave, random, sys, os
SR = 44100
OUT = sys.argv[1]
random.seed(7)

def note(freq, start, dur, amp=0.5, kind='marimba'):
    """One struck note as a list of (offset_samples, samples)."""
    n = int(dur * SR)
    s = []
    if kind == 'marimba':   # warm wooden bar: fundamental + 4th harmonic, fast decay
        partials = [(1, 1.0, 9.0), (3.98, 0.28, 22.0), (9.9, 0.05, 40.0)]
    elif kind == 'bell':    # soft glass bell: inharmonic, slower decay
        partials = [(1, 1.0, 5.0), (2.76, 0.32, 9.0), (5.4, 0.12, 16.0), (8.9, 0.04, 26.0)]
    elif kind == 'pop':     # bubble pop for chat messages: pitch drops slightly
        partials = [(1, 1.0, 30.0), (2.0, 0.18, 45.0)]
    elif kind == 'low':     # muted low tone for errors
        partials = [(1, 1.0, 7.0), (2.0, 0.22, 12.0), (3.0, 0.08, 18.0)]
    for i in range(n):
        t = i / SR
        attack = min(1.0, t / 0.004)              # 4 ms attack, no click
        f = freq * (1 + (0.06 * math.exp(-t * 60) if kind == 'pop' else 0))
        v = 0.0
        for mult, a, decay in partials:
            v += a * math.exp(-t * decay) * math.sin(2 * math.pi * f * mult * t)
        s.append(v * amp * attack)
    return int(start * SR), s

def render(name, notes, length, gain=0.8):
    buf = [0.0] * int(length * SR)
    for off, s in notes:
        for i, v in enumerate(s):
            if off + i < len(buf):
                buf[off + i] += v
    # gentle fade-out + normalize to -3 dBFS * gain
    fade = int(0.03 * SR)
    for i in range(fade):
        buf[-1 - i] *= i / fade
    peak = max(abs(x) for x in buf) or 1
    k = 0.707 * gain / peak
    with wave.open(os.path.join(OUT, name + '.wav'), 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes(b''.join(struct.pack('<h', int(max(-1, min(1, x * k)) * 32767)) for x in buf))

N = lambda m: 440 * 2 ** ((m - 69) / 12)   # MIDI note → Hz
C5, D5, E5, G5, A5, C6, E6, G4, A4, E4, C4 = (N(x) for x in (72, 74, 76, 79, 81, 84, 88, 67, 69, 64, 60))

# login: warm rising fifth (welcome)
render('login', [note(C5, 0, .6, .5), note(G5, .11, .7, .55), note(C6, .22, .8, .3, 'bell')], 1.0)
# logout: the same, falling (goodbye)
render('logout', [note(G5, 0, .6, .5), note(C5, .13, .8, .5)], 0.95, 0.7)
# message: short double pop (new chat message)
render('message', [note(A5, 0, .18, .5, 'pop'), note(E6, .085, .22, .4, 'pop')], 0.35, 0.75)
# notify: office announcement, three-note glass bell
render('notify', [note(E5, 0, 1.0, .45, 'bell'), note(G5, .14, 1.0, .45, 'bell'), note(C6, .28, 1.2, .5, 'bell')], 1.5, 0.85)
# success: quick bright confirmation (saved, logged, punched in)
render('success', [note(E5, 0, .35, .45), note(A5, .07, .5, .5)], 0.6, 0.7)
# error: soft low two-tone, not harsh
render('error', [note(A4, 0, .35, .5, 'low'), note(E4, .12, .5, .5, 'low')], 0.7, 0.7)
# punch: attendance punch in/out, a single clean tick-chime
render('punch', [note(C6, 0, .3, .5), note(G5, .0, .4, .25, 'bell')], 0.5, 0.7)
# chime: GBT's own message notification (in the app, the desktop app and Android pushes): a bright
# rising three-note signature, marimba with a bell on top, short enough to not annoy
render('chime', [note(E5, 0, .35, .45), note(A5, .09, .4, .5), note(E6, .18, .7, .4, 'bell'), note(A5, .18, .5, .2, 'bell')], 0.85, 0.85)
print('ok')
# ring: incoming call, gentle two-bell phrase (played in a loop)
render('ring', [note(E5, 0, .9, .5, 'bell'), note(G5, .18, .9, .5, 'bell'), note(E5, .55, .9, .45, 'bell'), note(G5, .73, 1.0, .5, 'bell')], 2.2, 0.8)
# calling: outgoing ringback, soft repeated tone (played in a loop)
render('calling', [note(A4, 0, .5, .35, 'bell'), note(A4, .6, .5, .35, 'bell')], 2.4, 0.5)
# call end: short falling pair
render('callend', [note(E5, 0, .3, .45), note(C5, .12, .45, .45)], 0.6, 0.6)
