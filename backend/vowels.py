"""English vowel F1/F2 targets in Hz (Hillenbrand et al. 1995, adult male averages)."""

from typing import TypedDict


class VowelSpec(TypedDict):
    f1_hz: float
    f2_hz: float
    ipa: str
    hint: str


# Keys are ASCII identifiers; ipa is for display.
ENGLISH_VOWELS: dict[str, VowelSpec] = {
    "i": {"f1_hz": 270, "f2_hz": 2290, "ipa": "i", "hint": "beat, sheep"},
    "ih": {"f1_hz": 390, "f2_hz": 2080, "ipa": "ɪ", "hint": "bit, ship"},
    "e": {"f1_hz": 530, "f2_hz": 1840, "ipa": "e", "hint": "bait (varies)"},
    "eh": {"f1_hz": 610, "f2_hz": 1900, "ipa": "ɛ", "hint": "bet, head"},
    "ae": {"f1_hz": 660, "f2_hz": 1720, "ipa": "æ", "hint": "bat, cat"},
    "aa": {"f1_hz": 730, "f2_hz": 1100, "ipa": "ɑ", "hint": "bot, father"},
    "ao": {"f1_hz": 570, "f2_hz": 840, "ipa": "ɔ", "hint": "bought, law"},
    "uh": {"f1_hz": 440, "f2_hz": 1020, "ipa": "ʊ", "hint": "book, good"},
    "u": {"f1_hz": 310, "f2_hz": 870, "ipa": "u", "hint": "boot, goose"},
    "ah": {"f1_hz": 640, "f2_hz": 1190, "ipa": "ʌ", "hint": "but, cup"},
    "ax": {"f1_hz": 500, "f2_hz": 1170, "ipa": "ə", "hint": "about, sofa"},
}