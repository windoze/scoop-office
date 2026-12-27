"""Canonical contents and public identity of a Scoop Office release."""

import hashlib


def release_id(bundle):
    contents = {p.relative_to(bundle).as_posix() for p in bundle.rglob("*") if p.is_file()}
    digest = hashlib.sha256()
    for name in sorted(contents):
        digest.update(name.encode() + b"\0")
        digest.update(hashlib.sha256((bundle / name).read_bytes()).digest())
    return digest.hexdigest()[:24]
