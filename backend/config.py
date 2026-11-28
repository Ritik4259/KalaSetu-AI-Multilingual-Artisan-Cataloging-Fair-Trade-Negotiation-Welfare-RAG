import os
from pathlib import Path
from dotenv import load_dotenv
from google import genai

load_dotenv(Path(__file__).resolve().parent / ".env")

PROJECT_ID = os.getenv("GOOGLE_CLOUD_PROJECT")
LOCATION = os.getenv("GOOGLE_CLOUD_LOCATION", "global")

if not PROJECT_ID:
    raise RuntimeError("GOOGLE_CLOUD_PROJECT is not set in .env or environment variables.")

# Authenticates via Google Cloud Application Default Credentials (ADC)
vertex_client = genai.Client(
    vertexai=True,
    project=PROJECT_ID,
    location=LOCATION,
)