from pathlib import Path
import runpy
import unittest
from unittest.mock import patch


RUNNER = runpy.run_path(str(Path(__file__).resolve().parents[2] / "scripts/pstack-issues.py"))
ELIGIBILITY = RUNNER["eligibility"]
UNCHANGED_ISSUE = RUNNER["unchanged_issue"]
SUCCESSFUL_CI = RUNNER["successful_ci"]
MERGE = RUNNER["merge"]
READY_TO_MERGE = RUNNER["ready_to_merge"]
STOP = RUNNER["Stop"]


class IssueGateTest(unittest.TestCase):
    def setUp(self):
        self.issue = {
            "number": 11,
            "state": "open",
            "user": {"login": "ysj101"},
            "title": "[auto-docs] 利用案内を修正",
            "body": "対象: docs/local-readme.md\n\n## 完了条件\n案内を確認。\n",
            "labels": [],
        }

    def test_所有者の新規文書修正だけを受け付ける(self):
        self.assertEqual(ELIGIBILITY(self.issue, 10), "docs/local-readme.md")
        self.assertIsNone(ELIGIBILITY(self.issue, 11))
        self.assertIsNone(ELIGIBILITY(dict(self.issue, user={"login": "other"}), 10))
        self.assertIsNone(ELIGIBILITY(dict(self.issue, state="closed"), 10))
        self.assertIsNone(ELIGIBILITY(dict(self.issue, title="通常の Issue"), 10))
        with self.assertRaises(STOP):
            ELIGIBILITY(dict(self.issue, body="対象: scripts/build.mjs\n\n## 完了条件\n修正"), 10)

    def test_保留は再判定できるが依頼内容の変更は止める(self):
        job = {"number": 11, "target": "docs/local-readme.md",
               "input": [self.issue["title"], self.issue["body"]]}
        with patch.dict(UNCHANGED_ISSUE.__globals__, {"read_issue": lambda _: self.issue}):
            self.issue["labels"] = [{"name": "pending"}]
            self.assertFalse(UNCHANGED_ISSUE(job, 10))
            self.issue["labels"] = []
            self.assertTrue(UNCHANGED_ISSUE(job, 10))
            self.issue["body"] += "あとから別の指示を追加"
            with self.assertRaises(STOP):
                UNCHANGED_ISSUE(job, 10)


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
        job = {"pull": 12, "head": "reviewed", "base": "reviewed-base", "branch": "work"}
        pr = {"state": "open", "merged": False, "draft": True,
              "head": {"sha": "reviewed", "repo": {"full_name": repo}, "ref": "work"},
              "base": {"repo": {"full_name": repo}, "ref": "main"}}
        commands = []
        stubs = {
            "save": lambda *_: None,
            "unchanged_issue": lambda *_: True,
            "successful_ci": lambda *_: True,
            "github": lambda url: pr if "/pulls/" in url else {"commit": {"sha": "new-base"}},
            "run": lambda *args: commands.append(args),
        }
        with patch.dict(MERGE.__globals__, stubs), self.assertRaises(STOP):
            MERGE(None, job, 10)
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
            READY_TO_MERGE(12, True, {"base": "reviewed-base"}, 10)
        ready = ("gh", "pr", "ready", "12", "--repo", RUNNER["REPO"])
        self.assertEqual(commands, [ready, (*ready, "--undo")])
