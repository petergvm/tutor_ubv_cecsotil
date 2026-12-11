from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.database import init_db
from app.routers import ingest, chat, documentos


app = FastAPI(title="Tutor IA CECSOTIL", version="1.0.0")

# CORS para permitir llamadas desde Moodle
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # En producción: ["http://tu-moodle.ubv.edu.ve"]
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(ingest.router)
app.include_router(chat.router)
app.include_router(documentos.router) 

@app.on_event("startup")
def startup():
    init_db()
    print("Backend Tutor IA iniciado y DB verificada.")

@app.get("/")
def root():
    return {"status": "ok", "servicio": "Tutor IA CECSOTIL"}