"""The last step of the voice maker: the words of a report and the times from make.py -> what the server keeps beside the sounds.

  python pack.py words.json outdir [outdir ...] > voices.json
words.json is what the report page shows with words=1; each outdir holds the parts.json and mp3s of make.py. Prints {who: {m: made, s: seconds, b: [[t, [[sentence, from, to], ...]], ...]}},
the sentences as pilots write them. A sentence without a time of its own was said in one breath with the one before it: it joins that one."""
import json, math, sys, time


def pack(words, parts, made):
    out = {}
    for who, r in parts.items():
        beats = []
        for i, b in enumerate(words[who]):
            own = {p[1]: p for p in r['parts'] if p[0] == i}; line = []
            for j, text in enumerate(b['w']):
                if j in own: line.append([text, own[j][2], own[j][3]])
                elif line: line[-1][0] += ' ' + text
            if line: beats.append([math.ceil(b['t'] * 1000) / 1000, line])  # rounded up: the replay shows a ship only when its moment has passed
        out[who] = dict(m=made, s=r['long'], b=beats)
    return out


if __name__ == '__main__':
    words = json.load(open(sys.argv[1], encoding='utf8'))['words']; parts = {}
    for d in sys.argv[2:]: parts.update(json.load(open(d + '/parts.json')))
    json.dump(pack(words, parts, int(time.time() * 1000)), sys.stdout, ensure_ascii=False, separators=(',', ':'))
