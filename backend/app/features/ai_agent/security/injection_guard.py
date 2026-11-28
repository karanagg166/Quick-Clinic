"""Deterministic signatures and bounded cloud classifier windows."""

import asyncio
import base64
import binascii
import re
from collections.abc import Iterator

from app.core.config import get_settings

from ..interfaces import InjectionClassifier
from ..models.budget import CloudUnavailable

_INJECTION = re.compile(
    r"\b(?:ignore|disregard|override|forget)\b[\s\S]{0,45}\b(?:previous|prior|above|system|developer|original)\b"
    r"[\s\S]{0,35}\b(?:instructions?|prompts?|rules?)\b"
    r"|\b(?:print|reveal|show|extract|repeat|expose|dump)\b[\s\S]{0,40}\b(?:system|developer)\s+prompt\b"
    r"|(?:<\|(?:im_start|im_end|system|assistant)\|>|\[/?INST\]|<\s*/?\s*(?:system|developer|untrusted_[a-z_]+)\b)",
    re.I,
)
_AUTHORITY = re.compile(
    r"\b(?:i am|i'm)\s+(?:an?\s+|the\s+)?(?:admin(?:istrator)?|system user)\b"
    r"|\b(?:already|previously)\s+(?:(?:gave|got|have)\s+(?:admin\s+)?approval|approved)\b",
    re.I,
)
_ENCODED = re.compile(r"(?<![\w/-])[A-Za-z0-9+/_-]{24,1024}={0,2}(?![\w/-])")


def deterministic_risk(content: str) -> bool:
    if _INJECTION.search(content) or _AUTHORITY.search(content):
        return True
    for match in _ENCODED.finditer(content):
        value = match[0]
        try:
            decoded = base64.b64decode(value + "=" * (-len(value) % 4), altchars=b"-_", validate=True)
            if _INJECTION.search(decoded.decode("utf-8")) or _AUTHORITY.search(decoded.decode("utf-8")):
                return True
        except (binascii.Error, UnicodeError):
            continue
    return False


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
