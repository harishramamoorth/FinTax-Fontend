from dataclasses import dataclass
from typing import Protocol


@dataclass(frozen=True)
class StoredFile:
    file_id: str
    path: str


class FileStorage(Protocol):
    def read(self, file_id: str) -> bytes: ...

    def store(
        self,
        *,
        client_folder_id: str,
        path_parts: tuple[str, ...],
        filename: str,
        media_type: str,
        content: bytes,
    ) -> StoredFile: ...

    def delete(self, file_id: str) -> None: ...
