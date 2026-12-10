import base64
import json
from pathlib import Path
import runpy
import subprocess
import tempfile
import unittest
from unittest.mock import Mock, patch


RUNNER = runpy.run_path(str(Path(__file__).resolve().parents[2] / "scripts/pstack-issues.py"))
ELIGIBILITY = RUNNER["eligibility"]
UNCHANGED_ISSUE = RUNNER["unchanged_issue"]
SUCCESSFUL_CI = RUNNER["successful_ci"]
MERGE = RUNNER["merge"]
READY_TO_MERGE = RUNNER["ready_to_merge"]
VALIDATE_CHANGE = RUNNER["validate_change"]
STOP = RUNNER["Stop"]


class IssueGateTest(unittest.TestCase):
    def setUp(self):
        self.issue = {
            "number": 11,
            "state": "open",
            "user": {"login": "ysj101"},
            "title": "利用案内を修正",
            "body": "対象: docs/local-readme.md\n\n## 完了条件\n案内を確認。\n",
            "labels": [{"name": "Ready"}],
        }

    def test_Readyのついた所有者の既存Issueを受け付ける(self):
        self.assertEqual(ELIGIBILITY(self.issue), ["docs/local-readme.md"])
        self.assertIsNone(ELIGIBILITY(dict(self.issue, labels=[])))
        self.assertIsNone(ELIGIBILITY(dict(self.issue, user={"login": "other"})))
        self.assertIsNone(ELIGIBILITY(dict(self.issue, state="closed")))
        with self.assertRaises(STOP):
            ELIGIBILITY(dict(self.issue, body="対象: docs/local-readme.md\n\n## 完了条件\n"))

    def test_保留は再判定できるが依頼内容の変更は止める(self):
        job = {"number": 11, "targets": ["docs/local-readme.md"],
               "input": [self.issue["title"], self.issue["body"]]}
        stubs = {"read_issue": lambda _: self.issue, "ready_by_owner": lambda _: True}
        with patch.dict(UNCHANGED_ISSUE.__globals__, stubs):
            self.issue["labels"] = [{"name": "pending"}]
            self.assertFalse(UNCHANGED_ISSUE(job))
            self.issue["labels"] = [{"name": "Ready"}]
            self.assertTrue(UNCHANGED_ISSUE(job))
            self.issue["body"] += "あとから別の指示を追加"
            with self.assertRaises(STOP):
                UNCHANGED_ISSUE(job)

    def test_画面と実行環境の不具合を受け付ける(self):
        targets = ["platform/ui/preflight.ts", "runtimes/browser/build.ts"]
        body = f"対象: {', '.join(targets)}\n\n## 完了条件\n更新後の案内が表示される。"
        self.assertEqual(ELIGIBILITY(dict(self.issue, body=body)), targets)
        unstated = dict(self.issue, body="## 完了条件\n更新後の案内が表示される。")
        self.assertEqual(ELIGIBILITY(unstated), [])
        with self.assertRaises(STOP):
            ELIGIBILITY(dict(self.issue, body=body + "\n隔離の変更も含む。"))

    def test_対象欄はパスの種類や数を制限せず参考情報として受け付ける(self):
        targets = [
            "platform/ui/exercise.ts", "platform/ui/app.ts", "platform/styles.css",
            "tests/e2e/new.spec.ts", "docs/spec.md", "missions/csp/manifest.ts", ".github/workflows/ci.yml",
        ]
        conditions = "\n\n## 完了条件\n画面の案内を表示する。"
        body = "対象: " + ", ".join(targets) + conditions
        self.assertEqual(ELIGIBILITY(dict(self.issue, body=body)), targets)
        for hint in ("", "platform/ui/app.ts,", "platform/ui/app.ts, platform/ui/app.ts"):
            with self.subTest(hint=hint), self.assertRaises(STOP):
                ELIGIBILITY(dict(self.issue, body=f"対象: {hint}" + conditions))

    def test_対象の記載がない公開待ちの依頼も再判定できる(self):
        self.issue["body"] = "## 完了条件\n画面の案内を表示する。"
        job = dict(number=11, input=[self.issue["title"], self.issue["body"]])
        stubs = {"read_issue": lambda _: self.issue, "ready_by_owner": lambda _: True}
        with patch.dict(UNCHANGED_ISSUE.__globals__, stubs):
            for saved_targets in ([], ["platform/ui/screen.ts", "platform/styles.css"]):
                with self.subTest(saved_targets=saved_targets):
                    self.assertTrue(UNCHANGED_ISSUE(dict(job, targets=saved_targets)))

    def test_確認先の課題IDは画面の修正依頼に含めない(self):
        conditions = "\n## 完了条件\n説明がボタンに重ならない。\n"
        for target_line, targets in (
            ("", []),
            ("対象: platform/styles.css\n", ["platform/styles.css"]),
        ):
            with self.subTest(target_line=target_line):
                body = target_line + "確認した課題: csp, sql-where\n" + conditions
                self.assertEqual(ELIGIBILITY(dict(self.issue, body=body)), targets)
                self.assertEqual(RUNNER["request_body"](body), target_line + conditions)

    def test_確認先に課題ID以外があるか依頼本文が対象外なら止める(self):
        conditions = "\n## 完了条件\n説明がボタンに重ならない。\n"
        body = "確認した課題: csp\n" + conditions
        for issue in (
            dict(self.issue, body="確認した課題: csp, 描画の修正\n" + conditions),
            dict(self.issue, body="確認した課題: \n" + conditions),
            dict(self.issue, body=body + "アクセス制御も変更する。"),
            dict(self.issue, title="アクセス制御の変更", body=body),
            dict(self.issue, body=conditions + "確認した課題: csp\n"),
        ):
            with self.subTest(issue=issue), self.assertRaises(STOP):
                ELIGIBILITY(issue)

    def test_進行中のPRは正しいIssue番号で照合する(self):
        existing = RUNNER["existing_pulls"]
        pulls = ('[{"number":347,"title":"画面の修正 (#285)","body":"","headRefName":"work","isCrossRepository":false},'
                 '{"number":348,"title":"別の修正 (#285)","body":"","headRefName":"work","isCrossRepository":true},'
                 '{"number":349,"title":"参考にした修正","body":"#285 で確認","headRefName":"reference"},'
                 '{"number":350,"title":"画面の修正","body":"Closes #285","headRefName":"desktop"},'
                 '{"number":351,"title":"修正 https://github.com/ysj101/patchquest/issues/285","body":"","headRefName":"linked"},'
                 '{"number":352,"title":"修正 https://github.com/another/repo/issues/285","body":"","headRefName":"unrelated"},'
                 '{"number":999,"title":"別の修正","body":"#2850","headRefName":"other","isCrossRepository":false}]')
        with patch.dict(existing.__globals__, {"run": lambda *_: pulls}):
            self.assertEqual(existing(285), [347, 348, 350, 351])
            self.assertEqual(existing(285, "work"), [348, 350, 351])

    def test_最後にReadyを付けた人が所有者なら通す(self):
        check = RUNNER["ready_by_owner"]
        events = [
            {"id": 1, "event": "labeled", "label": {"name": "Ready"}, "actor": {"login": "ysj101"}},
            {"id": 2, "event": "labeled", "label": {"name": "Ready"}, "actor": {"login": "other"}},
        ]
        with patch.dict(check.__globals__, {"github": lambda *_: [events[:1], events[1:]]}):
            self.assertFalse(check(285))
            events.pop()
            self.assertTrue(check(285))
            events[0]["event"] = "unlabeled"
            self.assertFalse(check(285))


class ChangeGateTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.git("init", "-q")
        self.write("README.md", "旧版\n")
        self.write("platform/ui/exercise.ts", "旧版\n")
        self.git("add", "--", "README.md", "platform/ui/exercise.ts")
        self.git("-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-qm", "test")
        self.base = self.git("rev-parse", "HEAD")

    def git(self, *args):
        return RUNNER["git"](self.root, *args)

    def write(self, path, content="追加\n"):
        file = self.root / path
        file.parent.mkdir(parents=True, exist_ok=True)
        file.write_text(content)
        return file

    def test_対象欄にない既存ファイルと新規のテストや文書を取り込む(self):
        self.write("README.md", "新版\n")
        self.write("platform/ui/exercise.ts", "新版\n")
        paths = [
            "README.md", "platform/ui/exercise.ts", "platform/ui/new.ts",
            "tests/e2e/new.spec.ts", "tests/e2e/画面\n確認.spec.ts", "docs/new guide.md", "docs/new.md",
        ]
        for path in paths[2:]:
            self.write(path)
        self.assertCountEqual(VALIDATE_CHANGE(self.root, self.base), paths)
        self.assertEqual(self.git("diff", "--name-only"), "")
        self.assertEqual(self.git("ls-files", "--others", "--exclude-standard"), "")
        self.assertCountEqual(VALIDATE_CHANGE(self.root, self.base), paths)

    def test_削除と名前変更を差分に取り込む(self):
        self.git("mv", "README.md", "guide.md")
        (self.root / "platform/ui/exercise.ts").unlink()
        paths = ["README.md", "guide.md", "platform/ui/exercise.ts"]
        self.assertCountEqual(VALIDATE_CHANGE(self.root, self.base), paths)
        self.assertCountEqual(VALIDATE_CHANGE(self.root, self.base), paths)

    def test_保護対象は新規ファイルでもステージ済みでも拒む(self):
        for path in (
            ".GitHub/workflows/ci.yml", ".githooks/pre-commit", "scripts/pstack-new.py",
            "package.json", "pnpm-lock.yaml", "pnpm-workspace.yaml", ".machine/cache/asset",
            "platform/ui/security-status.ts", "platform/ui/request-sender.ts",
            "missions/onboarding/content.ts", "catalog/index.ts", "apps/notes/index.ts",
        ):
            with self.subTest(path=path):
                file = self.write(path)
                with self.assertRaisesRegex(STOP, "保護対象"):
                    VALIDATE_CHANGE(self.root, self.base)
                self.git("add", "--", path)
                with self.assertRaisesRegex(STOP, "保護対象"):
                    VALIDATE_CHANGE(self.root, self.base)
                self.git("rm", "-f", "--", path)
                self.assertFalse(file.exists())

    def test_課題の画面検査だけは更新できるが教材そのものは拒む(self):
        self.write("missions/onboarding/__tests__/onboarding.spec.ts")
        self.assertEqual(VALIDATE_CHANGE(self.root, self.base), ["missions/onboarding/__tests__/onboarding.spec.ts"])
        self.write("missions/onboarding/__tests__/helper.ts")
        with self.assertRaisesRegex(STOP, "保護対象"):
            VALIDATE_CHANGE(self.root, self.base)

    def test_比較用の環境変数を追加すると通常の画面検査に直すよう求める(self):
        spec = "tests/e2e/guide.spec.ts"
        self.write(spec, "if (process.env.DEMO_GUIDE_PADDING === '1') compare();\n")
        paths = VALIDATE_CHANGE(self.root, self.base)
        with self.assertRaisesRegex(STOP, "別々の Playwright ケース"):
            RUNNER["require_default_browser_cases"](self.root, self.base, RUNNER["browser_specs"](paths))
        self.git("add", "--", spec)
        self.git("-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-qm", "existing")
        base = self.git("rev-parse", "HEAD")
        self.write(spec, "if (process.env.DEMO_GUIDE_PADDING === '1') compare();\ntest('通常表示', view);\n")
        paths = VALIDATE_CHANGE(self.root, base)
        RUNNER["require_default_browser_cases"](self.root, base, RUNNER["browser_specs"](paths))

    def test_シンボリックリンクとファイルモードの変更を拒む(self):
        link = self.root / "link"
        link.symlink_to(self.root.parent)
        with self.assertRaisesRegex(STOP, "シンボリックリンク"):
            VALIDATE_CHANGE(self.root, self.base)
        link.unlink()
        (self.root / "README.md").chmod(0o755)
        self.git("config", "core.fileMode", "false")
        with self.assertRaisesRegex(STOP, "モード"):
            VALIDATE_CHANGE(self.root, self.base)

    def test_リポジトリ外のパスを拒む(self):
        for path in ("../outside", "/tmp/outside", "docs/../../outside"):
            with self.subTest(path=path), self.assertRaisesRegex(STOP, "リポジトリ内"):
                RUNNER["validate_path"](self.root, path)

    def test_HEADの移動と空の差分を拒む(self):
        with self.assertRaisesRegex(STOP, "HEAD"):
            VALIDATE_CHANGE(self.root, "別のコミット")
        with self.assertRaisesRegex(STOP, "差分が空"):
            VALIDATE_CHANGE(self.root, self.base)

    def test_新規ファイルにも差分の上限と空白検査が適用される(self):
        self.write("new.ts", "a" * RUNNER["MAX_PATCH_BYTES"] + "\n")
        with self.assertRaisesRegex(STOP, "差分の上限"):
            VALIDATE_CHANGE(self.root, self.base)
        self.write("new.ts", "末尾に空白 \n")
        with self.assertRaises(subprocess.CalledProcessError) as error:
            VALIDATE_CHANGE(self.root, self.base)
        self.assertIn("trailing whitespace", error.exception.stdout)


class BrowserEvidenceTest(unittest.TestCase):
    def test_実行した比較条件と報告のない条件をレビューで区別できる(self):
        file = "tests/e2e/guide.spec.ts"
        missing = "tests/e2e/not-discovered.spec.ts"

        def suite(mode, actual):
            return {"title": mode, "file": file, "specs": [{
                "title": "フォーカス先を覆わない", "file": file,
                "tests": [{"projectName": "chrome", "results": [{"status": value} for value in actual]}],
            }]}

        fixed = suite("画面に固定する表示", ["failed", "passed"])
        failed, passed = fixed["specs"][0]["tests"][0]["results"]
        for result, measurement in [(failed, -25), (passed, 12)]:
            result["attachments"] = [{
                "name": "browser-comparison", "contentType": "application/json",
                "body": base64.b64encode(json.dumps({"gap": measurement}).encode()).decode(),
            }]
        cases = [suite("通常表示", ["passed"]), fixed, suite("未実行の比較", ["skipped"])]
        data = {"stats": {"expected": 1, "unexpected": 0, "flaky": 1, "skipped": 1},
                "suites": [{"title": file, "file": file, "specs": [], "suites": cases}]}
        with tempfile.TemporaryDirectory() as folder:
            report = Path(folder) / "report.json"
            log = Path(folder) / "e2e.log"
            report.write_text(json.dumps(data))
            log.write_text("2 passed, 1 skipped\n")
            result = RUNNER["e2e_summary"](report, log, {file, missing})
        self.assertIn('"通常表示 › フォーカス先を覆わない": passed', result)
        self.assertIn('"画面に固定する表示 › フォーカス先を覆わない": passed、測定値 {"gap": 12}', result)
        self.assertNotIn('{"gap": -25}', result)
        self.assertIn('"未実行の比較 › フォーカス先を覆わない": skipped', result)
        self.assertIn(f"{missing}: 実行されたケースはありません。", result)


class BuildChecksTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.directory = Path(directory.name)
        (self.directory / "checkout" / "plans").mkdir(parents=True)
        self.job = dict(number=11, branch="work", input=["画面の修正", "## 完了条件\n案内を確認"])
        self.commands = Mock()
        self.git = Mock(side_effect=lambda _, command, *args: "commit" if command == "rev-parse" else None)
        self.codex = Mock(side_effect=[
            ("implementation", "単体テストが成功。"),
            ("review", '{"head":"commit","approved":true,"summary":"確認済み"}'),
        ])
        self.checked_paths = Mock(side_effect=[["docs/spec.md"], ["docs/spec.md", "eslint-suppressions.json"]])
        self.stubs = {
            "run": self.commands, "git": self.git, "codex_events": self.codex,
            "validate_change": self.checked_paths, "prepare_checkout": Mock(), "save": Mock(),
        }

    def test_抑制を整理して差分を検査し直しE2Eの結果をレビューに渡す(self):
        def run(*args, **options):
            if args[:3] == ("pnpm", "exec", "playwright"):
                self.assertIn("--project", args)
                self.assertIn("chrome", args)
                self.assertIn("chrome-quiet", args)
                self.assertIn("--retries=2", args)
                self.assertNotIn("chrome-machine", args)
                self.assertEqual(options["timeout"], RUNNER["E2E_TIMEOUT_SECONDS"])
                options["output"].write("画面の確認が成功\n")
                Path(options["env"]["PLAYWRIGHT_JSON_OUTPUT_FILE"]).write_text(json.dumps({
                    "stats": {"expected": 1, "unexpected": 0, "flaky": 0, "skipped": 1},
                    "suites": [{"specs": [], "suites": [{"specs": [
                        {"file": "tests/e2e/screen.spec.ts", "tests": [
                            {"projectName": "chrome", "results": [{"status": "passed"}]},
                            {"projectName": "chrome-quiet", "results": [{"status": "skipped"}]},
                        ]},
                    ]}]}],
                }))

        self.commands.side_effect = run
        with patch.dict(RUNNER["build"].__globals__, self.stubs):
            RUNNER["build"](self.directory, self.job, None)
        self.assertEqual(self.checked_paths.call_count, 2)
        self.assertEqual([call.args[:3] for call in self.commands.call_args_list[1:]], [
            ("pnpm", "run", "lint:prune"), ("pnpm", "run", "check"),
            ("node", "scripts/build.mjs", "--test"), ("pnpm", "exec", "playwright"),
        ])
        self.assertEqual(self.job["paths"], ["docs/spec.md", "eslint-suppressions.json"])
        self.assertEqual(self.job["kind"], "fix")
        review = self.codex.call_args.args
        self.assertEqual(review[1:3], ("review", "review-json"))
        request = Path(review[3]).read_text()
        self.assertIn("## 呼び出し元が実行した E2E の結果", request)
        self.assertIn("[chrome] tests/e2e/screen.spec.ts", request)
        self.assertNotIn("[chrome-quiet] tests/e2e/screen.spec.ts", request)
        self.assertIn("期待どおり 1、失敗 0、再試行で成功 0、未実行 1", request)
        self.assertIn("画面の確認が成功", request)

    def test_E2Eの失敗や時間切れを記録してレビューの前に止める(self):
        for failure, reason in (
            (subprocess.CalledProcessError(1, "playwright"), "失敗"),
            (subprocess.TimeoutExpired("playwright", RUNNER["E2E_TIMEOUT_SECONDS"]), "制限時間"),
        ):
            with self.subTest(failure=failure):
                self.codex.reset_mock()
                self.codex.side_effect = [("implementation", "実装済み"), ("fix", "直した")]
                self.checked_paths.side_effect = [["docs/spec.md"]] * 4

                def run(*args, **options):
                    if args[:3] == ("pnpm", "exec", "playwright"):
                        options["output"].write("Playwright の診断\n")
                        raise failure

                self.commands.side_effect = run
                with patch.dict(RUNNER["build"].__globals__, self.stubs), self.assertRaisesRegex(STOP, reason):
                    RUNNER["build"](self.directory, self.job, None)
                self.assertEqual(self.codex.call_count, 2)
                fix = self.codex.call_args.args
                self.assertEqual(fix[1:3], ("fix-1", "implement"))
                self.assertIn("Playwright の診断", Path(fix[3]).read_text())
                self.assertIn("Playwright の診断", (self.directory / "e2e.log").read_text())
                self.assertFalse((self.directory / "review-request.md").exists())
                self.assertNotIn("phase", self.job)

    def test_検査が失敗したら一度だけ実装担当に直させてからレビューに進む(self):
        self.codex.side_effect = [
            ("implementation", "実装済み"), ("fix", "検査を直した"),
            ("review", '{"head":"commit","approved":true,"summary":"確認済み"}'),
        ]
        self.checked_paths.side_effect = [["docs/spec.md"]] * 4
        checks = iter([subprocess.CalledProcessError(1, "pnpm"), None])

        def run(*args, **options):
            if args[:3] == ("pnpm", "run", "check"):
                options["output"].write("check の診断\n")
                failure = next(checks)
                if failure:
                    raise failure
            if args[:3] == ("pnpm", "exec", "playwright"):
                Path(options["env"]["PLAYWRIGHT_JSON_OUTPUT_FILE"]).write_text(json.dumps({
                    "stats": {"expected": 1, "unexpected": 0, "flaky": 0, "skipped": 0},
                    "suites": [{"specs": [{"file": "tests/e2e/screen.spec.ts", "tests": [
                        {"projectName": "chrome", "results": [{"status": "passed"}]},
                    ]}]}],
                }))

        self.commands.side_effect = run
        with patch.dict(RUNNER["build"].__globals__, self.stubs):
            RUNNER["build"](self.directory, self.job, None)
        phases = [call.args[1] for call in self.codex.call_args_list]
        self.assertEqual(phases, ["implement", "fix-1", "review"])
        self.assertIn("check の診断", (self.directory / "fix-request-1.md").read_text())
        self.assertEqual(self.job["phase"], "publish")
        self.assertEqual(self.job["implement"], "fix")


    def test_レビューが差し戻したら指摘を実装担当に一度だけ戻して再レビューする(self):
        for second, phase in (('true', "publish"), ('false', None)):
            with self.subTest(second=second):
                self.codex.reset_mock()
                self.codex.side_effect = [
                    ("implementation", "実装済み"),
                    ("review", '{"head":"commit","approved":false,"summary":"矢印の向きの検査がない"}'),
                    ("review-fix", "検査を足した"),
                    ("review-2", '{"head":"commit","approved":' + second + ',"summary":"確認済み"}'),
                ]
                self.checked_paths.side_effect = [["docs/spec.md"]] * 6
                self.job.pop("phase", None)

                def run(*args, **options):
                    if args[:3] == ("pnpm", "exec", "playwright"):
                        Path(options["env"]["PLAYWRIGHT_JSON_OUTPUT_FILE"]).write_text(json.dumps({
                            "stats": {"expected": 1, "unexpected": 0, "flaky": 0, "skipped": 0},
                            "suites": [{"specs": [{"file": "tests/e2e/screen.spec.ts", "tests": [
                                {"projectName": "chrome", "results": [{"status": "passed"}]},
                            ]}]}],
                        }))

                self.commands.side_effect = run
                with patch.dict(RUNNER["build"].__globals__, self.stubs):
                    if phase:
                        RUNNER["build"](self.directory, self.job, None)
                    else:
                        with self.assertRaisesRegex(STOP, "独立レビュー"):
                            RUNNER["build"](self.directory, self.job, None)
                phases = [call.args[1] for call in self.codex.call_args_list]
                self.assertEqual(phases, ["implement", "review", "review-fix-1", "review-2"])
                self.assertIn("矢印の向きの検査がない", (self.directory / "review-fix-1.md").read_text())
                commits = [call.args[1:] for call in self.git.call_args_list if call.args[1] == "commit"]
                amended = [command for command in commits if "--amend" in command]
                self.assertEqual(len(amended), 1 if second == "true" else 2)
                self.assertEqual(self.job.get("phase"), phase)


class ConflictRecoveryTest(unittest.TestCase):
    def setUp(self):
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        self.directory = Path(temporary.name)
        self.remote = self.directory / "repository"
        self.remote.mkdir()
        self.git(self.remote, "init", "-q", "-b", "main")
        (self.remote / "README.md").write_text("旧版\n")
        (self.remote / "other.md").write_text("変更しない行\n")
        self.commit("共通の基準")
        self.old_base = self.git(self.remote, "rev-parse", "HEAD")
        self.git(self.remote, "switch", "-q", "-c", "codex/auto-ready-11")
        (self.remote / "README.md").write_text("PR の変更\n")
        self.commit("PR の変更")
        self.previous = self.git(self.remote, "rev-parse", "HEAD")
        self.git(self.remote, "switch", "-q", "main")
        (self.remote / "README.md").write_text("main の変更\n")
        browser_spec = self.remote / RUNNER["RECOVERY_BROWSER_SPEC"]
        browser_spec.parent.mkdir(parents=True)
        browser_spec.write_text("// 配布物の画面検査\n")
        self.git(self.remote, "add", "--", RUNNER["RECOVERY_BROWSER_SPEC"])
        self.commit("main の変更")
        self.base = self.git(self.remote, "rev-parse", "HEAD")
        (self.directory / "request.md").write_text("## 完了条件\n説明を更新する。\n")
        self.job = {
            "number": 11, "pull": 12, "phase": "publish", "branch": "codex/auto-ready-11",
            "head": self.previous, "base": self.old_base, "implement": "old-implementation",
            "review": "old-review",
        }
        self.repair = RUNNER["repair"]
        self.stubs = {
            "REMOTE": str(self.remote), "git": self.git, "prepare_checkout": Mock(),
            "local_check": Mock(), "local_e2e": Mock(return_value="E2E 合格"),
            "check_summary": Mock(return_value="ローカル検査合格"),
        }

    def git(self, directory, *args, **options):
        return RUNNER["git"](directory, "-c", "user.name=Test", "-c",
                             "user.email=test@example.invalid", *args, **options)

    def commit(self, message):
        self.git(self.remote, "add", "--", "README.md", "other.md")
        self.git(self.remote, "commit", "-qm", message)

    def test_両方の変更を含むコミットを作ってCIの後で再レビューする(self):
        def codex(directory, phase, *args):
            checkout = directory / "checkout"
            if phase == "resolve":
                self.assertIn("<<<<<<<", (checkout / "README.md").read_text())
                (checkout / "README.md").write_text("main の変更\nPR の変更\n")
                return "new-implementation", "両方の変更を維持"
            self.assertEqual(phase, "review")
            self.assertEqual(args[-2], self.base)
            self.assertIn("配布物の確認（Chrome）が合格", Path(args[1]).read_text())
            self.assertIn(RUNNER["RECOVERY_BROWSER_SPEC"], Path(args[1]).read_text())
            return "new-review", json.dumps({"head": args[-1], "approved": True, "summary": "確認済み"})

        with patch.dict(self.repair.__globals__, dict(self.stubs, codex_events=codex)):
            self.repair(self.directory, self.job, self.base)
            self.assertTrue(self.job["recovery_review_pending"])
            self.assertEqual(self.job["review"], "old-review")
            RUNNER["review_recovery"](self.directory, self.job)
        checkout = self.directory / "recovery-ci" / "checkout"
        self.assertEqual(self.git(checkout, "rev-list", "--parents", "-1", "HEAD").split(),
                         [self.job["head"], self.base, self.previous])
        self.assertEqual(self.job["previous_head"], self.previous)
        self.assertEqual(self.job["phase"], "publish")
        self.assertEqual(self.job["paths"], ["README.md"])
        self.assertNotIn("recovery_review_pending", self.job)
        self.assertEqual(self.job["review"], "new-review")
        self.stubs["local_check"].assert_not_called()
        self.stubs["local_e2e"].assert_not_called()

    def test_競合していないファイルを変更したら検査や公開に進まない(self):
        def codex(directory, *_):
            (directory / "checkout" / "other.md").write_text("意図しない変更\n")
            return "implementation", "変更"

        with patch.dict(self.repair.__globals__, dict(self.stubs, codex_events=codex)):
            with self.assertRaisesRegex(STOP, "競合箇所以外"):
                self.repair(self.directory, self.job, self.base)
        self.stubs["local_check"].assert_not_called()
        self.assertNotIn("previous_head", self.job)

    def test_競合の印が残っていたら検査や公開に進まない(self):
        codex = Mock(return_value=("implementation", "未解消"))
        with patch.dict(self.repair.__globals__, dict(self.stubs, codex_events=codex)):
            with self.assertRaises(subprocess.CalledProcessError):
                self.repair(self.directory, self.job, self.base)
        self.stubs["local_check"].assert_not_called()

    def existing_pull(self):
        repo = RUNNER["REPO"]
        return {
            "state": "open", "user": {"login": RUNNER["OWNER"]}, "labels": [],
            "draft": False, "merged": False, "mergeable": True, "mergeable_state": "clean",
            "head": {"repo": {"full_name": repo}, "ref": "observation-log", "sha": self.previous},
            "base": {"repo": {"full_name": repo}, "ref": "main"},
        }

    def existing_pull_stubs(self, pull):
        issue = {
            "state": "open", "user": {"login": RUNNER["OWNER"]}, "labels": [{"name": "Ready"}],
            "title": "案内を修正", "body": "## 完了条件\n両方の案内を表示する。\n",
        }
        return dict(
            self.stubs, github=Mock(return_value=pull), read_issue=Mock(return_value=issue),
            ready_by_owner=Mock(return_value=True), main_head=Mock(return_value=self.base),
            existing_pulls=Mock(return_value=[12]), merge=Mock(),
        )

    def test_定期実行が既存PRのブランチだけに解消を反映する(self):
        queue_pull = RUNNER["queue_pull"]
        pull = self.existing_pull()
        stubs = self.existing_pull_stubs(pull)
        self.git(self.remote, "branch", "observation-log", self.previous)
        directory = self.directory / "pull-recovery" / "12"
        state_file = directory / "state.json"

        def github(_):
            pull["head"]["sha"] = self.git(self.remote, "rev-parse", "observation-log")
            return pull

        def codex(directory, phase, mode, request):
            self.assertEqual((phase, mode), ("resolve", "implement"))
            self.assertIn("両方の案内を表示する", Path(request).read_text())
            file = directory / "checkout" / "README.md"
            self.assertIn("<<<<<<<", file.read_text())
            file.write_text("main の変更\nPR の変更\n")
            return "new-implementation", "両方の案内を表示"

        with patch.dict(queue_pull.__globals__, dict(stubs, codex_events=codex, github=github)):
            queue_pull(self.directory, 12, 11)
            RUNNER["tick"](self.directory, None)
            job = json.loads(state_file.read_text())
            self.assertEqual((job["phase"], job["head"]), ("publish-resolution", self.previous))
            self.assertEqual(self.git(self.remote, "rev-parse", "observation-log"), self.previous)
            RUNNER["tick"](self.directory, None)
            RUNNER["tick"](self.directory, None)
        checkout = directory / "recovery" / "checkout"
        self.assertEqual(self.git(checkout, "rev-list", "--parents", "-1", "HEAD").split(),
                         [job["prepared_head"], self.base, self.previous])
        self.assertEqual(self.git(self.remote, "rev-parse", "observation-log"), job["prepared_head"])
        self.assertEqual(self.git(self.remote, "rev-parse", "main"), self.base)
        self.assertEqual(json.loads(state_file.read_text())["phase"], "review-resolution")
        stubs["merge"].assert_not_called()

    def test_保存済みの解消は反映登録まで待ちPRが進んだ場合は送信しない(self):
        pull = self.existing_pull()
        stubs = self.existing_pull_stubs(pull)
        directory = self.directory / "pull-recovery" / "12"
        directory.mkdir(parents=True)
        job = dict(self.job, phase="prepared", branch="observation-log", prepared_head="prepared")
        RUNNER["save"](directory, job)
        tick = RUNNER["tick_queued_pulls"]
        with patch.dict(tick.__globals__, dict(stubs, git=Mock())):
            self.assertFalse(tick(self.directory, None))
            stubs["github"].assert_not_called()
            RUNNER["queue_prepared_publication"](self.directory, 12)
            pull["head"]["sha"] = self.base
            tick(self.directory, None)
            tick.__globals__["git"].assert_not_called()
        saved = json.loads((directory / "state.json").read_text())
        self.assertEqual(saved["phase"], "stopped")
        self.assertIn("コミットが変わりました", saved["reason"])

    def test_別のリポジトリのPRや対象Issueと無関係なPRを登録しない(self):
        pull = self.existing_pull()
        queue_pull = RUNNER["queue_pull"]
        stubs = self.existing_pull_stubs(pull)
        with patch.dict(queue_pull.__globals__, stubs):
            pull["head"]["repo"] = {"full_name": "someone/other"}
            with self.assertRaisesRegex(STOP, "このリポジトリ"):
                queue_pull(self.directory, 12, 11)
            pull["head"]["repo"] = {"full_name": RUNNER["REPO"]}
            stubs["existing_pulls"].return_value = []
            with self.assertRaisesRegex(STOP, "関連を確認できません"):
                queue_pull(self.directory, 12, 11)
        self.assertFalse((self.directory / "pull-recovery").exists())

    def test_登録後にPRのコミットが変わったら解消を始めない(self):
        pull = self.existing_pull()
        queue_pull = RUNNER["queue_pull"]
        codex = Mock()
        stubs = dict(self.existing_pull_stubs(pull), codex_events=codex)
        with patch.dict(queue_pull.__globals__, stubs):
            queue_pull(self.directory, 12, 11)
            pull["head"]["sha"] = self.base
            RUNNER["tick_queued_pulls"](self.directory, None)
        directory = self.directory / "pull-recovery" / "12"
        job = json.loads((directory / "state.json").read_text())
        self.assertEqual(job["phase"], "stopped")
        self.assertIn("コミットが変わりました", job["reason"])
        self.assertFalse((directory / "recovery").exists())
        codex.assert_not_called()

    def published_pull(self):
        pull = self.existing_pull()
        pull["head"]["sha"] = "resolved"
        directory = self.directory / "pull-recovery" / "12"
        spec = directory / "recovery" / "checkout" / RUNNER["RECOVERY_BROWSER_SPEC"]
        spec.parent.mkdir(parents=True)
        spec.touch()
        stubs = dict(self.existing_pull_stubs(pull), successful_ci=Mock(), review_resolution=Mock(),
                     ensure_no_other_pull=Mock(), squash_pull=Mock())
        issue = stubs["read_issue"].return_value
        job = dict(self.job, phase="published", base=self.base, branch="observation-log", prepared_head="resolved",
                   input=[issue["title"], issue["body"]], paths=["README.md"])
        RUNNER["save"](directory, job)
        return directory, pull, stubs

    def test_公開済みPRの同じコミットのCIと独立レビューが通ったらマージする(self):
        directory, pull, stubs = self.published_pull()
        stubs["successful_ci"].side_effect = [False, True, True, True]
        stubs["review_resolution"].return_value = "independent-review"
        tick = RUNNER["tick_queued_pulls"]
        with patch.dict(tick.__globals__, stubs):
            self.assertFalse(tick(self.directory, None))
            RUNNER["queue_published_merge"](self.directory, 12)
            self.assertEqual(json.loads((directory / "state.json").read_text())["phase"], "published")
            self.assertTrue((directory / "merge-request").is_file())
            self.assertTrue(tick(self.directory, None))
            stubs["review_resolution"].assert_not_called()
            tick(self.directory, None)
            stubs["squash_pull"].assert_not_called()
            pull["mergeable_state"] = "blocked"
            tick(self.directory, None)
            stubs["squash_pull"].assert_not_called()
            pull["mergeable_state"] = "clean"
            tick(self.directory, None)
            stubs["squash_pull"].assert_called_once_with(12, "resolved")
            pull.update(merged=True, merge_commit_sha="squash-result")
            tick(self.directory, None)
        for args in stubs["successful_ci"].call_args_list:
            self.assertEqual((args.args[0]["head"], args.args[1]), ("resolved", 12))
        stubs["review_resolution"].assert_called_once()
        job = json.loads((directory / "state.json").read_text())
        self.assertEqual((job["phase"], job["merge_sha"]), ("merged", "squash-result"))

    def test_独立レビューの差し戻しやmainの更新があれば既存PRをマージしない(self):
        directory, _, stubs = self.published_pull()
        stubs["successful_ci"].return_value = True
        tick = RUNNER["tick_queued_pulls"]
        with patch.dict(tick.__globals__, stubs):
            RUNNER["queue_published_merge"](self.directory, 12)
            RUNNER["begin_published_merge"](directory, json.loads((directory / "state.json").read_text()))
            saved = json.loads((directory / "state.json").read_text())
            stubs["review_resolution"].side_effect = STOP("独立レビューで差し戻し")
            tick(self.directory, None)
            rejected = json.loads((directory / "state.json").read_text())
            self.assertEqual(rejected["phase"], "stopped")
            self.assertIn("差し戻し", rejected["reason"])
            RUNNER["save"](directory, dict(saved, phase="merge-resolution", review="approved"))
            stubs["main_head"].return_value = "advanced"
            tick(self.directory, None)
        changed = json.loads((directory / "state.json").read_text())
        self.assertEqual(changed["phase"], "stopped")
        self.assertIn("main が進んだ", changed["reason"])
        stubs["squash_pull"].assert_not_called()

    def test_対象コミットの画面検査だけを独立レビューのやり直しに渡す(self):
        directory, _, stubs = self.published_pull()
        stubs["review_resolution"].return_value = "new-independent-review"
        state_file = directory / "state.json"
        job = json.loads(state_file.read_text())
        RUNNER["save"](directory, dict(job, phase="stopped", reason=RUNNER["PULL_REVIEW_REJECTED"]))
        report = self.directory / "report.json"
        report.write_text(json.dumps(dict(head="previous", result="Chrome: 2 passed")))
        with self.assertRaisesRegex(STOP, "対象コミットと一致しません"):
            RUNNER["queue_published_merge"](self.directory, 12, report)
        self.assertFalse((directory / "merge-request").exists())
        report.write_text(json.dumps(dict(head="resolved", result="Chrome: 2 passed")))
        RUNNER["queue_published_merge"](self.directory, 12, report)
        tick = RUNNER["tick_queued_pulls"]
        with patch.dict(tick.__globals__, stubs):
            tick(self.directory, None)
        self.assertEqual(stubs["review_resolution"].call_args.args[-1], "Chrome: 2 passed")
        self.assertFalse((directory / "merge-request").exists())
        stubs["squash_pull"].assert_not_called()

    def test_mainが進んだ停止中のPRを前回反映したコミットからやり直す(self):
        directory, _, stubs = self.published_pull()
        state_file = directory / "state.json"
        job = json.loads(state_file.read_text())
        RUNNER["save"](directory, dict(job, phase="stopped", reason="main が進みました", review="old-review"))
        (directory / "merge-request").touch()
        stubs["main_head"].return_value = "advanced"
        RUNNER["queue_pull_refresh"](self.directory, 12)
        self.assertEqual(json.loads(state_file.read_text())["phase"], "stopped")
        tick = RUNNER["tick_queued_pulls"]
        with patch.dict(tick.__globals__, stubs):
            tick(self.directory, None)
        revived = json.loads(state_file.read_text())
        self.assertEqual((revived["phase"], revived["head"]), ("queued", "resolved"))
        self.assertEqual(RUNNER["pull_recovery"](directory, revived).name, "recovery-2")
        self.assertNotIn("review", revived)
        self.assertFalse(revived["auto_merge"])
        self.assertFalse((directory / "merge-request").exists())
        stubs["squash_pull"].assert_not_called()

    def test_検査したファイル一式が解消結果と一致する場合だけ報告を引き継ぐ(self):
        queue_pull = RUNNER["queue_pull"]
        for matches in (True, False):
            with self.subTest(matches=matches):
                root = self.directory / str(matches)
                root.mkdir()
                pull = self.existing_pull()
                stubs = self.existing_pull_stubs(pull)
                with patch.dict(queue_pull.__globals__, stubs):
                    queue_pull(root, 12, 11)
                directory = root / "pull-recovery" / "12"
                job = json.loads((directory / "state.json").read_text())
                tree = "a" * 40 if matches else "b" * 40
                job.update(auto_merge=False, pending_browser_report=dict(tree=tree, result="Chrome: 3 passed"))
                stubs.update(git=Mock(side_effect=[self.previous, "merge-base", "a" * 40]),
                             recovery_checkout=Mock(), commit_recovery=Mock(return_value=("resolved", ["README.md"], None)))
                with patch.dict(queue_pull.__globals__, stubs):
                    RUNNER["prepare_queued_pull"](directory, job)
                self.assertIs(job["auto_merge"], matches)
                self.assertEqual("browser_report" in job, matches)

    def test_過去にローカルの画面検査で止まった管理下のPRを再判定する(self):
        tick = RUNNER["tick"]
        cache = Path("/cache")
        local_failure = "競合解消を停止しました。E2E のビルドまたは画面検査が失敗しました。e2e.log を確認してください。"
        for number, reason in [(10, "独立レビューの合格を確認できません。"), (11, local_failure)]:
            state = self.directory / str(number)
            state.mkdir()
            (state / "state.json").write_text(json.dumps(dict(
                self.job, number=number, phase="stopped", reason=reason, targets=[], input=["題名", "本文"],
            )))
        issue = {"state": "open", "title": "題名", "body": "本文", "labels": [{"name": "Ready"}]}
        process = Mock()
        with patch.dict(tick.__globals__, {
            "read_issue": Mock(return_value=issue), "ready_by_owner": Mock(return_value=True), "process": process,
        }):
            tick(self.directory, cache)
        process.assert_called_once()
        directory, job, cache_path = process.call_args.args
        self.assertEqual(directory, self.directory / "11")
        self.assertEqual(job["number"], 11)
        self.assertEqual(cache_path, cache)


class CiGateTest(unittest.TestCase):
    def test_同じPRとコミットで必須ジョブが成功した場合だけ通す(self):
        run = {
            "head_sha": "reviewed",
            "head_branch": "codex/auto-docs-11",
            "pull_requests": [{"number": 12}],
            "run_number": 41,
            "run_attempt": 2,
            "status": "completed",
            "conclusion": "success",
            "id": 42,
        }
        jobs = [{"name": job, "conclusion": "success"} for job in RUNNER["REQUIRED_JOBS"]]
        job = {"head": run["head_sha"], "branch": run["head_branch"]}

        def github(endpoint, *_):
            if "workflows" in endpoint:
                return {"workflow_runs": [run]}
            self.assertTrue(endpoint.endswith("/42/attempts/2/jobs"))
            return {"jobs": jobs}

        with patch.dict(SUCCESSFUL_CI.__globals__, {"github": github}):
            self.assertTrue(SUCCESSFUL_CI(job, 12))
            self.assertFalse(SUCCESSFUL_CI(job, 13))
            self.assertFalse(SUCCESSFUL_CI(dict(job, head="old"), 12))
            jobs.pop()
            self.assertFalse(SUCCESSFUL_CI(job, 12))
            run["conclusion"] = "failure"
            with self.assertRaises(STOP):
                SUCCESSFUL_CI(job, 12)

    def test_mainが進んだ管理下のPRは古いCIを使わず競合解消に進む(self):
        repo = RUNNER["REPO"]
        job = {"number": 11, "pull": 12, "head": "reviewed", "base": "reviewed-base", "branch": "work"}
        pr = {"state": "open", "merged": False, "draft": True,
              "head": {"sha": "reviewed", "repo": {"full_name": repo}, "ref": "work"},
              "base": {"repo": {"full_name": repo}, "ref": "main"}}
        commands = []
        repair = Mock()
        check = Mock()
        stubs = {
            "save": lambda *_: None,
            "unchanged_issue": lambda *_: True,
            "successful_ci": check,
            "repair": repair,
            "ensure_no_other_pull": lambda *_: None,
            "github": lambda url: pr if "/pulls/" in url else {"commit": {"sha": "new-base"}},
            "run": lambda *args: commands.append(args),
        }
        with patch.dict(MERGE.__globals__, stubs):
            MERGE(None, job)
            pr["head"]["sha"] = "human-edit"
            with self.assertRaisesRegex(STOP, "PR のコミット"):
                MERGE(None, job)
        repair.assert_called_once_with(None, job, "new-base")
        check.assert_not_called()
        self.assertEqual(commands, [])

    def test_修正コミットがPRに届くまで新しいCIの判定を始めない(self):
        repo = RUNNER["REPO"]
        job = {"number": 11, "pull": 12, "head": "resolved", "previous_head": "reviewed",
               "base": "current", "branch": "work", "recovery_review_pending": True}
        pr = {"state": "open", "merged": False, "draft": True,
              "head": {"sha": "reviewed", "repo": {"full_name": repo}, "ref": "work"},
              "base": {"repo": {"full_name": repo}, "ref": "main"}}
        git = Mock()
        check = Mock()
        stubs = {
            "save": Mock(), "unchanged_issue": Mock(return_value=True), "main_head": Mock(return_value="current"),
            "github": Mock(return_value=pr), "ensure_no_other_pull": Mock(), "git": git,
            "successful_ci": check,
        }
        with patch.dict(MERGE.__globals__, stubs):
            MERGE(Path("/state/11"), job)
            self.assertEqual(job["previous_head"], "reviewed")
            pr["head"]["sha"] = "resolved"
            MERGE(Path("/state/11"), job)
        git.assert_called_once_with(Path("/state/11/recovery-ci/checkout"), "push", "origin", "resolved:refs/heads/work")
        self.assertNotIn("previous_head", job)
        self.assertIn("recovered_at", job)
        check.assert_not_called()

    def test_修正後のCIと独立レビューの両方が通った場合だけマージする(self):
        repo = RUNNER["REPO"]
        job = {"number": 11, "pull": 12, "head": "resolved", "base": "current", "branch": "work",
               "recovered_at": "9999-01-01T00:00:00+00:00", "recovery_review_pending": True}
        pr = {"state": "open", "merged": False, "draft": True, "mergeable": True,
              "head": {"sha": "resolved", "repo": {"full_name": repo}, "ref": "work"},
              "base": {"repo": {"full_name": repo}, "ref": "main"}}
        commands = []
        def approve(_, saved):
            saved.pop("recovery_review_pending")

        review = Mock(side_effect=approve)
        check = Mock(side_effect=[False, True, True, True, False, True])

        def run(*args):
            commands.append(args)
            pr.update(merged=True, merge_commit_sha="squashed")

        stubs = {
            "save": Mock(), "unchanged_issue": Mock(return_value=True), "main_head": Mock(return_value="current"),
            "github": Mock(return_value=pr), "ensure_no_other_pull": Mock(), "run": run,
            "successful_ci": check, "review_recovery": review, "ready_to_merge": Mock(return_value=True),
        }
        with patch.dict(MERGE.__globals__, stubs):
            MERGE(None, job)
            review.assert_not_called()
            pr["mergeable"] = False
            with self.assertRaisesRegex(STOP, "競合"):
                MERGE(None, job)
            review.assert_not_called()
            pr["mergeable"] = True
            review.side_effect = STOP("差し戻し")
            with self.assertRaisesRegex(STOP, "差し戻し"):
                MERGE(None, job)
            self.assertEqual(commands, [])
            review.side_effect = approve
            MERGE(None, job)
            self.assertEqual(commands, [])
            MERGE(None, job)
            self.assertEqual(commands, [])
            MERGE(None, job)
        self.assertEqual(commands, [("gh", "pr", "merge", "12", "--repo", repo,
                                     "--squash", "--match-head-commit", "resolved")])
        self.assertEqual(job["phase"], "merged")

    def test_下書き解除中にmainが進んだら下書きに戻す(self):
        main = iter(["reviewed-base", "new-base"])
        commands = []
        stubs = {
            "unchanged_issue": lambda *_: True,
            "github": lambda _: {"commit": {"sha": next(main)}},
            "run": lambda *args: commands.append(args),
        }
        with patch.dict(READY_TO_MERGE.__globals__, stubs), self.assertRaises(STOP):
            READY_TO_MERGE(12, True, {"base": "reviewed-base"})
        ready = ("gh", "pr", "ready", "12", "--repo", RUNNER["REPO"])
        self.assertEqual(commands, [ready, (*ready, "--undo")])
