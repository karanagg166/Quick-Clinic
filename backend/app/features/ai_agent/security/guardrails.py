"""Request-boundary validation for Quick-Clinic AI agent messages."""

from fastapi import HTTPException

from app.core.config import get_settings

from .input_guard import clean_message


def validate_user_message(message: str) -> str:
    """Reject oversized and empty requests before opening a conversation."""

    if not isinstance(message, str):
        raise HTTPException(status_code=400, detail="Message must be a string")
    if len(message) > get_settings().ai_input_max_chars:
        raise HTTPException(status_code=413, detail="Message exceeds the allowed length")
    message = clean_message(message)
    if not message:
        raise HTTPException(status_code=400, detail="Message cannot be empty")
    return message
