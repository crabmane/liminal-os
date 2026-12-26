"""Render an original eight-bar nylon-pluck instrumental loop, no external assets."""
import math
import struct
import wave
from pathlib import Path

RATE = 22050
BEAT = 60 / 116
BARS = 8
N = round(RATE * 4 * BEAT * BARS)
out = [0.0] * N

# Root, fifth, four-note guitar voicing, sparse original melody (beat, note, length).
SCORE = [
    (48,55,(59,62,64,67),((.75,76,.5),(1.5,71,.45),(2.75,74,.65))),
    (45,52,(55,59,60,64),((.25,72,.5),(1.75,69,.5),(3.25,67,.45))),
    (50,57,(60,64,65,69),((.5,77,.6),(1.75,76,.5),(3,72,.65))),
    (43,50,(57,59,65,69),((.75,71,.6),(2.5,69,.8))),
    (52,59,(62,67,69,71),((0,79,.5),(1.25,76,.55),(3,74,.7))),
    (45,52,(55,58,61,64),((.5,73,.5),(1.75,70,.6),(2.75,69,.45))),
    (50,57,(60,64,65,69),((.75,72,.4),(1.5,77,.45),(3,76,.65))),
    (43,50,(57,59,65,68),((.25,71,.7),(2.5,68,.6))),
]

def pluck(beat, note, length, gain, warm=False):
    start = round(beat * BEAT * RATE)
    count = round(length * BEAT * RATE)
    omega = 2 * math.pi * 440 * 2 ** ((note - 69) / 12)
    for i in range(count):
        t = i / RATE
        env = min(1, i / 95, (count-i)/220) * math.exp(-t * (2.5 if warm else 4.5))
        x = omega*t
        tone = math.sin(x) + .27*math.sin(x*2.001)*math.exp(-7*t)
        if not warm:
            tone += .11*math.sin(x*3.002)*math.exp(-13*t)
        out[(start+i)%N] += gain*env*tone

for bar,(root,fifth,voicing,melody) in enumerate(SCORE):
    origin = bar*4
    for beat,note in ((0,root),(2,fifth)):
        pluck(origin+beat,note,1.45,.14,True)
    for beat in (.5,1.25,2.5,3.25):
        for j,note in enumerate(voicing):
            pluck(origin+beat+j*.013,note,.58,.042)
    for beat,note,length in melody:
        pluck(origin+beat,note,length,.075)

target = Path(__file__).parent / 'data' / 'radio' / 'skylight-at-887.wav.raw'
peak = max(abs(x) for x in out)
with wave.open(str(target),'wb') as w:
    w.setparams((1,2,RATE,0,'NONE','not compressed'))
    w.writeframes(b''.join(struct.pack('<h',round(x/peak*.64*32767)) for x in out))
