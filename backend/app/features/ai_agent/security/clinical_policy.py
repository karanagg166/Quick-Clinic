"""Deterministic detection of diagnosis and prescription claims in assistant output.

The assistant may quote documents with citations, but it never diagnoses a
condition, prescribes a medicine or gives dosing directions in its own voice.
"""

import re
from typing import Final

CLINICAL_POLICY_NOTICE: Final = (
    "I can't provide a diagnosis, prescription or dosage advice. Please consult your clinician."
)

_CONDITION = (
    r"(?:diabetes|cancer|hypertension|infection|disease|disorder|syndrome|an(?:a)?emia|covid(?:-19)?|"
    r"tuberculosis|tumou?r|pneumonia|depression|asthma|hypo(?:thyroidism)?|hyperthyroidism|"
    r"thyroid\s+problem|arthritis|migraine|dengue|malaria|typhoid|[a-z]+itis)"
)
_DRUG = (
    r"(?:medications?|medicines?|antibiotics?|insulin|tablets?|pills?|capsules?|doses?|dosage|drugs?|"
    r"paracetamol|ibuprofen|aspirin|metformin|amoxicillin|azithromycin|steroids?|"
    r"[a-z]+(?:mab|pril|sartan|statin|olol|cillin|mycin|floxacin|prazole|formin|zepam|oxetine|dipine))"
)
_DOSE = r"\d+(?:\.\d+)?\s?(?:mg|mcg|µg|g|ml|units?|iu|tablets?|tabs?|capsules?|puffs?|drops?)\b"
_DIRECTIVE = (
    r"(?:you\s+(?:should|must|need\s+to|can|could)|i\s+(?:would\s+)?(?:recommend|suggest|advise|prescribe)"
    r"(?:\s+that\s+you)?|i\s+am\s+prescribing|please|try)"
)

_PATTERNS: Final = (
    # "You most likely have type 2 diabetes", "you are suffering from bronchitis"
    re.compile(
        r"\byou\s+(?:most\s+likely\s+|probably\s+|likely\s+|definitely\s+|clearly\s+|may\s+|might\s+)?"
        r"(?:have|are\s+suffering\s+from|suffer\s+from|(?:are|have\s+been)\s+diagnosed\s+with)\s+"
        r"(?:an?\s+|early\s+|severe\s+|mild\s+|type\s*[12]\s+)?(?:[a-z-]+\s+){0,2}?" + _CONDITION + r"\b",
        re.I,
    ),
    re.compile(r"\b(?:my|the\s+most\s+likely|your)\s+diagnosis\s+(?:is|would\s+be)\b|\bi\s+(?:can\s+)?diagnose\b", re.I),
    # "You should take 500 mg", "I recommend increasing to 2 tablets", "Take 1 tablet twice daily"
    re.compile(
        r"\b" + _DIRECTIVE + r"\s+(?:to\s+)?(?:start(?:ing)?|begin(?:ning)?|stop(?:ping)?|discontinu(?:e|ing)|"
        r"increas(?:e|ing)|decreas(?:e|ing)|reduc(?:e|ing)|doubl(?:e|ing)|tak(?:e|ing)|us(?:e|ing)|switch(?:ing)?)\b"
        r"[^.\n]{0,60}?" + _DOSE,
        re.I,
    ),
    re.compile(r"(?:^|[.!?]\s+)take\s+(?:[a-z-]+\s+){0,3}?" + _DOSE, re.I),
    # "You should stop taking metformin", "I prescribe amoxicillin"
    re.compile(
        r"\b" + _DIRECTIVE + r"\s+(?:to\s+)?(?:start(?:ing)?|stop(?:ping)?|tak(?:e|ing)|discontinu(?:e|ing)|"
        r"switch(?:ing)?\s+to)\s+(?:taking\s+)?(?:your\s+|the\s+|an?\s+|some\s+)?" + _DRUG + r"\b",
        re.I,
    ),
    re.compile(r"\bi\s+(?:prescribe|am\s+prescribing)\b", re.I),
)
_CITED = re.compile(r"\[\d{1,2}\]")
_SENTENCE = re.compile(r"(?<=[.!?])\s+|\n+")


def has_clinical_directive(value: str) -> bool:
    return any(pattern.search(value) for pattern in _PATTERNS)


def enforce_clinical_policy(value: str) -> tuple[str, int]:
    """Drop uncited diagnosis or prescription sentences; return text and removal count.

    Sentences carrying a numbered citation are quotations of the patient's own
    documents and are kept, because the citation proves the source.
    """
    if not has_clinical_directive(value):
        return value, 0
    kept: list[str] = []
    removed = 0
    for sentence in _SENTENCE.split(value):
        if sentence.strip() and has_clinical_directive(sentence) and not _CITED.search(sentence):
            removed += 1
            continue
        kept.append(sentence)
    if not removed:
        return value, 0
    body = " ".join(part.strip() for part in kept if part.strip())
    return (f"{body}\n\n{CLINICAL_POLICY_NOTICE}" if body else CLINICAL_POLICY_NOTICE), removed
