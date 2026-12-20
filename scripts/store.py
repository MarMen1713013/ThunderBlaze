"""Prepare the ATN source archive from build inputs only."""
from hashlib import sha256
import json
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

dist = Path("dist")
xpi = dist / "thunderblaze.xpi"
version = json.loads(Path("package.json").read_text())["version"]
with ZipFile(xpi) as addon:
    manifest = json.loads(addon.read("manifest.json"))
    assert version == manifest["version"]
    assert manifest["compose_action"]["default_popup"] in addon.namelist()
    assert manifest["cloud_file"]["management_url"] in addon.namelist()
    assert set(manifest["icons"].values()) <= set(addon.namelist())
    for notice in ("LICENSE", "NOTICE"):
        assert addon.read(notice) == Path(notice).read_bytes()
    assert addon.read("THIRD-PARTY.txt")

files = [Path(name) for name in (
    "package.json", "package-lock.json", "LICENSE", "NOTICE", "tsconfig.json",
    "scripts/build.mjs", "scripts/package.py", "scripts/store.py", "store/BUILD.md"
)]
for folder, suffixes in {
    "src": {".ts"}, "test": {".mjs"}, "public": {".json", ".html", ".css", ".svg", ".png"}
}.items():
    files.extend(p for p in Path(folder).rglob("*") if p.is_file() and p.suffix in suffixes)

source = dist / f"thunderblaze-{version}-source.zip"
with ZipFile(source, "w") as archive:
    for path in sorted(files):
        if path.is_symlink() or any(part.startswith(".") for part in path.parts):
            raise ValueError("Unexpected source path")
        entry = ZipInfo(path.as_posix())
        entry.external_attr = 0o100644 << 16
        archive.writestr(entry, path.read_bytes(), compress_type=ZIP_DEFLATED)

for target in [xpi, source]:
    digest = sha256(target.read_bytes()).hexdigest()
    target.with_name(target.name + ".sha256").write_text(f"{digest}  {target.name}\n")
    print(target)
