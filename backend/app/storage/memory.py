from uuid import uuid4

from app.storage.base import StoredFile


class MemoryStorage:
    """In-memory storage for unit and API tests only."""

    def __init__(self) -> None:
        self.files: dict[str, tuple[str, bytes, str]] = {}

    def store(
        self,
        *,
        client_folder_id: str,
        path_parts: tuple[str, ...],
        filename: str,
        media_type: str,
        content: bytes,
    ) -> StoredFile:
        file_id = str(uuid4())
        path = "/".join((*path_parts, filename))
        self.files[file_id] = (path, content, media_type)
        return StoredFile(file_id=file_id, path=path)

    def delete(self, file_id: str) -> None:
        self.files.pop(file_id, None)

    def read(self, file_id: str) -> bytes:
        try:
            return self.files[file_id][1]
        except KeyError as error:
            raise FileNotFoundError(f"Stored file '{file_id}' was not found.") from error
