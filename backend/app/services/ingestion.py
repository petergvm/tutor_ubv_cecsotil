import hashlib
import json
import pymupdf
from app.database import get_connection
from app.services.embeddings import generar_embeddings_lote

CHUNK_SIZE = 500
CHUNK_OVERLAP = 50


def calcular_hash_archivo(ruta: str) -> str:
    sha = hashlib.sha256()
    with open(ruta, "rb") as f:
        for bloque in iter(lambda: f.read(8192), b""):
            sha.update(bloque)
    return sha.hexdigest()


def extraer_texto_pdf(ruta_pdf: str) -> list:
    doc = pymupdf.open(ruta_pdf)
    paginas = []
    for i, page in enumerate(doc):
        texto = page.get_text().strip()
        if texto:
            paginas.append({"pagina": i + 1, "texto": texto})
    doc.close()
    return paginas


def dividir_en_chunks(texto: str, size: int = CHUNK_SIZE, overlap: int = CHUNK_OVERLAP) -> list:
    chunks = []
    start = 0
    while start < len(texto):
        end = start + size
        chunk = texto[start:end].strip()
        if chunk:
            chunks.append(chunk)
        start += size - overlap
    return chunks


def procesar_documento(
    ruta_pdf: str,
    nombre: str,
    unidad_id: int,
    docente_id: str = None,
    seccion_id: int = 0,
    usuario_id: str = None,
    rol_origen: str = "docente",
) -> dict:
    rol_origen = "estudiante" if rol_origen == "estudiante" else "docente"
    hash_pdf = calcular_hash_archivo(ruta_pdf)
    print(f"[INGEST] hash={hash_pdf[:16]}... seccion={seccion_id} rol={rol_origen} usuario={usuario_id}")

    conn = get_connection()
    cur = conn.cursor()

    # 0. Límite de 1 archivo de apuntes por estudiante en el curso
    if rol_origen == "estudiante":
        if not usuario_id:
            cur.close()
            conn.close()
            raise ValueError("Se requiere usuario_id para subir apuntes de estudiante.")
        cur.execute(
            """SELECT COUNT(*) FROM documentos
               WHERE unidad_id = %s AND rol_origen = 'estudiante' AND usuario_id = %s;""",
            (unidad_id, str(usuario_id)),
        )
        if cur.fetchone()[0] >= 1:
            cur.close()
            conn.close()
            raise ValueError("Solo se permite 1 archivo PDF de apuntes por estudiante en este curso. Elimina el actual para subir otro.")

    # 1. Deduplicación por unidad, sección y origen
    if rol_origen == "estudiante":
        cur.execute(
            """SELECT id, nombre FROM documentos
               WHERE hash_sha256 = %s AND unidad_id = %s AND COALESCE(seccion_id, 0) = %s
                 AND rol_origen = 'estudiante' AND usuario_id = %s;""",
            (hash_pdf, unidad_id, seccion_id, str(usuario_id)),
        )
    else:
        cur.execute(
            """SELECT id, nombre FROM documentos
               WHERE hash_sha256 = %s AND unidad_id = %s AND COALESCE(seccion_id, 0) = %s
                 AND COALESCE(rol_origen, 'docente') = 'docente';""",
            (hash_pdf, unidad_id, seccion_id),
        )
    existente = cur.fetchone()
    if existente:
        cur.close()
        conn.close()
        print(f"[INGEST] DUPLICADO detectado: id={existente[0]} nombre='{existente[1]}'")
        return {
            "status": "duplicado",
            "documento_id": existente[0],
            "chunks": 0,
            "seccion_id": seccion_id,
            "rol_origen": rol_origen,
            "mensaje": f"El documento '{existente[1]}' ya existe en esta sección. No se duplicó.",
        }

    # 2. Extraer texto
    paginas = extraer_texto_pdf(ruta_pdf)
    if not paginas:
        cur.close()
        conn.close()
        raise ValueError("El PDF no contiene texto extraíble.")

    todos_chunks = []
    metadatos = []
    for p in paginas:
        for c in dividir_en_chunks(p["texto"]):
            todos_chunks.append(c)
            metadatos.append({"pagina": p["pagina"]})

    if not todos_chunks:
        cur.close()
        conn.close()
        raise ValueError("No se generaron fragmentos del PDF.")

    # 3. Embeddings
    vectores = generar_embeddings_lote(todos_chunks)

    # 4. Insertar documento CON hash, seccion_id, usuario_id y rol_origen
    cur.execute(
        """INSERT INTO documentos (nombre, unidad_id, docente_id, usuario_id, rol_origen, hash_sha256, seccion_id)
           VALUES (%s, %s, %s, %s, %s, %s, %s) RETURNING id;""",
        (nombre, unidad_id, docente_id, str(usuario_id) if usuario_id is not None else None, rol_origen, hash_pdf, seccion_id),
    )
    documento_id = cur.fetchone()[0]

    # 5. Insertar chunks
    for chunk, vector, meta in zip(todos_chunks, vectores, metadatos):
        cur.execute(
            """INSERT INTO fragmentos_vectoriales (documento_id, contenido, embedding, metadata)
               VALUES (%s, %s, %s::vector, %s::jsonb);""",
            (documento_id, chunk, vector, json.dumps(meta)),
        )

    conn.commit()
    cur.close()
    conn.close()

    print(f"[INGEST] OK documento_id={documento_id} seccion={seccion_id} rol={rol_origen} chunks={len(todos_chunks)}")
    return {
        "status": "ok",
        "documento_id": documento_id,
        "chunks": len(todos_chunks),
        "seccion_id": seccion_id,
        "rol_origen": rol_origen,
        "mensaje": f"Documento '{nombre}' procesado correctamente.",
    }