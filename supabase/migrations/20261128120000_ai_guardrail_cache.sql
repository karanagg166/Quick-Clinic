CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE ai_semantic_cache (
    id uuid PRIMARY KEY,
    scope text NOT NULL,
    user_id text,
    user_role text NOT NULL,
    query_text text NOT NULL,
    query_embedding vector(768) NOT NULL,
    response_payload jsonb NOT NULL,
    prompt_version text NOT NULL,
    corpus_version text NOT NULL,
    hit_count integer NOT NULL DEFAULT 0,
    created_at timestamp(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    expires_at timestamp(3) NOT NULL,
    CONSTRAINT ai_semantic_cache_scope_check CHECK (
        (scope = 'global' AND user_id IS NULL) OR (scope = 'private' AND user_id IS NOT NULL)
    ),
    CONSTRAINT ai_semantic_cache_role_check CHECK (user_role IN ('patient', 'doctor', 'admin'))
);

CREATE INDEX ai_semantic_cache_partition_idx ON ai_semantic_cache
    (scope, user_role, user_id, prompt_version, corpus_version, expires_at);
CREATE INDEX ai_semantic_cache_embedding_hnsw ON ai_semantic_cache
    USING hnsw (query_embedding vector_cosine_ops);

CREATE TABLE ai_chunk_scan (
    chunk_hash text NOT NULL,
    prompt_guard_version text NOT NULL,
    verdict boolean NOT NULL,
    score double precision NOT NULL CHECK (score BETWEEN 0 AND 1),
    PRIMARY KEY (chunk_hash, prompt_guard_version)
);

ALTER TABLE ai_semantic_cache ENABLE ROW LEVEL SECURITY;
ALTER TABLE ai_chunk_scan ENABLE ROW LEVEL SECURITY;
