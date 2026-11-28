"""Build a model-versioned index from the public routing examples."""

import asyncio
import json

from app.core.config import get_settings
from app.features.ai_agent.models.providers import FreeCloud
from app.features.ai_agent.routing.route_prototypes import PROTOTYPES


async def main() -> None:
    settings = get_settings()
    if not settings.ai_free_tier_confirmed:
        raise SystemExit("Verify the Gemini project uses only the free tier and set AI_FREE_TIER_CONFIRMED=true")
    if not settings.gemini_key:
        raise SystemExit("GEMINI_API_KEY is required")
    cloud = FreeCloud()
    vectors: dict = {}
    remaining = sum(map(len, PROTOTYPES.values()))
    for route, examples in PROTOTYPES.items():
        vectors[route] = []
        for example in examples:
            vectors[route].append(await cloud.embed(example))
            remaining -= 1
            if remaining:
                await asyncio.sleep(60 / settings.ai_gemini_limits[0])
    path = settings.ai_route_embeddings_path
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps({"model": settings.ai_embedding_model, "prototypes": vectors}, separators=(",", ":")))
    tmp.replace(path)


if __name__ == "__main__":
    asyncio.run(main())
