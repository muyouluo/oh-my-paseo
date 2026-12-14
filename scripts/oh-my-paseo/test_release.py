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

    def test_windows_zip_paths_are_portable_and_unambiguous(self):
        from zipfile import ZipInfo
        win = ZipInfo(r"win-unpacked\resources\app.asar")
        normal = ZipInfo("win-unpacked/resources/app.asar")
        self.assertIs(release.zip_entries([win])[normal.filename], win)
        with self.assertRaises(ValueError):
            release.zip_entries([win, normal])
        for path in (r"..\file", r"a\..\file", r"\\server\file", r"C:\file",
                     "/absolute", "a/../file", "a//file", "a/./file", "a\0file"):
            with self.subTest(path=path), self.assertRaises(ValueError):
                release.zip_entries([ZipInfo(path)])

    def test_draft_dispatch_is_non_publishing_and_uses_main(self):
        import ship
        for publish in (False, True):
            with patch.object(ship.subprocess, "check_output", return_value='{"workflow_run_id": 123}') as send, \
                    patch.object(ship, "execute") as watch:
                ship.dispatch(self.tag, self.checksum, publish=publish)
                request = json.loads(send.call_args.kwargs["input"])
                self.assertEqual(request["ref"], "main")
                self.assertEqual(request["inputs"]["publish"], str(publish).lower())
                self.assertEqual(request["inputs"]["tag"], self.tag)
                self.assertEqual(request["inputs"]["checksum"], self.checksum)
                self.assertIn("--exit-status", watch.call_args.args)

    def test_only_explicit_assets_are_promoted_and_feed_is_never_replaced(self):
        import ship
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            candidate = root / "local"
            candidate.mkdir()
            files = [candidate / n for n in gh.names(14)]
            for f in files:
                f.write_text(f.name)
            (candidate / "private.log").write_text("private")
            feed = root / "artifacts"
            feed.mkdir()
            ship.promote(feed, self.tag, files)
            self.assertEqual(sorted(f.name for f in (feed / self.tag).iterdir()), sorted(gh.names(14)))
            with self.assertRaises(ValueError):
                ship.promote(feed, self.tag, files)
            with self.assertRaises(ValueError):
                ship.promote(feed, "oh-my-paseo-r15", files)

    def test_anonymous_api_distinguishes_rate_limits_from_wrong_permissions(self):
        with patch.object(gh, "run", return_value='{"id":42}\n200'):
            self.assertEqual(gh.anonymous_latest(), {"id": 42})
        with patch.object(gh, "run", return_value='{"message":"API rate limit exceeded"}\n403'), \
                patch("builtins.print") as warning:
            self.assertIsNone(gh.anonymous_latest())
            warning.assert_called_once()
        with patch.object(gh, "run", return_value='{"message":"private"}\n403'):
            with self.assertRaises(ValueError):
                gh.anonymous_latest()

    def test_simulated_draft_and_publication(self):
        import ship
        with TemporaryDirectory() as tmp:
            folder = Path(tmp)
            stamp = folder / "stamp.json"
            stamp.write_text('{"revision":14}')
            notes = folder / "notes.md"
            notes.write_text("Approved changes")
            (folder / "build.json").write_text(json.dumps({"checksum": self.checksum, "base": "base"}))
            for name in gh.names(14):
                (folder / name).write_text(name)
            previous = {"tag_name": "oh-my-paseo-r13"}
            public = {**self.draft, "draft": False}
            with (
                patch.object(ship, "STAMP", stamp),
                patch.object(ship, "candidate", return_value=folder),
                patch.object(ship, "ensure_checkout"),
                patch.object(ship, "check_source"),
                patch.object(ship, "draft_for", return_value=self.draft),
                patch.object(ship, "digest", return_value=self.checksum),
                patch.object(ship, "execute") as cmd,
                patch.object(ship, "run", side_effect=["base", "", "build", "build", "base",
                             "packages/app/oh-my-paseo.json", "build", "base", "packages/app/oh-my-paseo.json"]),
                patch.object(ship, "api", side_effect=[previous, [], previous, public]),
                patch.object(ship, "main_ci", return_value={"id": 123, "conclusion": None}),
                patch.object(ship, "dispatch") as send,
            ):
                with patch("sys.argv", ["ship.py", "draft", "--notes", str(notes)]):
                    ship.main()
                send.assert_called_once_with(self.tag, self.checksum, publish=False)
                create = next(c.args for c in cmd.call_args_list if c.args[:3] == ("gh", "release", "create"))
                self.assertIn("--draft", create)
                self.assertEqual([p.name for p in create[-6:]], gh.names(14))
                with patch("sys.argv", ["ship.py", "publish"]):
                    ship.main()
                send.assert_called_with(self.tag, self.checksum, publish=True)
                self.assertTrue(any(c.args[:4] == ("gh", "run", "watch", "123") for c in cmd.call_args_list))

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

    def test_publish_requires_green_ci_and_same_draft(self):
        verified = gh.snapshot(self.draft, self.tag, self.checksum, draft=True)
        with patch.object(gh, "api") as api, patch.object(gh, "draft_for", return_value=self.draft):
            for state in (None, "failure", "cancelled"):
                api.return_value = {"workflow_runs": [{"event": "push", "conclusion": state}]}
                with self.assertRaises(ValueError):
                    gh.publish(self.tag, self.checksum, "commit", verified)
            green = {"workflow_runs": [{"event": "push", "conclusion": "success"}]}
            api.return_value = green
            with self.assertRaises(ValueError):
                gh.publish(self.tag, self.checksum, "commit", "changed")
            self.assertTrue(all(call.args[0].startswith("actions/") for call in api.call_args_list))
            api.side_effect = [green, {**self.draft, "draft": False, "html_url": "test release"}]
            gh.publish(self.tag, self.checksum, "commit", verified)
            self.assertEqual(api.call_args.args[:3], ("releases/42", "--method", "PATCH"))
            self.assertIn("draft=false", api.call_args.args)
            self.assertIn("make_latest=true", api.call_args.args)

    def test_public_update_requires_exact_installer_and_android_links(self):
        public = {**self.draft, "draft": False}
        gh.snapshot(public, self.tag, self.checksum, draft=False)
        for key, value in (("state", "starter"), ("digest", None), ("size", 0),
                           ("browser_download_url", "https://example.org/fake")):
            changed = copy.deepcopy(public)
            changed["assets"][0][key] = value
            with self.subTest(key=key), self.assertRaises(ValueError):
                gh.snapshot(changed, self.tag, self.checksum, draft=False)
