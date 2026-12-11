from app.database import get_connection
from app.services.embeddings import generar_embedding

TOP_K_DEFAULT = 5
TOP_K_RESUMEN = 25
TOP_K_CUESTIONARIO = 20
TOP_K_IDEAS = 15


def detectar_modo(pregunta: str, accion: str = None) -> str:
    """Clasifica la intención de la consulta por acción explícita o palabras clave."""
    if accion in ("resumen", "cuestionario", "ideas"):
        return accion
    p = pregunta.lower()
    if any(w in p for w in ["resumen", "resume", "sintetiza", "sintetizar", "síntesis"]):
        return "resumen"
    if any(w in p for w in ["cuestionario", "examen", "preguntas de repaso", "quiz"]):
        return "cuestionario"
    if any(w in p for w in ["ideas principales", "puntos clave", "conceptos clave"]):
        return "ideas"
    return "consulta"


def top_k_para_modo(modo: str) -> int:
    return {
        "resumen": TOP_K_RESUMEN,
        "cuestionario": TOP_K_CUESTIONARIO,
        "ideas": TOP_K_IDEAS,
    }.get(modo, TOP_K_DEFAULT)


def _construir_consulta_tema(pregunta: str, modo: str, historial: list = None) -> tuple:
    """Determina si la búsqueda debe enfocarse en un tema específico o abarcar el material general."""
    mensajes_usuario = [
        m.get("content", "").strip()
        for m in (historial or [])
        if m.get("role") == "user" and m.get("content", "").strip()
    ]

    frases_genericas = (
        "hazme un resumen del material",
        "hazme un resumen general",
        "genera un cuestionario de 5 preguntas con respuestas sobre el tema que estamos abordando",
        "genera un cuestionario de 5 preguntas con respuestas sobre el material",
        "extrae las ideas principales del material",
        "extrae las ideas principales sobre el tema que estamos abordando",
    )
    p_lower = pregunta.lower().strip()
    es_solicitud_generica = any(p_lower.startswith(f) for f in frases_genericas)

    if modo in ("resumen", "ideas", "cuestionario"):
        if mensajes_usuario and es_solicitud_generica:
            # Enfocar la búsqueda vectorial en el tema que se viene conversando
            return (" ".join(mensajes_usuario[-2:]), True)
        if not es_solicitud_generica:
            # El usuario indicó explícitamente un tema en la pregunta
            return (pregunta, True)
        # Sin tema previo ni tema explícito: vista general de la unidad
        return (pregunta, False)

    # En consultas normales, enriquecer con el último mensaje de usuario si la pregunta es muy corta
    if mensajes_usuario and len(p_lower.split()) <= 4:
        return (f"{mensajes_usuario[-1]} {pregunta}", True)
    return (pregunta, True)


def buscar_contexto(
    pregunta: str,
    unidad_id: int,
    top_k: int = None,
    accion: str = None,
    historial: list = None,
    seccion_id: int = None,
    usuario_id: str = None,
    es_docente: bool = False,
) -> list:
    """
    Si top_k es None, se calcula automáticamente según la intención de la pregunta.
    Cuando se indica seccion_id, filtra los fragmentos por esa sección.
    Para estudiantes, combina material del docente + sus propios apuntes privados.
    """
    modo = detectar_modo(pregunta, accion=accion)
    if top_k is None:
        top_k = top_k_para_modo(modo)

    consulta_busqueda, usar_similitud = _construir_consulta_tema(pregunta, modo, historial)

    conn = get_connection()
    cur = conn.cursor()

    base_params = [unidad_id]
    if seccion_id is not None:
        if not es_docente and usuario_id:
            filtro_sql = (
                " AND ((COALESCE(d.rol_origen, 'docente') = 'docente' AND COALESCE(d.seccion_id, 0) = %s)"
                " OR (d.rol_origen = 'estudiante' AND d.usuario_id = %s AND COALESCE(d.seccion_id, 0) IN (%s, -1)))"
            )
            base_params.extend([seccion_id, str(usuario_id), seccion_id])
        else:
            filtro_sql = " AND COALESCE(d.rol_origen, 'docente') = 'docente' AND COALESCE(d.seccion_id, 0) = %s"
            base_params.append(seccion_id)
    else:
        if not es_docente and usuario_id:
            filtro_sql = " AND (COALESCE(d.rol_origen, 'docente') = 'docente' OR (d.rol_origen = 'estudiante' AND d.usuario_id = %s))"
            base_params.append(str(usuario_id))
        else:
            filtro_sql = " AND COALESCE(d.rol_origen, 'docente') = 'docente'"

    if not usar_similitud:
        params = list(base_params) + [top_k]
        cur.execute(
            f"""
            SELECT f.contenido, d.nombre, f.metadata, COALESCE(d.rol_origen, 'docente') AS rol_origen
            FROM fragmentos_vectoriales f
            JOIN documentos d ON d.id = f.documento_id
            WHERE d.unidad_id = %s{filtro_sql}
            ORDER BY CASE WHEN COALESCE(d.rol_origen, 'docente') = 'docente' THEN 0 ELSE 1 END,
                     d.id ASC, COALESCE((f.metadata->>'pagina')::int, 0) ASC
            LIMIT %s;
            """,
            tuple(params),
        )
    else:
        vector = generar_embedding(consulta_busqueda)
        params = list(base_params) + [vector, top_k]
        cur.execute(
            f"""
            SELECT f.contenido, d.nombre, f.metadata, COALESCE(d.rol_origen, 'docente') AS rol_origen
            FROM fragmentos_vectoriales f
            JOIN documentos d ON d.id = f.documento_id
            WHERE d.unidad_id = %s{filtro_sql}
            ORDER BY f.embedding <=> %s::vector
            LIMIT %s;
            """,
            tuple(params),
        )

    filas = cur.fetchall()
    cur.close()
    conn.close()

    return [
        {"contenido": f[0], "documento": f[1], "metadata": f[2], "origen": f[3]}
        for f in filas
    ]


def listar_documentos_por_unidad(
    unidad_id: int,
    seccion_id: int = None,
    rol_origen: str = "docente",
    usuario_id: str = None,
) -> list:
    conn = get_connection()
    cur = conn.cursor()
    filtro_seccion = " AND COALESCE(d.seccion_id, 0) = %s" if seccion_id is not None else ""
    filtro_rol = " AND COALESCE(d.rol_origen, 'docente') = %s"
    params = [unidad_id]
    if seccion_id is not None:
        params.append(seccion_id)
    params.append(rol_origen)
    if rol_origen == "estudiante" and usuario_id:
        filtro_rol += " AND d.usuario_id = %s"
        params.append(str(usuario_id))

    cur.execute(
        f"""
        SELECT d.id, d.nombre, d.docente_id, d.usuario_id,
               COALESCE(d.rol_origen, 'docente') AS rol_origen,
               d.fecha_carga,
               COALESCE(d.seccion_id, 0) AS seccion_id,
               COUNT(f.id) AS chunks
        FROM documentos d
        LEFT JOIN fragmentos_vectoriales f ON f.documento_id = d.id
        WHERE d.unidad_id = %s{filtro_seccion}{filtro_rol}
        GROUP BY d.id
        ORDER BY d.fecha_carga DESC;
        """,
        tuple(params),
    )
    filas = cur.fetchall()
    cur.close()
    conn.close()
    return [
        {
            "id": f[0],
            "nombre": f[1],
            "docente_id": f[2],
            "usuario_id": f[3],
            "rol_origen": f[4],
            "fecha_carga": f[5].isoformat() if f[5] else None,
            "seccion_id": f[6],
            "chunks": f[7],
        }
        for f in filas
    ]


def eliminar_documento(documento_id: int, usuario_id: str = None, es_admin: bool = False) -> bool:
    conn = get_connection()
    cur = conn.cursor()
    if usuario_id is not None and not es_admin:
        cur.execute("SELECT usuario_id FROM documentos WHERE id = %s;", (documento_id,))
        row = cur.fetchone()
        if not row:
            cur.close()
            conn.close()
            return False
        if row[0] is not None and str(row[0]) != str(usuario_id):
            cur.close()
            conn.close()
            raise PermissionError("Solo quien subió este documento o un administrador puede eliminarlo.")

    cur.execute("DELETE FROM documentos WHERE id = %s;", (documento_id,))
    eliminado = cur.rowcount > 0
    conn.commit()
    cur.close()
    conn.close()
    return eliminado