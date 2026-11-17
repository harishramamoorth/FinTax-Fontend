from pydantic import BaseModel


class FakeLlmProvider:
    name = "fake"

    def __init__(self, result: BaseModel) -> None:
        self._result = result

    def extract(self, *, text: str, schema: type[BaseModel], instruction: str) -> BaseModel:
        if not text.strip():
            raise ValueError("LLM extraction requires OCR text.")
        return schema.model_validate(self._result.model_dump())
