"""Run once from this directory. Dry-run by default, never deletes local files."""
import argparse
import hashlib

from photo_storage import UPLOAD_DIR, check_storage, read_remote, write_photo, _remote


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", help="Upload and verify missing objects")
    args = parser.parse_args()
    if not _remote():
        parser.error("Migration requires CHAI_PHOTO_STORAGE=supabase")
    check_storage()
    files = sorted(p for p in UPLOAD_DIR.glob("*") if p.is_file() and not p.is_symlink())
    uploaded = skipped = 0
    for path in files:
        data = path.read_bytes()
        try:
            existing = read_remote(path.name)
        except FileNotFoundError:
            if not args.apply:
                print(f"Would upload: {path.name}")
                continue
            write_photo(path.name, data)
            existing = read_remote(path.name)
            uploaded += 1
        else:
            skipped += 1
        if hashlib.sha256(existing).digest() != hashlib.sha256(data).digest():
            raise RuntimeError(f"Content mismatch for {path.name}; nothing was overwritten or deleted")
    print(f"Files: {len(files)}; uploaded and verified: {uploaded}; existing and verified: {skipped}. Local files retained.")


if __name__ == "__main__":
    main()
