from pathlib import Path
import runpy
import subprocess
import tempfile
import unittest
from unittest.mock import patch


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
            ELIGIBILITY(dict(self.issue, body="対象: scripts/build.mjs\n\n## 完了条件\n修正"))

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

    def test_画面のファイルは事前登録なしで指定できる(self):
        targets = ["platform/ui/exercise.ts", "platform/ui/app.ts", "platform/styles.css"]
        conditions = "\n\n## 完了条件\n画面の案内を表示する。"
        body = "対象: " + ", ".join(targets) + conditions
        self.assertEqual(ELIGIBILITY(dict(self.issue, body=body)), targets)
        for path in (
            "platform/ui/request-sender.ts",
            "platform/ui/security-status.ts",
            "platform/ui/../orchestrator/orchestrator.ts",
            "platform/ui/brand/mark.svg",
        ):
            with self.subTest(path=path), self.assertRaises(STOP):
                ELIGIBILITY(dict(self.issue, body=f"対象: {path}" + conditions))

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

    def test_指定ファイルの差分だけを通す(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            subprocess.run(["git", "init", "-q", directory], check=True)
            git = lambda *args: RUNNER["git"](root, *args)
            (root / "README.md").write_text("旧版\n")
            (root / "other.md").write_text("現状\n")
            screen = root / "platform/ui/exercise.ts"
            screen.parent.mkdir(parents=True)
            screen.write_text("旧版\n")
            git("add", "--", "README.md", "other.md", "platform/ui/exercise.ts")
            git("-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "-qm", "test")
            base = git("rev-parse", "HEAD")
            (root / "README.md").write_text("新版\n")
            self.assertEqual(VALIDATE_CHANGE(root, base, ["README.md"]), ["README.md"])
            screen.write_text("新版\n")
            self.assertEqual(VALIDATE_CHANGE(root, base, []), ["README.md", "platform/ui/exercise.ts"])
            with self.assertRaises(STOP):
                VALIDATE_CHANGE(root, base, ["README.md"])
            (root / "other.md").write_text("対象外の変更\n")
            with self.assertRaises(STOP):
                VALIDATE_CHANGE(root, base, [])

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

    def test_mainが進んだ下書きPRは変更しない(self):
        repo = RUNNER["REPO"]
        job = {"number": 11, "pull": 12, "head": "reviewed", "base": "reviewed-base", "branch": "work"}
        pr = {"state": "open", "merged": False, "draft": True,
              "head": {"sha": "reviewed", "repo": {"full_name": repo}, "ref": "work"},
              "base": {"repo": {"full_name": repo}, "ref": "main"}}
        commands = []
        stubs = {
            "save": lambda *_: None,
            "unchanged_issue": lambda *_: True,
            "successful_ci": lambda *_: True,
            "ensure_no_other_pull": lambda *_: None,
            "github": lambda url: pr if "/pulls/" in url else {"commit": {"sha": "new-base"}},
            "run": lambda *args: commands.append(args),
        }
        with patch.dict(MERGE.__globals__, stubs), self.assertRaises(STOP):
            MERGE(None, job)
        self.assertEqual(commands, [])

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
