from io import BytesIO

from app.core.config import get_settings
from app.storage.base import StoredFile


class GoogleDriveStorage:
    """Google Drive implementation; service-account and Drive access are required."""

    def __init__(self) -> None:
        self._service = None

    def _get_service(self):
        if self._service is not None:
            return self._service
        settings = get_settings()
        if not settings.google_drive_id or not settings.google_service_account_file:
            raise RuntimeError(
                "GOOGLE_DRIVE_ID and GOOGLE_SERVICE_ACCOUNT_FILE must be configured "
                "for Drive storage."
            )
        from google.oauth2 import service_account
        from googleapiclient.discovery import build

        credentials = service_account.Credentials.from_service_account_file(
            settings.google_service_account_file,
            scopes=["https://www.googleapis.com/auth/drive"],
        )
        self._service = build("drive", "v3", credentials=credentials, cache_discovery=False)
        return self._service

    def _resolve_folder(self, parent_id: str, folder_name: str) -> str:
        service = self._get_service()
        escaped_name = folder_name.replace("\\", "\\\\").replace("'", "\\'")
        response = (
            service.files()
            .list(
                q=(
                    f"name = '{escaped_name}' and mimeType = "
                    "'application/vnd.google-apps.folder' and trashed = false "
                    f"and '{parent_id}' in parents"
                ),
                corpora="drive",
                driveId=get_settings().google_drive_id,
                includeItemsFromAllDrives=True,
                supportsAllDrives=True,
                fields="files(id,name)",
                pageSize=2,
            )
            .execute()
        )
        folders = response.get("files", [])
        if len(folders) > 1:
            raise RuntimeError(
                f"Drive folder '{folder_name}' is ambiguous under its configured parent."
            )
        if folders:
            return str(folders[0]["id"])
        created = (
            service.files()
            .create(
                body={
                    "name": folder_name,
                    "mimeType": "application/vnd.google-apps.folder",
                    "parents": [parent_id],
                },
                supportsAllDrives=True,
                fields="id",
            )
            .execute()
        )
        return str(created["id"])

    def store(
        self,
        *,
        client_folder_id: str,
        path_parts: tuple[str, ...],
        filename: str,
        media_type: str,
        content: bytes,
    ) -> StoredFile:
        from googleapiclient.http import MediaIoBaseUpload

        service = self._get_service()
        parent_id = client_folder_id
        for folder_name in path_parts:
            parent_id = self._resolve_folder(parent_id, folder_name)
        created = (
            service.files()
            .create(
                body={"name": filename, "parents": [parent_id]},
                media_body=MediaIoBaseUpload(BytesIO(content), mimetype=media_type, resumable=True),
                supportsAllDrives=True,
                fields="id",
            )
            .execute()
        )
        return StoredFile(file_id=str(created["id"]), path="/".join((*path_parts, filename)))

    def read(self, file_id: str) -> bytes:
        from googleapiclient.http import MediaIoBaseDownload

        service = self._get_service()
        request = service.files().get_media(fileId=file_id, supportsAllDrives=True)
        buffer = BytesIO()
        downloader = MediaIoBaseDownload(buffer, request)
        done = False
        while not done:
            _, done = downloader.next_chunk()
        return buffer.getvalue()

    def delete(self, file_id: str) -> None:
        self._get_service().files().delete(fileId=file_id, supportsAllDrives=True).execute()
