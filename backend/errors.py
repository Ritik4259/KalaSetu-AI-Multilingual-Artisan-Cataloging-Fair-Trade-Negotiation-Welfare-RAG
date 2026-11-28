class MediaValidationError(Exception):
    """Raised when uploaded image, audio, PDF, or query media is invalid or empty."""


class UpstreamVertexError(Exception):
    """Raised when a Google Cloud Vertex AI model call fails or returns malformed output."""
