#!/usr/bin/env python3
"""Exercise the OVH release index patch without touching production files."""
import importlib.util
import pathlib
import re

deploy_path = pathlib.Path("scripts/ops/ovh-deploy-anonymous-circle.py")
spec = importlib.util.spec_from_file_location("ovh_anonymous_release", deploy_path)
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
module.REVISION = "fixture-revision-20261211"

template = pathlib.Path("index.html").read_text(encoding="utf-8")
assert "styles/minimal-dark-discover-contrast-v1.css" not in module.CSS_REFS, "The Anonymous Circle release must not re-add the unrelated Discover-only stylesheet."
live = """<!doctype html>
<html lang="en">
<head><title>Existing live NEIS Circle shell</title></head>
<body>
  <main id="existing-live-view"></main>
  <script src="scripts/01-core.js?v=old" defer></script>
  <script src="scripts/05-social.js?v=old" defer></script>
</body>
</html>
"""

patched = module.patch_index(live, template)
assert "Existing live NEIS Circle shell" in patched
assert 'id="existing-live-view"' in patched
assert "scripts/01-core.js?v=old" in patched

anonymous_modules = (
    "scripts/anonymous-circle-members-search-v1.js",
    "scripts/anonymous-circle-membership-v1.js",
    "scripts/anonymous-circle-info-v1.js",
    "scripts/anonymous-circle-identity-v1.js",
    "scripts/anonymous-circle-directory-v1.js",
)
assert all(path in module.ASSETS for path in anonymous_modules)
assert "styles/anonymous-circle-v1.css" in module.ASSETS
assert all(path in module.SCRIPT_REFS for path in anonymous_modules)
assert "styles/anonymous-circle-v1.css" in module.CSS_REFS
assert [module.SCRIPT_REFS.index(path) for path in anonymous_modules] == sorted(
    module.SCRIPT_REFS.index(path) for path in anonymous_modules
), "Anonymous module dependency order must be deterministic"

for path in module.SCRIPT_REFS:
    matches = list(module.reference_pattern("script", "src", path).finditer(patched))
    assert len(matches) == 1, f"script ref not unique: {path}"
    assert "?v=anonymous-fixture-revision-20261211" in matches[0].group(0), path
    assert re.match(r"\s*</script\s*>", patched[matches[0].end():], re.IGNORECASE), f"script closing tag missing: {path}"

for path in module.CSS_REFS:
    matches = list(module.reference_pattern("link", "href", path).finditer(patched))
    assert len(matches) == 1, f"style ref not unique: {path}"
    assert "?v=anonymous-fixture-revision-20261211" in matches[0].group(0), path

script_positions = [
    module.reference_pattern("script", "src", path).search(patched).start()
    for path in module.SCRIPT_REFS
]
assert script_positions == sorted(script_positions), "script dependency order changed"
assert patched.index("styles/professional-circle-ux-v1.css") < patched.index("</head>")
assert patched.index("scripts/professional-circle-ux-v1.js") < patched.index("</body>")

try:
    module.patch_index("<html><head></head><body></body></html>", template)
except RuntimeError as error:
    assert str(error) == "ACTIVE_INDEX_BASE_SOCIAL_SCRIPT_MISSING"
else:
    raise AssertionError("refusing an active index without the base social runtime must be enforced")

source_files = {"index.html", "scripts/05-social.js", "styles/app.css"}
expected_files = module.expected_release_file_set(source_files)
assert expected_files == source_files | set(module.ASSETS)
module.verify_release_file_set(source_files, expected_files)

try:
    module.verify_release_file_set(source_files, expected_files - {"scripts/05-social.js"})
except RuntimeError as error:
    assert str(error) == "IMMUTABLE_RELEASE_FILE_SET_CHANGED"
else:
    raise AssertionError("the release must preserve every existing live file")

try:
    module.verify_release_file_set(source_files, expected_files | {"unexpected.txt"})
except RuntimeError as error:
    assert str(error) == "IMMUTABLE_RELEASE_FILE_SET_CHANGED"
else:
    raise AssertionError("the release must reject files outside the explicit asset allowlist")

valid_archive_listing = """; Archive created at 2026-12-11 11:00:00 UTC
;     dbname: postgres
;     Format: CUSTOM
;     Compression: 1
;     Dump Version: 1.15-0
"""
assert module.custom_backup_listing_is_valid(0, valid_archive_listing)
assert not module.custom_backup_listing_is_valid(1, valid_archive_listing)
assert not module.custom_backup_listing_is_valid(0, "; Format: PLAIN\\n")
assert not module.custom_backup_listing_is_valid(0, "TABLE DATA public.example postgres")

print("ANONYMOUS_OVH_LIVE_INDEX_PATCH=PASS")
