# backend/app/main.py — Backend IA « EduIA » (TinyTutor × EduIA).
#
# Implémente exactement le contrat attendu par le frontend :
#   GET  /health                 -> état du service et d'Ollama
#   POST /document/upload        -> upload PDF, extraction du texte, indexation RAG
#   POST /chat                   -> réponse STREAMÉE (texte brut) ancrée sur le document
#   POST /qcm/generate           -> lance un job asynchrone de génération de QCM
#   GET  /qcm/jobs/{job_id}      -> suivi du job (pending | done | error)
#
# Modèles Ollama utilisés (configurables par variables d'environnement) :
#   EMBED_MODEL = nomic-embed-text   (embeddings pour la recherche de passages)
#   GEN_MODEL   = llama3.2:3b        (génération de texte / questions)

import io
import json
import math
import os
import re
import threading
import uuid

import httpx
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from pypdf import PdfReader

OLLAMA_URL = os.getenv("OLLAMA_URL", "http://localhost:11434")
GEN_MODEL = os.getenv("GEN_MODEL", "llama3.2:3b")
EMBED_MODEL = os.getenv("EMBED_MODEL", "nomic-embed-text")
# Garder les modèles CHARGÉS EN MÉMOIRE entre les requêtes (sinon Ollama les décharge
# après 5 min d'inactivité → rechargement de ~2 Go au message suivant = très lent).
KEEP_ALIVE = os.getenv("OLLAMA_KEEP_ALIVE", "60m")

app = FastAPI(title="EduIA Backend", version="1.0.0")

# CORS : le frontend tourne sur un autre port (5173 en dev, 8080 via Docker).
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# ───────────────────────── BASE PARTAGÉE (fichier JSON + verrou) ─────────────────
# Les données pédagogiques (établissement, devoirs, présences) sont désormais stockées
# CÔTÉ SERVEUR : tous les appareils (PC, téléphones) voient la même base.
import copy

DATA_DIR = os.getenv("DATA_DIR", "/app/data")
STATE_PATH = os.path.join(DATA_DIR, "state.json")
DATABASE_URL = os.getenv("DATABASE_URL", "")
STATE_LOCK = threading.Lock()

# PostgreSQL : une table clé/valeur JSONB (school, devoirs, presence).
# Repli automatique sur un fichier JSON si la base est indisponible (mode dev).
try:
    import psycopg  # type: ignore
except Exception:  # pragma: no cover
    psycopg = None


def _pg():
    if not DATABASE_URL or psycopg is None:
        return None
    return psycopg.connect(DATABASE_URL, autocommit=True)


def _pg_init_and_load() -> dict | None:
    try:
        with _pg() as conn:  # type: ignore[union-attr]
            conn.execute(
                "CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY, data JSONB NOT NULL)"
            )
            rows = conn.execute("SELECT key, data FROM kv").fetchall()
            return {k: v for k, v in rows}
    except Exception:
        return None


def _load_state() -> dict:
    data = _pg_init_and_load()
    if data is not None:
        return data
    try:
        with open(STATE_PATH, encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return {}


def _save_state(state: dict, keys: list[str] | None = None) -> None:
    # Écriture PostgreSQL (clé par clé) ; repli fichier si indisponible.
    try:
        with _pg() as conn:  # type: ignore[union-attr]
            for k in keys or list(state.keys()):
                conn.execute(
                    "INSERT INTO kv (key, data) VALUES (%s, %s::jsonb) "
                    "ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data",
                    (k, json.dumps(state.get(k), ensure_ascii=False)),
                )
            return
    except Exception:
        pass
    try:
        os.makedirs(DATA_DIR, exist_ok=True)
        tmp = STATE_PATH + ".tmp"
        with open(tmp, "w", encoding="utf-8") as f:
            json.dump(state, f, ensure_ascii=False)
        os.replace(tmp, STATE_PATH)
    except Exception:
        pass


STATE: dict = _load_state()


def _retry_pg_load():
    """Au démarrage, PostgreSQL peut ne pas être prêt : on réessaie en arrière-plan."""
    import time as _t

    for _ in range(60):
        if STATE:
            return
        data = _pg_init_and_load()
        if data is not None:
            with STATE_LOCK:
                if not STATE:
                    STATE.update(data)
            return
        _t.sleep(3)


threading.Thread(target=_retry_pg_load, daemon=True).start()


def _uid(prefix: str) -> str:
    return f"{prefix}{uuid.uuid4().hex[:10]}"


@app.get("/state/{key}")
def get_state(key: str, light: str = "0"):
    with STATE_LOCK:
        data = STATE.get(key)
        if data is None:
            return {"data": None}
        # Mode léger pour les devoirs : les PDF (base64, volumineux) sont retirés
        # de la liste ; ils se récupèrent à la demande via /devoirs/{id}/pdf.
        if key.startswith("devoirs") and light == "1":
            data = copy.deepcopy(data)
            for d in data.get("devoirs", []):
                if d.get("epreuvePdf"):
                    d["hasPdf"] = True
                    d["epreuvePdf"] = ""
        return {"data": data}


class StatePut(BaseModel):
    data: dict


@app.put("/state/{key}")
def put_state(key: str, body: StatePut):
    # Écriture complète (dernier écrivain gagne) — réservée aux données à faible
    # concurrence (école). Devoirs et présences passent par des endpoints dédiés.
    with STATE_LOCK:
        STATE[key] = body.data
        _save_state(STATE, [key])
    return {"ok": True}


# Clés VERSIONNÉES de la base partagée — DOIVENT correspondre au frontend
# (services/remote.ts, constante V). Un décalage ici rend devoirs/présences invisibles.
DEVOIRS_KEY = "devoirs.v2"
PRESENCE_KEY = "presence.v2"


def _devoirs_state() -> dict:
    return STATE.setdefault(DEVOIRS_KEY, {"devoirs": [], "submissions": []})


class DevoirPublish(BaseModel):
    devoir: dict


@app.post("/devoirs/publish")
def devoirs_publish(body: DevoirPublish):
    with STATE_LOCK:
        st = _devoirs_state()
        st["devoirs"].append(body.devoir)
        _save_state(STATE, [DEVOIRS_KEY])
    return {"ok": True}


@app.delete("/devoirs/{devoir_id}")
def devoirs_delete(devoir_id: str):
    with STATE_LOCK:
        st = _devoirs_state()
        st["devoirs"] = [d for d in st["devoirs"] if d.get("id") != devoir_id]
        st["submissions"] = [x for x in st["submissions"] if x.get("devoirId") != devoir_id]
        _save_state(STATE, [DEVOIRS_KEY])
    return {"ok": True}


class SubmissionIn(BaseModel):
    submission: dict


@app.post("/devoirs/submit")
def devoirs_submit(body: SubmissionIn):
    sub = body.submission
    with STATE_LOCK:
        st = _devoirs_state()
        st["submissions"] = [
            x
            for x in st["submissions"]
            if not (x.get("devoirId") == sub.get("devoirId") and x.get("studentId") == sub.get("studentId"))
        ]
        st["submissions"].append(sub)
        _save_state(STATE, [DEVOIRS_KEY])
    return {"ok": True}


@app.get("/devoirs/{devoir_id}/pdf")
def devoirs_pdf(devoir_id: str):
    with STATE_LOCK:
        for d in _devoirs_state()["devoirs"]:
            if d.get("id") == devoir_id:
                return {"epreuvePdf": d.get("epreuvePdf", ""), "epreuveFilename": d.get("epreuveFilename", "")}
    raise HTTPException(status_code=404, detail="Devoir introuvable.")


# ── PRÉSENCE : gérée entièrement côté serveur (scans concurrents sûrs) ──
def _presence_state() -> dict:
    return STATE.setdefault(PRESENCE_KEY, {"sheets": [], "sessions": []})


PRESENCE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"


def _presence_token() -> str:
    import secrets

    return "".join(secrets.choice(PRESENCE_ALPHABET) for _ in range(6))


class PresenceStart(BaseModel):
    teacherId: str
    salleId: str
    matiereId: str


@app.post("/presence/start")
def presence_start(body: PresenceStart):
    import time as _t

    with STATE_LOCK:
        st = _presence_state()
        st["sessions"] = [x for x in st["sessions"] if x["teacherId"] != body.teacherId]
        sheet = next(
            (
                x
                for x in st["sheets"]
                if x["teacherId"] == body.teacherId
                and x["salleId"] == body.salleId
                and x["matiereId"] == body.matiereId
            ),
            None,
        )
        if sheet is None:
            sheet = {
                "id": _uid("ps"),
                "teacherId": body.teacherId,
                "salleId": body.salleId,
                "matiereId": body.matiereId,
                "columns": [],
            }
            st["sheets"].append(sheet)
        now = int(_t.time() * 1000)
        column = {"id": _uid("pc"), "date": now, "presentIds": []}
        sheet["columns"].append(column)
        session = {
            "id": _uid("sess"),
            "sheetId": sheet["id"],
            "columnId": column["id"],
            "teacherId": body.teacherId,
            "salleId": body.salleId,
            "matiereId": body.matiereId,
            "token": _presence_token(),
            "prevToken": "",
            "tokenAt": now,
            "startedAt": now,
        }
        st["sessions"].append(session)
        _save_state(STATE, [PRESENCE_KEY])
        return session


class TeacherRef(BaseModel):
    teacherId: str


@app.post("/presence/rotate")
def presence_rotate(body: TeacherRef):
    import time as _t

    with STATE_LOCK:
        st = _presence_state()
        sess = next((x for x in st["sessions"] if x["teacherId"] == body.teacherId), None)
        if not sess:
            raise HTTPException(status_code=404, detail="Aucune séance en cours.")
        sess["prevToken"] = sess["token"]
        sess["token"] = _presence_token()
        sess["tokenAt"] = int(_t.time() * 1000)
        _save_state(STATE, [PRESENCE_KEY])
        return sess


@app.post("/presence/end")
def presence_end(body: TeacherRef):
    with STATE_LOCK:
        st = _presence_state()
        st["sessions"] = [x for x in st["sessions"] if x["teacherId"] != body.teacherId]
        _save_state(STATE, [PRESENCE_KEY])
    return {"ok": True}


class PresenceScan(BaseModel):
    salleId: str
    studentId: str
    code: str


@app.post("/presence/scan")
def presence_scan(body: PresenceScan):
    import time as _t

    with STATE_LOCK:
        st = _presence_state()
        sess = next((x for x in st["sessions"] if x["salleId"] == body.salleId), None)
        if not sess:
            return {"ok": False, "error": "Aucune séance de présence en cours pour ta salle."}
        code = body.code.strip().upper()
        fresh = int(_t.time() * 1000) - sess["tokenAt"] <= 30000
        if not fresh or code not in (sess["token"], sess["prevToken"]):
            return {"ok": False, "error": "Code invalide ou expiré — rescanne le QR du professeur."}
        sheet = next((x for x in st["sheets"] if x["id"] == sess["sheetId"]), None)
        col = next((c for c in (sheet or {}).get("columns", []) if c["id"] == sess["columnId"]), None)
        if not col:
            return {"ok": False, "error": "Séance introuvable."}
        if body.studentId not in col["presentIds"]:
            col["presentIds"].append(body.studentId)
            _save_state(STATE, [PRESENCE_KEY])
        return {"ok": True}


class PurgeSalle(BaseModel):
    salleId: str


@app.post("/purge/salle")
def purge_salle(body: PurgeSalle):
    """Suppression en cascade des MÉTADONNÉES d'une salle : devoirs + copies +
    feuilles/séances de présence. Appelé quand un chef supprime une salle, ou quand
    le super admin supprime un chef de département (cascade sur toutes ses salles)."""
    with STATE_LOCK:
        dv = _devoirs_state()
        ids = [d.get("id") for d in dv["devoirs"] if d.get("salleId") == body.salleId]
        dv["devoirs"] = [d for d in dv["devoirs"] if d.get("salleId") != body.salleId]
        dv["submissions"] = [x for x in dv["submissions"] if x.get("devoirId") not in ids]
        pr = _presence_state()
        pr["sheets"] = [x for x in pr["sheets"] if x.get("salleId") != body.salleId]
        pr["sessions"] = [x for x in pr["sessions"] if x.get("salleId") != body.salleId]
        _save_state(STATE, [DEVOIRS_KEY, PRESENCE_KEY])
    return {"ok": True}


class ColumnDelete(BaseModel):
    sheetId: str
    columnId: str


@app.post("/presence/delete-column")
def presence_delete_column(body: ColumnDelete):
    with STATE_LOCK:
        st = _presence_state()
        for sheet in st["sheets"]:
            if sheet["id"] == body.sheetId:
                sheet["columns"] = [c for c in sheet["columns"] if c["id"] != body.columnId]
        _save_state(STATE, [PRESENCE_KEY])
    return {"ok": True}


# ───────────────────────── Stockage en mémoire ─────────────────────────
# docs[doc_id] = {filename, text, chunks, embeddings|None}
DOCS: dict = {}
# jobs[job_id] = {status: pending|done|error, result, error}
JOBS: dict = {}


# ───────────────────────── Utilitaires ─────────────────────────
def extract_pdf_text(data: bytes) -> str:
    reader = PdfReader(io.BytesIO(data))
    pages = []
    for page in reader.pages:
        try:
            pages.append(page.extract_text() or "")
        except Exception:
            pages.append("")
    return "\n".join(pages).strip()


def split_chunks(text: str, size: int = 2400, overlap: int = 200) -> list[str]:
    """Découpe le texte en morceaux qui se chevauchent (RAG)."""
    words = text.split()
    chunks, cur, cur_len = [], [], 0
    for w in words:
        cur.append(w)
        cur_len += len(w) + 1
        if cur_len >= size:
            chunks.append(" ".join(cur))
            # chevauchement : on repart des derniers mots
            keep = " ".join(cur)[-overlap:].split()
            cur, cur_len = keep, sum(len(x) + 1 for x in keep)
    if cur:
        chunks.append(" ".join(cur))
    return chunks or [text]


def embed(texts: list[str]) -> list[list[float]] | None:
    """Embeddings via Ollama ; None si le modèle est indisponible (fallback dégradé)."""
    try:
        out = []
        with httpx.Client(timeout=120) as client:
            for t in texts:
                r = client.post(
                    f"{OLLAMA_URL}/api/embeddings",
                    json={"model": EMBED_MODEL, "prompt": t[:4000], "keep_alive": KEEP_ALIVE},
                )
                r.raise_for_status()
                out.append(r.json()["embedding"])
        return out
    except Exception:
        return None


def cosine(a: list[float], b: list[float]) -> float:
    dot = sum(x * y for x, y in zip(a, b))
    na = math.sqrt(sum(x * x for x in a)) or 1.0
    nb = math.sqrt(sum(x * x for x in b)) or 1.0
    return dot / (na * nb)


MAX_EMBED_CHUNKS = int(os.getenv("MAX_EMBED_CHUNKS", "80"))


def ensure_embeddings(doc: dict) -> None:
    """Calcule (une seule fois) les embeddings du document, plafonnés pour rester réactif."""
    if doc.get("embeddings") is None and not doc.get("_embedding"):
        doc["_embedding"] = True
        doc["embeddings"] = embed(doc["chunks"][:MAX_EMBED_CHUNKS])
        doc["_embedding"] = False


def retrieve(doc: dict, query: str, k: int = 4) -> str:
    """Retourne les k passages les plus pertinents (ou le début du doc en secours)."""
    chunks = doc["chunks"][:MAX_EMBED_CHUNKS]
    ensure_embeddings(doc)
    q_emb = embed([query]) if doc["embeddings"] else None
    if doc["embeddings"] and q_emb:
        scored = sorted(
            zip(chunks, doc["embeddings"]),
            key=lambda ce: cosine(q_emb[0], ce[1]),
            reverse=True,
        )
        return "\n---\n".join(c for c, _ in scored[:k])
    return "\n---\n".join(chunks[:k])


def ollama_generate(prompt: str, temperature: float = 0.3) -> str:
    """Génération non-streamée (utilisée pour les QCM)."""
    with httpx.Client(timeout=600) as client:
        r = client.post(
            f"{OLLAMA_URL}/api/generate",
            json={
                "model": GEN_MODEL,
                "prompt": prompt,
                "stream": False,
                "keep_alive": KEEP_ALIVE,
                "options": {"temperature": temperature},
            },
        )
        r.raise_for_status()
        return r.json().get("response", "")


# ───────────────────────── Warmup ─────────────────────────
def _warmup():
    """Précharge le modèle de génération en mémoire (évite le démarrage à froid
    de 20-60 s sur le tout premier message). Réessaie tant qu'Ollama n'est pas prêt."""
    import time

    for _ in range(60):
        try:
            ollama_generate("Bonjour", temperature=0.0)
            return
        except Exception:
            time.sleep(10)


@app.on_event("startup")
def startup_warmup():
    threading.Thread(target=_warmup, daemon=True).start()


# ───────────────────────── Endpoints ─────────────────────────
@app.get("/health")
def health():
    try:
        with httpx.Client(timeout=4) as client:
            client.get(f"{OLLAMA_URL}/api/tags").raise_for_status()
        return {"status": "ok", "ollama": True}
    except Exception:
        # Le service répond mais Ollama n'est pas prêt : on renvoie 503 pour
        # que le badge frontend passe en « IA hors ligne ».
        raise HTTPException(status_code=503, detail="Ollama injoignable")


def _read_pdfs(files_data: list[tuple[str, bytes]]) -> tuple[str, list[str]]:
    """Extrait et FUSIONNE le texte d'un ou plusieurs PDF (chaque fichier est balisé
    par son nom pour que le modèle sache d'où vient chaque passage)."""
    texts, names = [], []
    for filename, data in files_data:
        if not (filename or "").lower().endswith(".pdf"):
            raise HTTPException(status_code=400, detail=f"« {filename} » : seuls les PDF sont acceptés.")
        try:
            text = extract_pdf_text(data)
        except Exception:
            raise HTTPException(status_code=400, detail=f"« {filename} » : PDF illisible ou corrompu.")
        texts.append(f"===== DOCUMENT : {filename} =====\n{text}")
        names.append(filename)
    full = "\n\n".join(texts)
    if len(full.split()) < 30:
        raise HTTPException(
            status_code=400,
            detail="Les PDF ne contiennent pas assez de texte exploitable (scans image ?).",
        )
    return full, names


@app.post("/document/upload")
async def upload_document(files: list[UploadFile] = File(...)):
    """Accepte UN OU PLUSIEURS PDF : ils sont fusionnés en un seul document indexé."""
    files_data = [(f.filename or "document.pdf", await f.read()) for f in files]
    text, names = _read_pdfs(files_data)
    doc_id = uuid.uuid4().hex
    doc = {
        "filename": ", ".join(names),
        "text": text,
        "chunks": split_chunks(text),
        "embeddings": None,
    }
    DOCS[doc_id] = doc
    # Embeddings calculés EN ARRIÈRE-PLAN dès l'upload : le premier message de chat
    # n'a plus à attendre l'indexation complète du document.
    threading.Thread(target=ensure_embeddings, args=(doc,), daemon=True).start()
    return {
        "doc_id": doc_id,
        "filename": ", ".join(names),
        "filenames": names,
        "word_count": len(text.split()),
    }


class ChatRequest(BaseModel):
    doc_id: str
    message: str
    history: list[dict] = []


@app.post("/chat")
def chat(req: ChatRequest):
    doc = DOCS.get(req.doc_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Document inconnu — recharge le PDF.")

    context = retrieve(doc, req.message)
    system = (
        "Tu es EduIA, un tuteur pédagogique francophone. Tu réponds UNIQUEMENT à partir "
        "des extraits du document fournis ci-dessous. Si l'information n'y figure pas, "
        "dis-le honnêtement. Réponds en français, de façon claire et structurée.\n\n"
        f"EXTRAITS DU DOCUMENT « {doc['filename']} » :\n{context}"
    )
    messages = [{"role": "system", "content": system}]
    for h in req.history[-10:]:
        if h.get("role") in ("user", "assistant") and h.get("content"):
            messages.append({"role": h["role"], "content": h["content"]})
    messages.append({"role": "user", "content": req.message})

    def stream():
        try:
            with httpx.Client(timeout=600) as client:
                with client.stream(
                    "POST",
                    f"{OLLAMA_URL}/api/chat",
                    json={
                        "model": GEN_MODEL,
                        "messages": messages,
                        "stream": True,
                        "keep_alive": KEEP_ALIVE,
                    },
                ) as r:
                    r.raise_for_status()
                    for line in r.iter_lines():
                        if not line:
                            continue
                        try:
                            piece = json.loads(line)
                        except json.JSONDecodeError:
                            continue
                        content = piece.get("message", {}).get("content", "")
                        if content:
                            yield content
                        if piece.get("done"):
                            break
        except Exception as e:  # noqa: BLE001
            yield f"\n⚠️ Erreur de génération : {e}"

    return StreamingResponse(stream(), media_type="text/plain; charset=utf-8")


# ───────────────────────── Vérification IA des phrases (QCM étudiant) ─────────────
class PhraseRequest(BaseModel):
    question: str
    reponse: str  # texte de l'option choisie par l'étudiant
    phrase: str


@app.post("/phrase/verify")
def phrase_verify(req: PhraseRequest):
    """L'IA juge si la phrase de l'étudiant reformule bien la question ET reprend
    la réponse qu'il a choisie. Retourne {valide: bool, commentaire: str}."""
    prompt = (
        "Tu es un correcteur pédagogique francophone strict mais bienveillant.\n"
        f"QUESTION du QCM : {req.question}\n"
        f"RÉPONSE CHOISIE par l'étudiant : {req.reponse}\n"
        f"PHRASE rédigée par l'étudiant : {req.phrase}\n\n"
        "La phrase est-elle une reformulation correcte qui intègre la question ET la réponse "
        "choisie (le sens doit correspondre à cette réponse) ? "
        "Réponds STRICTEMENT au format : OUI|explication courte  ou  NON|explication courte."
    )
    try:
        out = ollama_generate(prompt, temperature=0.0).strip()
    except Exception:
        raise HTTPException(status_code=503, detail="IA indisponible.")
    head, _, tail = out.partition("|")
    valide = head.strip().upper().startswith("OUI")
    return {"valide": valide, "commentaire": tail.strip()[:300]}


# ───────────────────────── Génération de QCM ─────────────────────────
QCM_PROMPT = """Tu es un enseignant qui rédige des QCM en français.
À partir de l'extrait de cours ci-dessous, génère exactement {n} questions à choix multiples
de difficulté « {difficulte} ».

Réponds UNIQUEMENT avec un tableau JSON valide, sans texte autour, au format :
[
  {{
    "question": "…",
    "options": {{"A": "…", "B": "…", "C": "…", "D": "…"}},
    "reponse_correcte": "A",
    "explication": "…",
    "difficulte": "{difficulte}"
  }}
]

EXTRAIT DE COURS :
{context}
"""


def parse_questions(raw: str) -> list[dict]:
    """Extrait et valide le tableau JSON renvoyé par le modèle (robuste)."""
    m = re.search(r"\[.*\]", raw, re.DOTALL)
    if not m:
        return []
    try:
        data = json.loads(m.group(0))
    except json.JSONDecodeError:
        return []
    valid = []
    for q in data if isinstance(data, list) else []:
        if not isinstance(q, dict):
            continue
        opts = q.get("options")
        rep = q.get("reponse_correcte")
        if (
            isinstance(q.get("question"), str)
            and isinstance(opts, dict)
            and len(opts) >= 2
            and isinstance(rep, str)
            and rep in opts
        ):
            valid.append(
                {
                    "question": q["question"].strip(),
                    "options": {str(k): str(v) for k, v in opts.items()},
                    "reponse_correcte": rep,
                    "explication": str(q.get("explication", "")).strip(),
                    "difficulte": str(q.get("difficulte", "moyen")),
                }
            )
    return valid


def verify_question(q: dict) -> dict:
    """Vérification de cohérence optionnelle : le modèle relit la question."""
    try:
        prompt = (
            "Question de QCM :\n"
            f"{q['question']}\nOptions : {json.dumps(q['options'], ensure_ascii=False)}\n"
            f"Réponse annoncée : {q['reponse_correcte']}\n\n"
            "La réponse annoncée est-elle clairement LA seule bonne réponse ? "
            "Réponds uniquement par OUI ou NON."
        )
        out = ollama_generate(prompt, temperature=0.0).strip().upper()
        q["verification"] = {"coherente": out.startswith("OUI")}
    except Exception:
        q["verification"] = {"coherente": True}
    return q


def run_qcm_job(job_id: str, text: str, difficulte: str, nb: int, verifier: bool):
    try:
        chunks = split_chunks(text, size=3500)
        questions: list[dict] = []
        # On répartit les questions sur les sections du document.
        per_chunk = max(1, math.ceil(nb / max(1, min(len(chunks), 4))))
        for chunk in chunks[:4]:
            if len(questions) >= nb:
                break
            raw = ollama_generate(
                QCM_PROMPT.format(
                    n=min(per_chunk, nb - len(questions)),
                    difficulte=difficulte,
                    context=chunk,
                )
            )
            questions.extend(parse_questions(raw))
        questions = questions[:nb]
        if verifier:
            questions = [verify_question(q) for q in questions]
        JOBS[job_id] = {"status": "done", "result": questions}
    except Exception as e:  # noqa: BLE001
        JOBS[job_id] = {"status": "error", "error": str(e)}


@app.post("/qcm/generate")
async def qcm_generate(
    files: list[UploadFile] = File(...),
    difficulte: str = Form("moyen"),
    nb_questions: int = Form(5),
    verifier: str = Form("false"),
):
    """Génère un QCM à partir d'UN OU PLUSIEURS PDF (textes fusionnés)."""
    files_data = [(f.filename or "document.pdf", await f.read()) for f in files]
    text, _names = _read_pdfs(files_data)

    job_id = uuid.uuid4().hex
    JOBS[job_id] = {"status": "pending"}
    threading.Thread(
        target=run_qcm_job,
        args=(job_id, text, difficulte, int(nb_questions), verifier.lower() == "true"),
        daemon=True,
    ).start()
    return {"job_id": job_id}


@app.get("/qcm/jobs/{job_id}")
def qcm_job(job_id: str):
    job = JOBS.get(job_id)
    if not job:
        raise HTTPException(status_code=404, detail="Job inconnu.")
    return job
