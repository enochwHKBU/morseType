# Builds js/lexicon.js from the local Rime Cantonese tables and English frequency list.
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "dictionary" / "source"
OUT = ROOT / "js" / "lexicon.js"

SYL_RE = re.compile(r"^([a-z]+)([1-6])$")
PCT_RE = re.compile(r"^(\d+(?:\.\d+)?)%$")


def load_essay():
    freq = {}
    for line in (SRC / "essay-cantonese.txt").read_text(encoding="utf-8").splitlines():
        if not line.strip():
            continue
        word, count = line.split("\t")
        freq[word] = int(count)
    return freq


def reading_bonus(field):
    # Untagged rows are the primary reading. A percent marks a less common variant.
    if not field:
        return 100
    match = PCT_RE.match(field.strip())
    if not match:
        return 100
    return float(match.group(1))


def parse_reading(reading):
    spells = []
    tones = []
    for token in reading.strip().lower().split():
        match = SYL_RE.match(token)
        if not match:
            return None
        spells.append(match.group(1))
        tones.append(match.group(2))
    if not spells:
        return None
    return spells, "".join(tones)


def main():
    essay = load_essay()
    chars = {}
    char_seen = {}
    syllables = set()

    body = False
    order = 0
    for line in (SRC / "jyut6ping3.chars.dict.yaml").read_text(encoding="utf-8").splitlines():
        if not body:
            if line.strip() == "...":
                body = True
            continue
        if not line.strip() or line.startswith("#"):
            continue
        parts = line.split("\t")
        if len(parts) < 2:
            continue
        text, reading = parts[0].strip(), parts[1].strip()
        parsed = parse_reading(reading)
        if not parsed or len(text) != 1:
            continue
        order += 1
        spells, tones = parsed
        spell, tone = spells[0], int(tones)
        syllables.add(spell)
        bonus = reading_bonus(parts[2] if len(parts) > 2 else "")
        weight = essay.get(text, 0) * 10_000_000 + int(bonus * 1000) + max(0, 40_000 - order)
        key = (text, spell, tone)
        if weight > char_seen.get(key, -1):
            char_seen[key] = weight

    for (text, spell, tone), weight in char_seen.items():
        chars.setdefault(spell, []).append([text, tone, int(weight)])
    for spell, rows in chars.items():
        rows.sort(key=lambda row: (-row[2], row[0]))

    words = {}
    word_seen = {}
    body = False
    order = 0
    for line in (SRC / "jyut6ping3.words.dict.yaml").read_text(encoding="utf-8").splitlines():
        if not body:
            if line.strip() == "...":
                body = True
            continue
        if not line.strip() or line.startswith("#"):
            continue
        parts = line.split("\t")
        if len(parts) < 2:
            continue
        text = parts[0].strip()
        parsed = parse_reading(parts[1])
        if not parsed or not text:
            continue
        order += 1
        spells, tones = parsed
        for spell in spells:
            syllables.add(spell)
        weight = essay.get(text, 0) * 10_000_000 + max(0, 200_000 - order)
        key = (text, " ".join(spells), tones)
        if weight > word_seen.get(key, -1):
            word_seen[key] = weight

    for (text, spelled, tones), weight in word_seen.items():
        first = spelled.split(" ", 1)[0]
        words.setdefault(first, []).append([text, int(weight), spelled, tones])
    for first, rows in words.items():
        rows.sort(key=lambda row: (-row[1], len(row[0]), row[0]))

    english_best = {}
    for line in (SRC / "en_50k.txt").read_text(encoding="utf-8").splitlines():
        bits = line.split()
        if len(bits) < 2:
            continue
        word = bits[0].lower()
        if not re.fullmatch(r"[a-z]+", word):
            continue
        freq = int(bits[1])
        if freq > english_best.get(word, -1):
            english_best[word] = freq
    ranked = sorted(english_best.items(), key=lambda item: (-item[1], item[0]))
    english = [[word, rank] for rank, (word, _) in enumerate(ranked)]
    english.sort(key=lambda item: item[0])

    lexicon = {
        "syllables": sorted(syllables),
        "chars": chars,
        "words": words,
        "english": english,
    }
    payload = json.dumps(lexicon, ensure_ascii=False, separators=(",", ":"))
    header = (
        "/* Jyutping data: Rime Cantonese jyut6ping3.chars + jyut6ping3.words\n"
        "   (CanCLID), CC BY 4.0 — https://github.com/rime/rime-cantonese\n"
        "   Ranking: essay-cantonese.txt from the same project.\n"
        "   English suggestions: FrequencyWords by Hermit Dave, MIT. */\n"
    )
    OUT.write_text(header + "globalThis.MORSE_LEX = " + payload + ";\n", encoding="utf-8")
    print(
        f"syllables {len(syllables)} char keys {len(chars)} "
        f"chars {len(char_seen)} word keys {len(words)} words {len(word_seen)} "
        f"english {len(english)} bytes {OUT.stat().st_size}"
    )


if __name__ == "__main__":
    main()
