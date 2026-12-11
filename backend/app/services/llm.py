# backend/app/services/llm.py
import os
from openai import OpenAI
from dotenv import load_dotenv

load_dotenv()  # Carga las variables desde .env

client = OpenAI(
    base_url="https://openrouter.ai/api/v1",
    api_key=os.getenv("OPENROUTER_API_KEY"),  # Asegúrate de tener esta variable en .env
)

def generar_respuesta(
    contexto: str,
    pregunta: str,
    usar_razonamiento: bool = False,
    modo: str = "consulta",
    historial: list = None,
) -> str:
    if modo == "consulta":
        pregunta_lower = pregunta.lower()
        if any(w in pregunta_lower for w in ["resumen", "resume", "sintetiza", "síntesis"]):
            modo = "resumen"
        elif any(w in pregunta_lower for w in ["ideas principales", "puntos clave", "conceptos clave"]):
            modo = "ideas"
        elif any(w in pregunta_lower for w in ["cuestionario", "examen", "preguntas de repaso", "quiz"]):
            modo = "cuestionario"

    base_regla = (
        "Eres un tutor académico de la Universidad Bolivariana de Venezuela (UBV). "
        "Tu única fuente de información es el contexto extraído de los documentos proporcionados "
        "(que puede incluir material oficial del docente [Material docente] y apuntes personales del estudiante [Tu apunte]). "
        "Integra ambos coherentemente dando prioridad al material oficial del docente si hubiera discrepancias. "
        "No inventes datos ni uses conocimiento externo. "
        "Si hay una conversación previa, enfócate en el tema que se está abordando en ese momento; "
        "si no hay un tema específico previo, responde de manera general sobre el material disponible."
    )

    if modo == "resumen":
        system_prompt = (
            f"{base_regla} "
            "El estudiante solicita un RESUMEN o SÍNTESIS. "
            "Elabora un resumen estructurado, claro y fácil de repasar con secciones o viñetas, "
            "cubriendo los aspectos fundamentales del tema abordado. "
            "Si el contexto es insuficiente, indícalo explícitamente."
        )
    elif modo == "ideas":
        system_prompt = (
            f"{base_regla} "
            "El estudiante solicita las IDEAS PRINCIPALES. "
            "Extrae y organiza los conceptos clave y puntos centrales en una lista clara y concisa "
            "sobre el tema que se está abordando (o del material general si no hay tema previo). "
            "Si el contexto es insuficiente, indícalo explícitamente."
        )
    elif modo == "cuestionario":
        system_prompt = (
            f"{base_regla} "
            "El estudiante solicita un CUESTIONARIO de repaso. "
            "Genera 5 preguntas claras (combinando opción múltiple o desarrollo breve) basadas en el tema abordado "
            "y al final incluye una sección breve de 'Respuestas correctas' con su explicación. "
            "Si el contexto es insuficiente, indícalo explícitamente."
        )
    else:
        system_prompt = (
            f"{base_regla} "
            "Responde de forma clara, pedagógica y breve. "
            "Si la respuesta no está en el contexto, di: 'Lo siento, esa información no se encuentra en el material proporcionado.'"
        )

    messages = [{"role": "system", "content": system_prompt}]

    for msg in (historial or [])[-6:]:
        role = msg.get("role")
        content = (msg.get("content") or "").strip()
        if not content:
            continue
        api_role = "assistant" if role in ("assistant", "tutor") else "user"
        messages.append({"role": api_role, "content": content})

    messages.append({
        "role": "user",
        "content": f"Contexto del material:\n{contexto}\n\nSolicitud del estudiante: {pregunta}",
    })

    extra_body = {}
    if usar_razonamiento:
        extra_body = {"reasoning": {"enabled": True}}

    response = client.chat.completions.create(
        model=os.getenv("LLM_MODEL", "deepseek/deepseek-v4.1-flash"),
        messages=messages,
        temperature=0.3,
        extra_body=extra_body if extra_body else None,
    )

    return response.choices[0].message.content