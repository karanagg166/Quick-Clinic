
"""Basic input and tool-output guardrails for Quick-Clinic AI agents."""

from typing import Any

from fastapi import HTTPException

from app.core.config import get_settings

from .input_guard import clean_message


MAX_TOOL_RESULT_LENGTH = 16000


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


def validate_tool_result(result: Any) -> Any:
    """Reject oversized tool responses before LLM processing."""

    if isinstance(result, str):
        size = len(result)
    else:
        import json

        try:
            size = len(json.dumps(result, default=str))
        except (TypeError, ValueError) as exc:
            raise ValueError(
                "Tool result cannot be serialized"
            ) from exc

    if size > MAX_TOOL_RESULT_LENGTH:
        raise ValueError(
            "Tool result exceeds the allowed size"
        )

    return result
