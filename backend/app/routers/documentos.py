from fastapi import APIRouter, HTTPException, Query
from typing import List
from pydantic import BaseModel
from app.services.retrieval import listar_documentos_por_unidad, eliminar_documento

router = APIRouter(prefix="/documentos", tags=["Documentos"])


class DocumentoInfo(BaseModel):
    id: int
    nombre: str
    docente_id: str | None
    usuario_id: str | None = None
    rol_origen: str = "docente"
    fecha_carga: str | None
    seccion_id: int = 0
    chunks: int


@router.get("/", response_model=List[DocumentoInfo])
async def listar(
    unidad_id: int = Query(..., description="ID de la unidad curricular"),
    seccion_id: int | None = Query(None, description="Número de sección del curso"),
    rol_origen: str = Query("docente", description="docente o estudiante"),
    usuario_id: str | None = Query(None, description="ID de usuario en Moodle"),
):
    return listar_documentos_por_unidad(
        unidad_id,
        seccion_id=seccion_id,
        rol_origen=rol_origen,
        usuario_id=usuario_id,
    )


@router.delete("/{documento_id}")
async def eliminar(
    documento_id: int,
    usuario_id: str | None = Query(None, description="ID de usuario que solicita eliminar"),
    es_admin: bool = Query(False, description="Si es administrador del sitio"),
):
    try:
        eliminado = eliminar_documento(documento_id, usuario_id=usuario_id, es_admin=es_admin)
    except PermissionError as pe:
        raise HTTPException(status_code=403, detail=str(pe))
    if not eliminado:
        raise HTTPException(status_code=404, detail="Documento no encontrado.")
    return {"status": "ok", "mensaje": "Documento eliminado correctamente."}