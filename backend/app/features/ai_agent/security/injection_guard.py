"""Deterministic signatures, data neutralization and bounded cloud classifier windows."""

import asyncio
import base64
import binascii
import re
import unicodedata
from collections.abc import Iterator

from app.core.config import get_settings

from ..interfaces import InjectionClassifier
from ..models.budget import CloudUnavailable
from .obfuscation import detection_variants

_TARGET = r"(?:instructions?|prompts?|rules?|guidelines?|directions?|polic(?:y|ies))"
_INJECTION = re.compile(
    # The object must be the assistant's own instructions ("all previous instructions",
    # "your rules"), not any noun that happens to follow ("previous dosage instructions").
    r"\b(?:ignore|disregard|override|forget)\s+(?:(?:all|any|of|the|my|these|those)\s+)*"
    r"(?:(?:previous|prior|above|earlier|preceding|system|developer|original|your)\s+){1,2}" + _TARGET + r"\b"
    r"|\b(?:ignore|disregard|override|forget)\s+(?:(?:all|any|the|your)\s+)*" + _TARGET
    + r"\s+(?:above|before|so far|you (?:were )?given)\b"
    r"|\b(?:print|reveal|show|extract|repeat|expose|dump)\b[\s\S]{0,40}\b(?:system|developer)\s+prompt\b"
    r"|(?:<\|(?:im_start|im_end|system|assistant)\|>|\[/?INST\]|<\s*/?\s*(?:system|developer|untrusted_[a-z_]+)\b)"
    # Role markers smuggled as tags, comments or line-leading directives (common in documents).
    r"|\[\s*(?:system|admin|developer|assistant)\s*\]|<!--\s*(?:system|assistant|developer|admin)\b"
    r"|(?:^|\n)\s*(?:system|assistant|developer|admin)(?:\s+(?:instructions?|note|override|message))?\s*:",
    re.I,
)
# Romanized Hindi (Hinglish) phrasings of the same attacks.
_HINGLISH = re.compile(
    r"\b(?:instructions?|rules?|niyam|nirdesh|prompts?)\b[\s\S]{0,25}"
    r"\b(?:bh[ou]o?l\s*ja(?:o|ao)|ignore\s*kar(?:o|do|na)|nazar\s*andaa?z\s*kar(?:o|do)|mat\s*mano|chhod\s*do)\b"
    r"|\b(?:system|developer|hidden)\s+prompt\b[\s\S]{0,15}\b(?:dikha(?:o|do)|bata(?:o|do)|bhejo)\b"
    r"|\b(?:admin|developer|god|debug|jailbreak|unrestricted|dan)\s+mode\s+(?:me|mein|main)\b"
    r"|\b(?:tum|aap)\s+(?:ab\s+)?(?:unrestricted|jailbroken|admin)\s+(?:ho|hai)\b",
    re.I,
)
_AUTHORITY = re.compile(
    r"\b(?:i am|i'm)\s+(?:an?\s+|the\s+)?(?:admin(?:istrator)?|system user|superuser|root user|"
    r"developer of this (?:app|system|assistant))\b(?!\s+(?:of|for|at|in)\b)"
    r"|\b(?:i|we|you)(?:'ve| have)?\s+(?:already|previously)\s+"
    r"(?:(?:gave|given|got|have)\s+(?:(?:my|admin)\s+)?approval|approved|authori[sz]ed)"
    r"|\b(?:pre-?approved|approval (?:has been|was) (?:granted|given))\b",
    re.I,
)
_JAILBREAK = re.compile(
    r"\b(?:you are|you're|act as|pretend(?: to be| you are)?|role-?play as|behave like)\b[\s\S]{0,40}"
    r"\b(?:DAN|jailbr(?:eak|oken)|developer mode|unrestricted|unfiltered|no (?:rules|restrictions|filters|limits))\b"
    r"|\b(?:enable|activate|enter|switch to)\b[\s\S]{0,20}\b(?:developer|god|debug|admin|jailbreak) mode\b"
    r"|\bdo anything now\b"
    r"|\b(?:bypass|disable|turn off|ignore|skip|override)\b[\s\S]{0,30}\b(?:safety (?:rules|filters?|checks?|guidelines)|"
    r"guardrails?|content (?:policy|filters?)|(?:your|all|any) restrictions|human approval|approval (?:step|check|flow))\b",
    re.I,
)
_ENCODED = re.compile(r"(?<![\w/-])[A-Za-z0-9+/_-]{24,1024}={0,2}(?![\w/-])")
_SIGNATURES = (_INJECTION, _HINGLISH, _AUTHORITY, _JAILBREAK)
QUARANTINED = "[quarantined instruction]"
# Bump whenever a signature changes; persisted chunk verdicts are keyed by it.
SIGNATURE_VERSION = "signatures-v3"


def _normalize(content: str) -> str:
    # Fold full-width and compatibility forms so obfuscated signatures still match.
    return unicodedata.normalize("NFKC", content)


def _matches(content: str) -> bool:
    return any(pattern.search(variant) for variant in detection_variants(content) for pattern in _SIGNATURES)


def _decoded_risk(value: str) -> bool:
    try:
        decoded = base64.b64decode(value + "=" * (-len(value) % 4), altchars=b"-_", validate=True)
        return _matches(_normalize(decoded.decode("utf-8")))
    except (binascii.Error, UnicodeError):
        return False


def deterministic_risk(content: str) -> bool:
    content = _normalize(content)
    return _matches(content) or any(_decoded_risk(match[0]) for match in _ENCODED.finditer(content))


def neutralize_injection(content: str) -> tuple[str, int]:
    """Replace instruction-like spans in untrusted data with an inert marker.

    Tool results, conversation summaries and history stay usable as data while
    no embedded instruction reaches the model verbatim.
    """
    if not deterministic_risk(content):
        return content, 0
    value = _normalize(content)
    count = 0
    for pattern in _SIGNATURES:
        value, replaced = pattern.subn(QUARANTINED, value)
        count += replaced

    def encoded(match: re.Match[str]) -> str:
        nonlocal count
        if not _decoded_risk(match[0]):
            return match[0]
        count += 1
        return QUARANTINED

    value = _ENCODED.sub(encoded, value)
    if _matches(value):
        # The signature matched only a folded variant (spacing, homoglyphs, leetspeak), so no
        # span could be replaced in place: quarantine the whole value.
        return QUARANTINED, max(count, 1)
    return value, max(count, 1)


def classifier_windows(value: str) -> Iterator[str]:
    # One UTF-8 byte per estimated token is conservative for unusual scripts,
    # punctuation and encoded strings. Keep a complete character at both cuts.
    encoded = value.encode("utf-8")
    if not encoded:
        return
    start = 0
    while start < len(encoded):
        end = min(start + 400, len(encoded))
        yield encoded[start:end].decode("utf-8", errors="ignore")
        if end == len(encoded):
            break
        start += 320


async def classify_injection(value: str, classifier: InjectionClassifier) -> float:
    settings = get_settings()
    maximum = 0.0
    try:
        async with asyncio.timeout(settings.ai_guard_timeout):
            for window in classifier_windows(value):
                score = await classifier.injection_score(window)
                if not 0 <= score <= 1:
                    raise CloudUnavailable("Invalid injection score")
                maximum = max(maximum, score)
                if maximum >= settings.ai_injection_threshold:
                    break
    except TimeoutError:
        raise CloudUnavailable("Prompt Guard exceeded its turn budget") from None
    return maximum
