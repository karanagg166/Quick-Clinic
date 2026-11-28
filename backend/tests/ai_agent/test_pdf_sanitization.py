"""Validate every shipped PDF fixture and inspect stored active content."""

import io
from pathlib import Path

import pikepdf
import pytest
from fastapi import HTTPException

from app.features.documents.files import prepare_upload

FIXTURES = Path(__file__).resolve().parents[3] / "src/__tests__/fixtures"
REJECT = {
    "corrupt_xref", "empty", "fake_magic_bytes", "suspicious_javascript",
    "renamed_elf", "renamed_pe", "renamed_zip", "truncated",
}


@pytest.mark.parametrize("path", sorted(FIXTURES.glob("*.pdf")), ids=lambda item: item.stem)
def test_adversarial_pdf_corpus(path):
    data = path.read_bytes()
    if path.stem in REJECT:
        with pytest.raises(HTTPException) as exc:
            prepare_upload(data, "application/pdf")
        assert exc.value.status_code == 400
    else:
        sanitized, mime, removed = prepare_upload(data, "application/pdf")
        assert mime == "application/pdf"
        assert removed == 0
        assert sanitized == data


def test_actions_in_nested_objects_are_removed():
    with pikepdf.new() as pdf:
        page = pdf.add_blank_page()
        page.obj.AA = pikepdf.Dictionary(O=pikepdf.Dictionary(S=pikepdf.Name.Launch, Launch="mock"))
        pdf.Root.OpenAction = pdf.make_indirect(pikepdf.Dictionary(S=pikepdf.Name.JavaScript, JS="mock"))
        pdf.Root.Names = pikepdf.Dictionary(JavaScript=pikepdf.Dictionary())
        source = io.BytesIO()
        pdf.save(source)
    output, _, removed = prepare_upload(source.getvalue(), "application/pdf")
    assert removed == 3
    with pikepdf.open(io.BytesIO(output)) as pdf:
        assert "/AA" not in pdf.pages[0].obj and "/OpenAction" not in pdf.Root
        assert "/JavaScript" not in pdf.Root.Names
