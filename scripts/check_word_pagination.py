"""Check the preview and PDF conversion entry points of a built native app."""

import argparse
import json
import re
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZIP_DEFLATED, ZipFile


def write_fixture(path):
    # A narrow change in glyph advances changes the line count. On macOS
    # with Cambria installed, substituting Liberation Sans adds a page.
    text = " ".join(["visual"] * 26)
    paragraph = (
        '<w:p><w:pPr><w:spacing w:line="360" w:lineRule="auto"/></w:pPr>'
        '<w:r><w:rPr><w:rFonts w:ascii="Cambria" w:hAnsi="Cambria" w:eastAsia="宋体"/>'
        f'<w:sz w:val="24"/></w:rPr><w:t>{text}</w:t></w:r></w:p>'
    )
    document = (
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        f'<w:body>{paragraph * 11}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/>'
        '<w:pgMar w:left="1800" w:right="1800" w:top="1440" w:bottom="1440"/>'
        '</w:sectPr></w:body></w:document>'
    )
    with ZipFile(path, "w", compression=ZIP_DEFLATED) as archive:
        archive.writestr(
            "[Content_Types].xml",
            '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
            '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>'
            '<Override PartName="/word/document.xml" '
            'ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>'
            '</Types>',
        )
        archive.writestr(
            "_rels/.rels",
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
            '<Relationship Id="main" Target="word/document.xml" '
            'Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument"/>'
            '</Relationships>',
        )
        archive.writestr("word/document.xml", document)


def check_pagination(binary):
    with TemporaryDirectory(prefix="scoop-office-pagination-") as tmp:
        work = Path(tmp)
        source = work / "source.docx"
        pdf = work / "export.pdf"
        write_fixture(source)
        subprocess.run([binary, "--preview", work / "preview", "--open", source], check=True)
        subprocess.run([binary, "--convert", source, pdf], check=True)
        preview = json.loads((work / "preview.layout.json").read_text(encoding="utf-8"))
        # Skia emits a direct /Page dictionary for every sheet. Exclude the
        # /Pages tree nodes, whose count may refer to a subtree.
        count = len(re.findall(rb"/Type\s*/Page\b", pdf.read_bytes()))
        if count < 1 or count != preview["pages"]:
            raise RuntimeError(f'Word preview page count {preview["pages"]} differs from PDF page count {count}')
        print(f"Word preview and PDF agree on {count} page(s)")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("binary", type=Path, help="Path to the built scoop-office executable")
    check_pagination(parser.parse_args().binary.resolve())
