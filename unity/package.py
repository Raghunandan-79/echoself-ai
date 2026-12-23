"""Build a legacy Unity asset package without depending on an installed editor."""
import io
from pathlib import Path
import tarfile
import uuid

base = Path(__file__).resolve().parent
root = base / "Assets/AIAvatar"
dest = base / "EchoSelfAvatar.unitypackage"
allowed_suffixes = {".cs", ".prefab", ".md", ".shader", ".mat", ".json", ".controller", ".unity", ".fbx"}
assets = [root] + sorted(p for p in root.rglob("*") if p.is_dir() or p.suffix in allowed_suffixes)
ids = set()


def add(tar, name, data):
    info = tarfile.TarInfo(name)
    info.size = len(data)
    tar.addfile(info, io.BytesIO(data))


with tarfile.open(dest, "w:gz", format=tarfile.USTAR_FORMAT) as tar:
    for p in assets:
        path = p.relative_to(base).as_posix()
        meta = Path(str(p) + ".meta")
        if not meta.exists():
            guid = uuid.uuid5(uuid.NAMESPACE_URL, "echoself/" + path).hex
            if p.name == "AvatarPlaceholder.cs":
                guid = "b27cefb2ecb04240a3a658f7224971df"
            importer = {
                ".cs": "MonoImporter",
                ".fbx": "ModelImporter",
                ".prefab": "PrefabImporter",
                ".md": "TextScriptImporter",
                ".json": "TextScriptImporter",
                ".shader": "ShaderImporter",
                ".mat": "NativeFormatImporter",
                ".controller": "NativeFormatImporter",
                ".unity": "DefaultAsset",
            }.get(p.suffix, "DefaultImporter")
            header = "folderAsset: yes\n" if p.is_dir() else ""
            details = (
                "  serializedVersion: 2\n  defaultReferences: []\n  executionOrder: 0\n  icon: {instanceID: 0}\n"
                if p.suffix == ".cs"
                else ""
            )
            meta.write_text(
                f"fileFormatVersion: 2\nguid: {guid}\n{header}{importer}:\n  externalObjects: {{}}\n{details}  userData: \n  assetBundleName: \n  assetBundleVariant: \n".replace(": \n", ":\n"),
                encoding="utf8",
            )
        guid = next(line.split()[1] for line in meta.read_text().splitlines() if line.startswith("guid:"))
        assert guid not in ids
        ids.add(guid)
        add(tar, guid + "/pathname", path.encode())
        add(tar, guid + "/asset.meta", meta.read_bytes())
        if p.is_file():
            add(tar, guid + "/asset", p.read_bytes())
with tarfile.open(dest) as tar:
    for p in tar.getnames():
        if p.endswith("/pathname"):
            path = base / tar.extractfile(p).read().decode()
            if path.is_file():
                assert tar.extractfile(p[:-8] + "asset").read() == path.read_bytes()
    guid = (root / "Scripts/AvatarPlaceholder.cs.meta").read_text().splitlines()[1].split()[1]
    assert "guid: " + guid in (root / "Prefabs/Placeholder.prefab").read_text()
print("Verified", len(ids), "assets and folders in", dest)
