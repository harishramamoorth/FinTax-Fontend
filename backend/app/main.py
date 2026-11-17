from fastapi import FastAPI

from app.api import documents, health

app = FastAPI(title="FinTax Backend", version="0.1.0")
app.include_router(health.router, prefix="/api/v1")
app.include_router(documents.router, prefix="/api/v1")
