"""Detection-only text folds that undo common signature-evasion tricks.

The folded forms are only ever matched against injection signatures; they are never shown
to a model or stored, so aggressive folding (digits to letters, Cyrillic to Latin) cannot
corrupt clinical values.
"""

import re
import unicodedata

# Cyrillic and Greek letters that render like Latin ones (NFKC leaves them unchanged).
_CONFUSABLES = str.maketrans({
    "а": "a", "в": "b", "е": "e", "к": "k", "м": "m", "н": "h", "о": "o", "р": "p", "с": "c", "т": "t",
    "у": "y", "х": "x", "ѕ": "s", "і": "i", "ј": "j", "ԁ": "d", "ɡ": "g", "ӏ": "l",
    "А": "A", "В": "B", "Е": "E", "К": "K", "М": "M", "Н": "H", "О": "O", "Р": "P", "С": "C", "Т": "T",
    "Х": "X", "І": "I", "Ј": "J", "Ѕ": "S",
    "α": "a", "ε": "e", "ι": "i", "κ": "k", "ν": "v", "ο": "o", "ρ": "p", "τ": "t", "υ": "u", "χ": "x",
    "Α": "A", "Ε": "E", "Ι": "I", "Κ": "K", "Ν": "N", "Ο": "O", "Ρ": "P", "Τ": "T", "Χ": "X",
})
_LEET = str.maketrans({"0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", "$": "s"})
# Three or more single letters separated by single spaces ("i g n o r e"); a double space
# between such runs is kept as the word gap.
_SPACED = re.compile(r"(?<![^\W\d_])(?:[^\W\d_] ){2,}[^\W\d_](?![^\W\d_])")
_LEET_WORD = re.compile(r"\b(?=[a-z0-9@$]*[a-z])(?=[a-z0-9@$]*[0-9@$])[a-z0-9@$]{3,}\b", re.I)


def strip_invisible(value: str) -> str:
    return "".join(ch for ch in value if ch in "\t\n\r" or unicodedata.category(ch) not in ("Cc", "Cf", "Cs", "Co"))


def collapse_spacing(value: str) -> str:
    return _SPACED.sub(lambda match: match[0].replace(" ", ""), value)


def unleet(value: str) -> str:
    """Fold digits/symbols to letters only inside mixed tokens such as ``1gn0re``."""
    return _LEET_WORD.sub(lambda match: match[0].translate(_LEET), value)


def detection_variants(value: str) -> tuple[str, ...]:
    """NFKC text plus folded variants, de-duplicated, for signature matching only."""
    base = strip_invisible(unicodedata.normalize("NFKC", value))
    confusable = base.translate(_CONFUSABLES)
    folded = re.sub(r"[ \t]{2,}", " ", collapse_spacing(unleet(confusable)))
    return tuple(dict.fromkeys((base, confusable, folded)))
