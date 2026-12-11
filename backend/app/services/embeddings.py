from sentence_transformers import SentenceTransformer
from app.config import settings

_model = None

def get_model():
    global _model
    if _model is None:
        _model = SentenceTransformer(settings.EMBEDDING_MODEL)
    return _model

def generar_embedding(texto: str) -> list:
    """Devuelve un vector de 384 dimensiones."""
    model = get_model()
    return model.encode(texto, normalize_embeddings=True).tolist()

def generar_embeddings_lote(textos: list) -> list:
    model = get_model()
    vectores = model.encode(textos, normalize_embeddings=True, show_progress_bar=False)
    return [v.tolist() for v in vectores]