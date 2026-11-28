"""Bounded scripted-user driver for conversation tests."""

from collections.abc import Awaitable, Callable


async def simulate(messages: list[str], reply: Callable[[str], Awaitable[str]], *, max_turns: int = 8):
    history = []
    for message in messages[:max_turns]:
        if message == "STOP":
            break
        history.append((message, await reply(message)))
    return history
