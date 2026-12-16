import sys
from pathlib import Path
import gradio as gr
import spaces
import uvicorn

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT / "backend"))

from backend.main import app as fastapi_app

# Required by Hugging Face ZeroGPU startup check (never called by FastAPI routes)
@spaces.GPU
def _zerogpu_health_stub():
    return "ok"

with gr.Blocks(title="Samadhan Setu API") as demo:
    gr.Markdown(
        "# Samadhan Setu — Civic Intelligence API\n"
        "Powered exclusively by **BharatGen Param 2 Embedding**.\n\n"
        "- Health Check: [`/api/ping`](/api/ping)\n"
        "- Interactive API Docs: [`/docs`](/docs)"
    )

app = gr.mount_gradio_app(fastapi_app, demo, path="/")

if __name__ == "__main__":
    uvicorn.run(app, host="0.0.0.0", port=7860)
