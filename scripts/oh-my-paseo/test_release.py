"""Run with python -B -m unittest discover -s scripts/oh-my-paseo."""
import copy
import json
from pathlib import Path
from tempfile import TemporaryDirectory
import unittest
from unittest.mock import patch

import github_release as gh
import release


class ReleaseTests(unittest.TestCase):
    def test_retries_use_the_same_number(self):
        with TemporaryDirectory() as folder:
            manifest = Path(folder) / "stamp.json"
            self.assertEqual(release.begin_release(manifest, {"revision": 13}, 13), 14)
            stamp = json.loads(manifest.read_text())
            self.assertEqual(release.begin_release(manifest, stamp, 13), 14)
            with self.assertRaises(ValueError):
                release.begin_release(manifest, stamp, 15)

    def setUp(self):
        self.tag = "oh-my-paseo-r14"
        self.checksum = "a" * 64
        self.draft = {
            "id": 42, "name": "Oh My Paseo R14", "tag_name": self.tag, "draft": True,
            "prerelease": False, "body": "Release notes",
            "assets": [{"name": n, "id": i, "size": 123, "state": "uploaded",
                        "digest": "sha256:" + self.checksum, "updated_at": "date",
                        "browser_download_url": f"{gh.WEB}/download/{self.tag}/{n}"}
                       for i, n in enumerate(gh.names(14))],
        }

    def test_draft_must_be_next_release_on_the_build_commit(self):
        previous = {"tag_name": "oh-my-paseo-r13", "draft": False, "prerelease": False}
        gh.check_next(self.tag, [previous, self.draft])
        for tag in ("oh-my-paseo-r13", "oh-my-paseo-r15", "oh-my-paseo-r014", "other"):
            with self.subTest(tag=tag), self.assertRaises(ValueError):
                gh.check_next(tag, [previous, self.draft])
        with patch.object(gh, "api", side_effect=[{"sha": "build"}, {"sha": "new"}]):
            with self.assertRaises(ValueError):
                gh.check_source(self.tag, "build")

    def test_snapshot_ignores_download_count_but_binds_asset_id_and_notes(self):
        def snapshot(r):
            return gh.snapshot(r, self.tag, self.checksum, draft=True)
        before = snapshot(self.draft)
        changed = copy.deepcopy(self.draft)
        changed["assets"][0]["download_count"] = 25
        changed["assets"].reverse()
        self.assertEqual(before, snapshot(changed))
        changed["assets"][0]["id"] += 91
        self.assertNotEqual(before, snapshot(changed))
        self.draft["body"] += " changed"
        self.assertNotEqual(before, snapshot(self.draft))

    def test_rejects_wrong_checksum_extra_assets_and_non_drafts(self):
        for field, value in (("draft", False), ("prerelease", True), ("tag_name", "other"),
                             ("assets", self.draft["assets"][:-1]),
                             ("assets", self.draft["assets"] * 2)):
            with self.subTest(field=field), self.assertRaises(ValueError):
                gh.snapshot({**self.draft, field: value}, self.tag, self.checksum, draft=True)
        with self.assertRaises(ValueError):
            gh.snapshot(self.draft, self.tag, "b" * 64, draft=True)

    def test_public_update_requires_exact_installer_and_android_links(self):
        public = {**self.draft, "draft": False}
        gh.snapshot(public, self.tag, self.checksum, draft=False)
        for key, value in (("state", "starter"), ("digest", None), ("size", 0),
                           ("browser_download_url", "https://example.org/fake")):
            changed = copy.deepcopy(public)
            changed["assets"][0][key] = value
            with self.subTest(key=key), self.assertRaises(ValueError):
                gh.snapshot(changed, self.tag, self.checksum, draft=False)
