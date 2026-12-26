"""Artifact prefix adapter; the original standalone API stays unchanged."""
from fastapi import FastAPI
import main as shop

# Mounted applications do not run their own lifespan. Run it exactly once here.
app = FastAPI(lifespan=shop.lifespan, docs_url=None, redoc_url=None, openapi_url=None)


@app.get("/api/healthz", include_in_schema=False)
def legacy_health():
    return shop.health()


app.mount("/api", shop.app)
app.mount("/", shop.app)
