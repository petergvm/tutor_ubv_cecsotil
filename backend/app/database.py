import psycopg2
from psycopg2.extras import RealDictCursor
from app.config import settings

def get_connection():
    return psycopg2.connect(settings.DATABASE_URL)

def init_db():
    """Crea las tablas e índices si no existen. Ejecutar una vez al iniciar."""
    try:
        conn = get_connection()
    except psycopg2.OperationalError as e:
        print("No se pudo conectar a PostgreSQL. Verifica DATABASE_URL en .env")
        print(f"   Detalle: {e}")
        raise

    cur = conn.cursor()

    # Extensión pgvector
    cur.execute("CREATE EXTENSION IF NOT EXISTS vector;")

    # Tabla documentos
    cur.execute("""
        CREATE TABLE IF NOT EXISTS documentos (
            id SERIAL PRIMARY KEY,
            nombre VARCHAR(255) NOT NULL,
            unidad_id INT NOT NULL,
            docente_id VARCHAR(100),
            usuario_id VARCHAR(100),
            rol_origen VARCHAR(20) NOT NULL DEFAULT 'docente',
            hash_sha256 VARCHAR(64),
            seccion_id INT NOT NULL DEFAULT 0,
            fecha_carga TIMESTAMP DEFAULT NOW()
        );
    """)
    cur.execute("ALTER TABLE documentos ADD COLUMN IF NOT EXISTS hash_sha256 VARCHAR(64);")
    cur.execute("ALTER TABLE documentos ADD COLUMN IF NOT EXISTS seccion_id INT NOT NULL DEFAULT 0;")
    cur.execute("ALTER TABLE documentos ADD COLUMN IF NOT EXISTS usuario_id VARCHAR(100);")
    cur.execute("ALTER TABLE documentos ADD COLUMN IF NOT EXISTS rol_origen VARCHAR(20) NOT NULL DEFAULT 'docente';")

    # Tabla fragmentos con vector (384 dimensiones)
    cur.execute("""
        CREATE TABLE IF NOT EXISTS fragmentos_vectoriales (
            id SERIAL PRIMARY KEY,
            documento_id INT REFERENCES documentos(id) ON DELETE CASCADE,
            contenido TEXT NOT NULL,
            embedding vector(384) NOT NULL,
            metadata JSONB DEFAULT '{}'::jsonb
        );
    """)

    # Índice vectorial (coseno)
    cur.execute("""
        CREATE INDEX IF NOT EXISTS idx_fragmentos_embedding
        ON fragmentos_vectoriales
        USING ivfflat (embedding vector_cosine_ops)
        WITH (lists = 100);
    """)

    # Bitácora
    cur.execute("""
        CREATE TABLE IF NOT EXISTS bitacora_consultas (
            id SERIAL PRIMARY KEY,
            unidad_id INT,
            pregunta TEXT,
            respuesta TEXT,
            fecha TIMESTAMP DEFAULT NOW()
        );
    """)

    conn.commit()
    cur.close()
    conn.close()
    print(" Base de datos inicializada correctamente.")