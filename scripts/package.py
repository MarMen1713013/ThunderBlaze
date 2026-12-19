from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

source = Path("dist/addon")
target = Path("dist/thunderblaze.xpi")
with ZipFile(target, "w", ZIP_DEFLATED) as archive:
    for path in sorted(source.rglob("*")):
        relative = path.relative_to(source)
        if path.is_file() and not any(part.startswith(".") for part in relative.parts):
            archive.write(path, relative)
with ZipFile(target) as archive:
    assert archive.testzip() is None
print(target)
