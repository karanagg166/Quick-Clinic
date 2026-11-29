"""Provider fallback model builder supporting tool binding and API error recovery."""

from collections.abc import Sequence
from typing import Any

import httpx
from langchain_core.runnables import Runnable

from .providers import get_model


def _fallback_exceptions() -> tuple[type[BaseException], ...]:
    """Collect transient, network, rate-limit, and quota exceptions across providers."""
    excs: list[type[BaseException]] = [
        TimeoutError,
        ConnectionError,
        httpx.TimeoutException,
        httpx.NetworkError,
        httpx.HTTPStatusError,
    ]
    for module_path, attr_names in (
        ("google.genai.errors", ("APIError", "ClientError", "ServerError")),
        ("langchain_google_genai.chat_models", ("ChatGoogleGenerativeAIError",)),
        ("groq", ("APIError", "RateLimitError", "APIConnectionError", "InternalServerError", "APIStatusError")),
        ("cohere.core.api_error", ("ApiError",)),
    ):
        try:
            mod = __import__(module_path, fromlist=list(attr_names))
            for attr in attr_names:
                cls = getattr(mod, attr, None)
                if isinstance(cls, type) and issubclass(cls, BaseException):
                    excs.append(cls)
        except Exception:
            pass
    return tuple(dict.fromkeys(excs))


class BindableFallbackChatModel:
    """Wrap ordered chat models so `.bind_tools(...)` binds each provider before `.with_fallbacks(...)`."""

    def __init__(self, models: Sequence[Any], provider_names: Sequence[str] = ()) -> None:
        if not models:
            raise ValueError("At least one approved AI provider is required")
        self._models = list(models)
        self._provider_names = list(provider_names)
        self.model = getattr(self._models[0], "model", self._provider_names[0] if self._provider_names else "fallback")
        self._exceptions = _fallback_exceptions()

    def _as_runnable(self, models: Sequence[Any]) -> Runnable:
        if len(models) == 1:
            return models[0]
        return models[0].with_fallbacks(
            list(models[1:]),
            exceptions_to_handle=self._exceptions,
        )

    def bind_tools(self, tools: Sequence[Any], **kwargs: Any) -> Runnable:
        bound = [m.bind_tools(tools, **kwargs) for m in self._models]
        return self._as_runnable(bound)

    async def ainvoke(self, input_val: Any, config: Any = None, **kwargs: Any) -> Any:
        return await self._as_runnable(self._models).ainvoke(input_val, config=config, **kwargs)

    def invoke(self, input_val: Any, config: Any = None, **kwargs: Any) -> Any:
        return self._as_runnable(self._models).invoke(input_val, config=config, **kwargs)


def get_fallback_model(
    allowed_providers: Sequence[str],
    *,
    model_factory=get_model,
) -> Any:
    """Build a bindable primary+fallback chat model from configured providers."""
    if not allowed_providers:
        raise ValueError("At least one approved AI provider is required")

    providers = list(dict.fromkeys(allowed_providers))
    models: list[Any] = []
    loaded_names: list[str] = []
    seen_ids: set[int] = set()
    last_err: Exception | None = None

    for provider in providers:
        try:
            m = model_factory(provider)
            if id(m) not in seen_ids:
                seen_ids.add(id(m))
                models.append(m)
                loaded_names.append(provider)
        except ValueError as exc:
            last_err = exc
            continue

    if not models:
        if last_err is not None:
            raise last_err
        raise ValueError("No approved AI providers are configured")

    if len(models) == 1:
        return models[0]
    return BindableFallbackChatModel(models, loaded_names)


PUBLIC_POLICY = (
    "Provide public Quick-Clinic navigation help only. Patients use the dashboard to browse doctors, "
    "manage appointments and upload documents. Do not infer clinic policies, prices or contact details. "
    "Refer clinical questions to a clinician. Do not claim any action has been taken."
)
GREETING = (
    "Hello! I can help you find a doctor, manage appointments or upload documents in Quick-Clinic. "
    "What would you like to do?"
)


class PublicClinicModel:
    """Use free-tier generation for approved public questions without any tool or history data."""

    model = "quick-clinic-public-faq"

    def __init__(self, cloud: Any, *, provider: str = "google"):
        self.cloud = cloud
        self.provider = provider

    def bind_tools(self, tools: Sequence[Any], **kwargs: Any) -> "PublicClinicModel":
        return self

    async def ainvoke(self, messages: Any, *, tier: str = "easy", **kwargs: Any) -> Any:
        from langchain_core.messages import AIMessage, HumanMessage

        from ..security.egress import HANDOFF, public_query
        from .budget import CloudUnavailable
        from .providers import tier_models

        last = messages[-1]
        query = public_query(last.content) if isinstance(last, HumanMessage) and isinstance(last.content, str) else None
        if query is None:
            return AIMessage(content=HANDOFF)
        if query == "Hello":
            # A bare greeting carries no question: answer it without a hosted call.
            return AIMessage(content=GREETING)
        policy = PUBLIC_POLICY
        models = tier_models(self.cloud.settings, tier)
        if self.provider == "groq":
            models = tuple(sorted(models, key=lambda item: item[0] != "groq"))
        for provider, model in dict.fromkeys(models):
            try:
                answer = await self.cloud.generate(provider, model, policy, query)
                return AIMessage(
                    content=answer.text,
                    response_metadata={"provider": provider, "model": model},
                    usage_metadata={
                        "input_tokens": answer.input_tokens, "output_tokens": answer.output_tokens,
                        "total_tokens": answer.input_tokens + answer.output_tokens,
                        "input_token_details": {"cache_read": answer.cached_tokens},
                    },
                )
            except CloudUnavailable:
                continue
        return AIMessage(content=HANDOFF)
