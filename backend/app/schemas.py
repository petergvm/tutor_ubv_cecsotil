from pydantic import BaseModel
from typing import List, Optional

class MensajeHistorial(BaseModel):
    role: str
    content: str

class ChatRequest(BaseModel):
    pregunta: str
    unidad_id: int
    seccion_id: Optional[int] = None
    usuario_id: Optional[str] = None
    es_docente: bool = False
    accion: Optional[str] = None
    historial: List[MensajeHistorial] = []

class Fuente(BaseModel):
    documento: str
    fragmento: str
    origen: str = "docente"

class ChatResponse(BaseModel):
    respuesta: str
    fuentes: List[Fuente]

class IngestResponse(BaseModel):
    status: str
    documento_id: int
    chunks: int
    seccion_id: Optional[int] = None
    rol_origen: str = "docente"
    mensaje: str = ""

