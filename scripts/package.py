from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

source = Path("dist/addon")
target = Path("dist/thunderblaze.xpi")
with ZipFile(target, "w", ZIP_DEFLATED) as archive:
    for path in sorted(source.iterdir()):
        archive.write(path, path.name)
with ZipFile(target) as archive:
    assert archive.testzip() is None
print(target)
