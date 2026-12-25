"""How the voices must say things: numbers as words, and EVE's names. No sound here."""
import re

ONES = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split()
TENS = '. . twenty thirty forty fifty sixty seventy eighty ninety'.split()


def number(n):
    if n < 20: return ONES[n]
    if n < 100: return TENS[n // 10] + ('-' + ONES[n % 10] if n % 10 else '')
    if n < 1000: return ONES[n // 100] + ' hundred' + (' and ' + number(n % 100) if n % 100 else '')
    if n < 1000000: return number(n // 1000) + ' thousand' + (' ' + number(n % 1000) if n % 1000 else '')
    return ' '.join(ONES[int(c)] for c in str(n))


def spoken(s):
    """the page has already spelled system codes and times (voSay); what is left are plain numbers"""
    s = re.sub(r'(\d),(\d{3})\b', r'\1\2', s)
    s = re.sub(r'(?<=[a-z])(?=[A-Z])', ' ', s)  # pilots' names: NapoleonBornToParty
    s = re.sub(r'\b(\d+)\.(\d+)', lambda m: number(int(m[1])) + ' point ' + ' '.join(ONES[int(c)] for c in m[2]), s)
    s = re.sub(r'\d+', lambda m: number(int(m[0])), s)
    s = re.sub(r'\bisk\b', 'isk', s, flags=re.I)
    return re.sub(r'\s+', ' ', s.replace('%', ' percent')).strip()


# spelling for the voices that read letters (not sounds): Friday and the fifth presenter
RESPELL = {'Naglfar': 'Naggle-far', 'Bhaalgorn': 'Bal-gorn', 'Bombeldo': 'Bom bell doe', 'Ikitursa': 'Icky-tursa', 'Sleipnir': 'Slape-neer', 'Vedmak': 'Ved-mack', 'Leshak': 'Lesh-ack', 'Hel': 'Hell', 'Nidhoggur': 'Nid-hogger', 'Ragnarok': 'Ragna-rock', 'Vargur': 'Var-gur', 'killmail': 'kill mail', 'killmails': 'kill mails', 'isk': 'isk'}
# sounds for the voices that read sounds (Kokoro's own signs)
SOUNDS = {'naglfar': 'nˈaɡəlfˌɑː', 'bhaalgorn': 'bˈɑːlɡˌɔːn', 'killmails': 'kˈɪlmˌAlz', 'killmail': 'kˈɪlmˌAl', 'sleipnir': 'slˈApnˌɪə', 'ikitursa': 'ˌɪkitˈɜːsə', 'vedmak': 'vˈɛdmak', 'nidhoggur': 'nˈɪdhˌɒɡə', 'cyno': 'sˈInQ', 'cynos': 'sˈInQz', 'isk': 'ˈɪsk'}


def respell(s):
    return re.sub(r"[A-Za-z']+", lambda m: RESPELL.get(m[0], m[0]), s)


def to_kokoro(ipa, us=False):
    """espeak's signs to the ones Kokoro learned"""
    for a, b in (('tʃ', 'ʧ'), ('dʒ', 'ʤ'), ('eɪ', 'A'), ('aɪ', 'I'), ('aʊ', 'W'), ('ɔɪ', 'Y'), ('əʊ', 'O' if us else 'Q'), ('oʊ', 'O' if us else 'Q'), ('eə', 'ɛː'), ('iə', 'ɪə'), ('ɐ', 'ə'), ('r', 'ɹ'), ('ɚ', 'əɹ' if us else 'ə'), ('ɾ', 't'), ('ʲ', ''), ('̩', '')): ipa = ipa.replace(a, b)
    return ipa if us else ipa.replace('æ', 'a')


def plain(s):
    """for comparing what was asked with what was heard"""
    s = spoken(s).lower().replace('-', ' ')
    return re.sub(r'[^a-z ]', '', s).split()
