-- Habilitar pgvector (por si acaso, tu init_db lo volverá a intentar de forma idempotente)
CREATE EXTENSION IF NOT EXISTS vector;

-- Habilitar extensiones útiles
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS pg_trgm;