"""Bounded HTTP adapters for the Quick-Clinic free-tier models."""

import json
import math
import re
from dataclasses import dataclass
from functools import lru_cache
from typing import Any

import httpx

from app.core.config import Settings, get_settings

from ..security.egress import assert_egress_allowed
from .budget import CloudBudget, CloudUnavailable

GROQ = "https://api.groq.com/openai/v1"
GEMINI = "https://generativelanguage.googleapis.com/v1beta"
EMBEDDING_DIMENSION = 768


@dataclass(frozen=True, slots=True)
class Generation:
    text: str
    input_tokens: int
    output_tokens: int
    cached_tokens: int


@lru_cache(maxsize=1)
def provider_budget() -> CloudBudget:
    return CloudBudget(get_settings())


def normalize_vector(values: list[float]) -> list[float]:
    if len(values) != EMBEDDING_DIMENSION or any(type(v) not in (int, float) or not math.isfinite(v) for v in values):
        raise CloudUnavailable("Invalid embedding")
    norm = math.hypot(*values)
    if not math.isfinite(norm) or norm <= 0:
        raise CloudUnavailable("Invalid embedding norm")
    return [value / norm for value in values]


class FreeCloud:
    """The application decides whether a payload is eligible before invoking this adapter."""

    def __init__(
        self,
        settings: Settings | None = None,
        *,
        client: httpx.AsyncClient | None = None,
        budget: CloudBudget | None = None,
    ):
        self.settings = settings or get_settings()
        self.client = client
        self.budget = budget or (CloudBudget(self.settings) if settings else provider_budget())

    @property
    def version(self) -> str:
        return f"{self.settings.ai_prompt_guard_model}:{self.settings.ai_prompt_guard_fallback}:windows-v1"

    async def _request(
        self, provider: str, model: str, action: str, payload: dict[str, Any], *,
        timeout: float, limits: tuple[int, int, int, int], tokens: int,
    ) -> dict[str, Any]:
        if not self.settings.ai_free_tier_confirmed:
            raise CloudUnavailable("Free-tier project settings are not confirmed")
        if not re.fullmatch(r"[A-Za-z0-9_./-]+", model) or ".." in model:
            raise CloudUnavailable("Invalid model configuration")
        if provider == "groq":
            if not self.settings.groq_api_key:
                raise CloudUnavailable("Groq key unavailable")
            url = f"{GROQ}/chat/completions"
            headers = {"Authorization": f"Bearer {self.settings.groq_api_key}"}
            payload = {"model": model, **payload}
        else:
            if not self.settings.gemini_key:
                raise CloudUnavailable("Gemini key unavailable")
            url = f"{GEMINI}/models/{model}:{action}"
            headers = {"x-goog-api-key": self.settings.gemini_key}

        async def send(client: httpx.AsyncClient) -> dict[str, Any]:
            response = await client.post(url, headers=headers, json=payload, timeout=timeout)
            response.raise_for_status()
            try:
                result = response.json()
            except ValueError:
                raise CloudUnavailable("Invalid provider response") from None
            if not isinstance(result, dict):
                raise CloudUnavailable("Invalid provider response")
            return result

        async def operation() -> dict[str, Any]:
            if self.client is not None:
                return await send(self.client)
            async with httpx.AsyncClient(follow_redirects=False, trust_env=False) as client:
                return await send(client)

        return await self.budget.run(provider, model, limits, tokens, timeout, operation)

    async def injection_score(self, content: str) -> float:
        settings = self.settings
        assert_egress_allowed(content)
        for model in (settings.ai_prompt_guard_model, settings.ai_prompt_guard_fallback):
            try:
                body = await self._request(
                    "groq", model, "classify",
                    {"messages": [{"role": "user", "content": content}], "temperature": 0.0},
                    timeout=settings.ai_guard_timeout, limits=settings.ai_prompt_guard_limits,
                    tokens=len(content.encode("utf-8")) + 16,
                )
                score = float(body["choices"][0]["message"]["content"])
                if 0 <= score <= 1:
                    return score
            except (CloudUnavailable, ValueError, TypeError, KeyError, IndexError):
                continue
        raise CloudUnavailable("Prompt Guard is unavailable")

    async def embed(self, query: str) -> list[float]:
        s = self.settings
        assert_egress_allowed(query)
        body = await self._request(
            "gemini", s.ai_embedding_model, "embedContent",
            {"content": {"parts": [{"text": query}]}, "taskType": "RETRIEVAL_QUERY",
             "outputDimensionality": EMBEDDING_DIMENSION},
            timeout=s.ai_embedding_timeout, limits=s.ai_gemini_limits,
            tokens=len(query.encode("utf-8")),
        )
        try:
            return normalize_vector(body["embedding"]["values"])
        except (KeyError, TypeError, ValueError, OverflowError):
            raise CloudUnavailable("Invalid embedding response") from None

    async def classify_json(
        self, policy: str, value: str, schema: dict[str, Any], *, purpose: str
    ) -> dict[str, Any]:
        s = self.settings
        assert_egress_allowed(value)
        tokens = len((value + policy).encode("utf-8")) + 512
        try:
            if purpose == "safety":
                body = await self._request(
                    "groq", s.ai_safeguard_model, "classify",
                    {"messages": [{"role": "system", "content": policy}, {"role": "user", "content": value}],
                     "temperature": 0.0, "max_completion_tokens": 512, "response_format": {
                         "type": "json_schema", "json_schema": {"name": "safety", "strict": False, "schema": schema}
                     }},
                    timeout=s.ai_guard_timeout, limits=s.ai_safeguard_limits, tokens=tokens,
                )
                result = json.loads(body["choices"][0]["message"]["content"])
            else:
                model = s.ai_easy_model if purpose == "domain" else s.ai_judge_model
                body = await self._request(
                    "gemini", model, "generateContent",
                    {"systemInstruction": {"parts": [{"text": policy}]},
                     "contents": [{"role": "user", "parts": [{"text": value}]}],
                     "generationConfig": {"temperature": 0.0, "maxOutputTokens": 512,
                                          "responseMimeType": "application/json", "responseJsonSchema": schema}},
                    timeout=s.ai_guard_timeout, limits=s.ai_gemini_limits, tokens=tokens,
                )
                result = json.loads(body["candidates"][0]["content"]["parts"][-1]["text"])
        except (KeyError, IndexError, ValueError, TypeError):
            raise CloudUnavailable("Invalid classifier response") from None
        if not isinstance(result, dict):
            raise CloudUnavailable("Invalid classifier response")
        props = schema.get("properties") or {}
        if any(key not in result for key in schema.get("required", ())):
            raise CloudUnavailable("Classifier response is missing required fields")
        if schema.get("additionalProperties") is False and result.keys() - props.keys():
            raise CloudUnavailable("Classifier response contains unexpected fields")
        if any(spec.get("type") == "boolean" and key in result and type(result[key]) is not bool
               for key, spec in props.items()):
            raise CloudUnavailable("Invalid classifier response types")
        return result

    async def generate(self, provider: str, model: str, policy: str, value: str) -> Generation:
        s = self.settings
        assert_egress_allowed(value)
        tokens = len((policy + value).encode("utf-8")) + 1024
        if provider == "groq":
            payload = {
                "messages": [{"role": "system", "content": policy}, {"role": "user", "content": value}],
                "temperature": 0.0, "max_completion_tokens": 1024,
            }
        else:
            payload = {
                "systemInstruction": {"parts": [{"text": policy}]},
                "contents": [{"role": "user", "parts": [{"text": value}]}],
                "generationConfig": {"temperature": 0.0, "maxOutputTokens": 1024},
            }
        body = await self._request(
            provider, model, "generateContent", payload, timeout=s.ai_generation_timeout,
            limits=s.ai_groq_chat_limits if provider == "groq" else s.ai_gemini_limits, tokens=tokens,
        )
        try:
            value = (
                body["choices"][0]["message"]["content"] if provider == "groq"
                else body["candidates"][0]["content"]["parts"][-1]["text"]
            )
        except (KeyError, IndexError, TypeError):
            raise CloudUnavailable("Invalid generation response") from None
        if not isinstance(value, str) or not value.strip():
            raise CloudUnavailable("Empty generation response")
        if provider == "groq":
            usage = body.get("usage") or {}
            counts = (usage.get("prompt_tokens"), usage.get("completion_tokens"),
                      (usage.get("prompt_tokens_details") or {}).get("cached_tokens"))
        else:
            usage = body.get("usageMetadata") or {}
            counts = (usage.get("promptTokenCount"), usage.get("candidatesTokenCount"),
                      usage.get("cachedContentTokenCount"))
        input_tokens, output_tokens, cached_tokens = (v if type(v) is int and v >= 0 else 0 for v in counts)
        return Generation(value.strip(), input_tokens, output_tokens, cached_tokens)


def tier_models(settings: Settings, tier: str) -> tuple[tuple[str, str], ...]:
    if tier == "complex":
        return (("groq", settings.ai_complex_model), ("gemini", settings.ai_medium_model))
    first, second = (
        (settings.ai_medium_model, settings.ai_medium_fallback) if tier == "medium"
        else (settings.ai_easy_model, settings.ai_easy_fallback)
    )
    return (("gemini", first), ("gemini", second), ("groq", settings.ai_groq_easy_model))


def get_model(provider: str = "google") -> Any:
    from .fallback import PublicClinicModel

    if provider not in {"google", "groq"}:
        raise ValueError("Unsupported free-tier provider")
    return PublicClinicModel(FreeCloud(), provider=provider)
