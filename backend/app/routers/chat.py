from fastapi import APIRouter, HTTPException
from app.schemas import ChatRequest, ChatResponse, Fuente
from app.services.retrieval import buscar_contexto, detectar_modo
from app.services.llm import generar_respuesta
from app.database import get_connection

router = APIRouter(prefix="/chat", tags=["Chat"])

@router.post("/", response_model=ChatResponse)
async def consultar(request: ChatRequest):
    try:
        historial = [m.model_dump() for m in request.historial]
        modo = detectar_modo(request.pregunta, accion=request.accion)

        # 1. Recuperar fragmentos relevantes (docente + apuntes propios si es estudiante)
        fragmentos = buscar_contexto(
            request.pregunta,
            request.unidad_id,
            accion=request.accion,
            historial=historial,
            seccion_id=request.seccion_id,
            usuario_id=request.usuario_id,
            es_docente=request.es_docente,
        )

        # 2. Construir el contexto distinguiendo material docente vs apunte del estudiante
        contexto = "\n\n---\n\n".join(
            f"[{'Tu apunte' if f.get('origen') == 'estudiante' else 'Material docente'}: {f['documento']}]\n{f['contenido']}"
            for f in fragmentos
        ) if fragmentos else ""

        # 3. Llamar a tu función existente con modo e historial
        respuesta = generar_respuesta(
            contexto=contexto,
            pregunta=request.pregunta,
            modo=modo,
            historial=historial,
        )

        # 4. Guardar en bitácora (opcional, pero útil para auditoría)
        conn = get_connection()
        cur = conn.cursor()
        cur.execute(
            "INSERT INTO bitacora_consultas (unidad_id, pregunta, respuesta) VALUES (%s, %s, %s);",
            (request.unidad_id, request.pregunta, respuesta),
        )
        conn.commit()
        cur.close()
        conn.close()

        # 5. Devolver respuesta + fuentes citadas
        fuentes = [
            Fuente(
                documento=f["documento"],
                fragmento=f["contenido"][:200] + "...",
                origen=f.get("origen", "docente"),
            )
            for f in fragmentos
        ]
        return ChatResponse(respuesta=respuesta, fuentes=fuentes)

    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))