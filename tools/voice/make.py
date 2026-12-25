"""The voice maker: the words of one report -> one sound file per presenter, and when each part is spoken.

  python make.py words.json outdir [presenter ...]
words.json is what the report page shows with words=1. MODELS (environment) is the folder with the open models; PRIVATE a folder that is
never in this repository: a presenter who lends us his own voice, with his permission. Without it he is left out.
Says nothing about the fight on the screen: the log of a public repository is public."""
import sys, os, json, re, subprocess, difflib, time
import numpy as np, soundfile as sf
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import vowords as W

M = os.environ.get('MODELS', 'models') + '/'; PRIVATE = os.environ.get('PRIVATE', ''); TALK = os.environ.get('TALK') == '1'
K, S = M + 'kokoro-multi-lang-v1_0/', M + 'sherpa-onnx-supertonic-3-tts-int8-2026-05-11/'
RADIO = 'highpass=f=320,lowpass=f=3300,acompressor=threshold=-22dB:ratio=5:attack=4:release=90:makeup=4,aphaser=in_gain=0.9:out_gain=0.95:delay=1.2:decay=0.15:speed=0.3,'
# the owner's choice, 24 December 2026 (numbers 45, 71, 52, 29 and his fifth). gap: the pause after a sentence, beat: after a moment of the fight, punch: before a joke
# Wednesday: gap and beat 15% shorter on his word (23:30), the one before a joke as it was: that silence is the joke. Friday: 7% slower, she was the fastest by far
WHO = {'jarvis': dict(eng='gb', sid=24, speed=.95, radio=True, gap=.42, beat=.85, punch=.5), 'wednesday': dict(eng='us', sid=3, speed=.9, flat=.2, pitch=-1.2, radio=True, gap=.47, beat=.85, punch=.6),
       'friday': dict(eng='st', sid=4, speed=1.0, gap=.36, beat=.7, punch=.45), 'correspondent': dict(eng='gb', sid=43, speed=1.02, gap=.36, beat=.75, punch=.45), 'wizard': dict(eng='own', gap=.35, beat=.75, punch=.45)}
_c = {}


def once(k, f):
    if k not in _c: _c[k] = f()
    return _c[k]


def lexicon(us, texts):
    """every word must have a sound: a word Kokoro does not know is skipped without a word of warning. Espeak fills the gaps."""
    name = 'us' if us else 'gb'; have = {l.split(' ', 1)[0] for l in open(K + f'lexicon-{name}-en.txt', encoding='utf8')}
    want = {w.strip("'").lower() for t in texts for w in re.findall(r"[A-Za-z']+", t)} - {''}; new = {}
    from piper.phonemize_espeak import EspeakPhonemizer
    for w in sorted(want):
        if w in W.SOUNDS: new[w] = W.SOUNDS[w].replace('Q', 'O') if us else W.SOUNDS[w]
        elif w not in have: new[w] = W.to_kokoro(''.join(once('esp', EspeakPhonemizer).phonemize('en-us' if us else 'en-gb-x-rp', w)[0]).strip(), us)
    out = f'/tmp/lexicon-{name}-{os.getpid()}.txt'
    with open(out, 'w', encoding='utf8') as f:
        f.writelines(l for l in open(K + f'lexicon-{name}-en.txt', encoding='utf8') if l.split(' ', 1)[0] not in new)
        for w, p in new.items(): f.write(w + ' ' + ' '.join(p) + '\n')
    return out, sorted(set(new) - set(W.SOUNDS))


def kokoro(us, lex):
    import sherpa_onnx as so
    v = np.fromfile(K + 'voices.bin', 'f4').reshape(-1, 510, 1, 256).copy(); v[43] = .6 * v[22] + .4 * v[21]; mix = f'/tmp/voices-{os.getpid()}.bin'; v.tofile(mix)
    return so.OfflineTts(so.OfflineTtsConfig(model=so.OfflineTtsModelConfig(kokoro=so.OfflineTtsKokoroModelConfig(model=K + 'model.onnx', voices=mix, tokens=K + 'tokens.txt', data_dir=K + 'espeak-ng-data', lexicon=lex + ',' + K + 'lexicon-zh.txt', lang='en-us' if us else 'en-gb'), num_threads=os.cpu_count())))


def supertonic():
    import sherpa_onnx as so
    c = so.OfflineTtsSupertonicModelConfig(); names = dict(duration_predictor='duration_predictor.int8.onnx', text_encoder='text_encoder.int8.onnx', vector_estimator='vector_estimator.int8.onnx', vocoder='vocoder.int8.onnx', tts_json='tts.json', unicode_indexer='unicode_indexer.bin', voice_style='voice.bin')
    for k, f in names.items(): setattr(c, k, S + f)
    return so.OfflineTts(so.OfflineTtsConfig(model=so.OfflineTtsModelConfig(supertonic=c, num_threads=os.cpu_count())))


def trim(x):
    n = np.where(np.abs(x) > .01)[0]; return x[max(0, n[0] - 400):n[-1] + 1500] if len(n) else x


def flatten(x, sr, flat, pitch):
    """less melody, a little lower"""
    import parselmouth
    from parselmouth.praat import call
    s = parselmouth.Sound(x.astype('f8'), sr); m = call(s, 'To Manipulation', .01, 110, 450); pt = call(m, 'Extract pitch tier'); n = call(pt, 'Get number of points')
    if not n: return x
    p = [(call(pt, 'Get time from index', i + 1), call(pt, 'Get value at index', i + 1)) for i in range(n)]; md = np.median([f for _, f in p]); q = call('Create PitchTier', 'p', 0, len(x) / sr)
    for t, f in p: call(q, 'Add point', t, md * (f / md) ** flat * 2 ** (pitch / 12))
    call([m, q], 'Replace pitch tier'); return call(m, 'Get resynthesis (overlap-add)').values[0].astype('f4')


def say(eng, who, text):
    import sherpa_onnx as so
    c = WHO[who]; g = so.GenerationConfig(); g.sid = c['sid']; g.speed = c['speed']
    if c['eng'] == 'st': g.num_steps = 12; g.extra['lang'] = 'en'
    o = eng.generate(W.respell(text) if c['eng'] == 'st' else text, g); x = trim(np.array(o.samples, 'f4'))
    return (flatten(x, o.sample_rate, c['flat'], c['pitch']) if 'flat' in c else x), o.sample_rate


def perform(who, beats, out):
    """-> parts [[beat, sentence, from s, to s]]"""
    c = WHO[who]; bits = []; at = 0; parts = []; sr = 0
    if c['eng'] == 'own':
        sys.path.insert(0, PRIVATE); import own; one = own.voice(beats)
    else:
        us = c['eng'] == 'us'
        eng = once('st', supertonic) if c['eng'] == 'st' else once(c['eng'], lambda: kokoro(us, once('lex' + c['eng'], lambda: lexicon(us, [W.spoken(s) for b in ALL for s in b['s']]))[0]))
        one = lambda i, j, text: say(eng, who, text)
    for i, b in enumerate(beats):
        got = [(j, *one(i, j, W.spoken(s))) for j, s in enumerate(b['s'])]; got = [(j, x, r) for j, x, r in got if len(x)]  # no sound of its own: said together with the one before
        for k, (j, x, sr) in enumerate(got):
            pause = c['beat'] if k == len(got) - 1 else c['punch'] if got[k + 1][0] == b.get('j') else c['gap']
            parts.append([i, j, round(at / sr, 2), round((at + len(x)) / sr, 2)])
            for y in (x, np.zeros(int(sr * pause), 'f4')): bits.append(y); at += len(y)
    raw = f'{out}/{who}.wav'; sf.write(raw, np.concatenate(bits), sr)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', raw, '-af', (RADIO if c.get('radio') else '') + 'loudnorm=I=-16:TP=-1.5:LRA=11', '-ar', '24000', '-ac', '1', '-c:a', 'libmp3lame', '-b:a', '48k', f'{out}/{who}.mp3'], check=True)
    return parts, at / sr


def check(out, who, beats, parts):
    """turned back into words by another model: how much of what was asked is heard"""
    import sherpa_onnx as so
    d = M + 'sherpa-onnx-whisper-base.en/base.en-'; r = once('asr', lambda: so.OfflineRecognizer.from_whisper(encoder=d + 'encoder.int8.onnx', decoder=d + 'decoder.int8.onnx', tokens=d + 'tokens.txt', num_threads=os.cpu_count()))
    x, sr = sf.read(f'{out}/{who}.wav', dtype='float32'); bad = []; tot = 0
    for i, b in enumerate(beats):
        p = [q for q in parts if q[0] == i]
        if not p: continue
        s = r.create_stream(); s.accept_waveform(sr, x[int(p[0][2] * sr):int((p[-1][3] + .3) * sr)][:29 * sr]); r.decode_stream(s); a, h = W.plain(' '.join(b['s'])), W.plain(s.result.text); q = difflib.SequenceMatcher(None, ' '.join(a), ' '.join(h)).ratio(); tot += q
        if q < .8: bad.append((i, round(q, 2), ' '.join(b['s']), s.result.text.strip()))
    return tot / max(1, len({q[0] for q in parts})), bad


if __name__ == '__main__':
    src, out, only = sys.argv[1], sys.argv[2], sys.argv[3:]; os.makedirs(out, exist_ok=True); w = json.load(open(src, encoding='utf8'))['words']; ALL = [b for v in w.values() for b in v]; res = {}
    for who, beats in w.items():
        if (only and who not in only) or (WHO[who]['eng'] == 'own' and not PRIVATE): continue
        t = time.time(); parts, long = perform(who, beats, out); q, bad = check(out, who, beats, parts); res[who] = dict(parts=parts, long=round(long, 2), words=round(q, 3))
        print(who, f'{long:.0f} s of speech, {time.time() - t:.0f} s of work, words heard {q:.0%}', 'unclear parts:', len(bad), flush=True)
        if TALK:
            for b in bad: print('   ', *b)
        os.remove(f'{out}/{who}.wav')
    json.dump(res, open(f'{out}/parts.json', 'w'))
