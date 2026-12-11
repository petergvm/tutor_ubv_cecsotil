import os
import tempfile
from fastapi import APIRouter, UploadFile, File, Form, HTTPException
from app.services.ingestion import procesar_documento
from app.schemas import IngestResponse

router = APIRouter(prefix="/ingest", tags=["Ingesta"])

@router.post("/", response_model=IngestResponse)
async def subir_documento(
    file: UploadFile = File(...),
    unidad_id: int = Form(...),
    docente_id: str = Form(None),
    seccion_id: int = Form(0),
    usuario_id: str = Form(None),
    rol_origen: str = Form("docente"),
):
    if not file.filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Solo se aceptan archivos PDF.")

    # Guardar temporalmente
    with tempfile.NamedTemporaryFile(delete=False, suffix=".pdf") as tmp:
        contenido = await file.read()
        tmp.write(contenido)
        ruta_tmp = tmp.name

    try:
        resultado = procesar_documento(
            ruta_pdf=ruta_tmp,
            nombre=file.filename,
            unidad_id=unidad_id,
            docente_id=docente_id,
            seccion_id=seccion_id,
            usuario_id=usuario_id,
            rol_origen=rol_origen,
        )
        return IngestResponse(**resultado)
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        os.unlink(ruta_tmp)