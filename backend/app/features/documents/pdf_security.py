"""Sanitize the PDF object graph before storing any user-supplied bytes."""

import io

import pikepdf
from fastapi import HTTPException

from .storage import MAX_FILE_BYTES, InvalidPdf, read_pdf_structure

_ACTION_KEYS = frozenset({
    "/JavaScript", "/JS", "/OpenAction", "/AA", "/Launch", "/RichMedia",
    "/RichMediaContent", "/RichMediaSettings", "/SubmitForm", "/EmbeddedFiles",
    "/EF", "/XFA", "/AF",
})
_ACTIVE_ANNOTATIONS = frozenset({"/RichMedia", "/Screen", "/Movie", "/Sound", "/3D", "/FileAttachment"})
_MAX_OBJECTS = 20_000
_MAX_DEPTH = 64


def _strip(value, seen: set[tuple[int, int]], depth: int) -> int:
    if depth > _MAX_DEPTH:
        raise InvalidPdf("PDF object nesting limit exceeded")
    if not isinstance(value, (pikepdf.Dictionary, pikepdf.Array, pikepdf.Stream)):
        return 0
    if value.is_indirect:
        if value.objgen in seen:
            return 0
        seen.add(value.objgen)
    removed = 0
    if isinstance(value, pikepdf.Array):
        for idx in reversed(range(len(value))):
            item = value[idx]
            if isinstance(item, pikepdf.Dictionary) and str(item.get("/Subtype")) in _ACTIVE_ANNOTATIONS:
                del value[idx]
                removed += 1
            else:
                removed += _strip(item, seen, depth + 1)
        return removed
    for key in list(value.keys()):
        item = value[key]
        action = key == "/A" and isinstance(item, pikepdf.Dictionary) and "/S" in item
        if key in _ACTION_KEYS or action:
            del value[key]
            removed += 1
        else:
            removed += _strip(item, seen, depth + 1)
    return removed


def sanitize_pdf(data: bytes) -> tuple[bytes, int]:
    """Reject invalid structure and return the sanitized bytes and removal count."""
    if not data.startswith(b"%PDF-") or len(data) > MAX_FILE_BYTES:
        raise HTTPException(400, "Unsupported file type or file signature mismatch")
    try:
        read_pdf_structure(data)
        with pikepdf.open(io.BytesIO(data), attempt_recovery=False) as pdf:
            if len(pdf.objects) > _MAX_OBJECTS:
                raise InvalidPdf("PDF object limit exceeded")
            removed = _strip(pdf.Root, set(), 0)
            if not removed:
                return data, 0
            # qpdf writes only the reachable document graph. Removed actions and
            # attachments must never survive as orphaned objects in storage.
            output = io.BytesIO()
            pdf.save(output)
            sanitized = output.getvalue()
            if len(sanitized) > MAX_FILE_BYTES:
                raise InvalidPdf("Sanitized PDF exceeds the file size limit")
            return sanitized, removed
    except (InvalidPdf, pikepdf.PdfError, ValueError, TypeError, KeyError, RuntimeError):
        raise HTTPException(400, "Invalid, encrypted, or active PDF document") from None
