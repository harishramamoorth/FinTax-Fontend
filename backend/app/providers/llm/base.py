from typing import Protocol, TypeVar

from pydantic import BaseModel

SchemaT = TypeVar("SchemaT", bound=BaseModel)


class LlmProvider(Protocol):
    name: str

    def extract(self, *, text: str, schema: type[SchemaT], instruction: str) -> SchemaT: ...


def extraction_prompt(instruction: str, text: str) -> str:
    return (
        f"{instruction}\n"
        "Return only the requested schema. Preserve source values and never infer missing facts. "
        "Use null for every missing or unclear scalar field. Do not invent values.\n\n"
        "Document text:\n"
        f"{text}"
    )
