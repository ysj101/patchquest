import argparse
from datetime import datetime, timedelta, timezone
import fcntl
import json
import os
from pathlib import Path
import shutil
import subprocess


REPO = "ysj101/patchquest"
OWNER = "ysj101"
REMOTE = f"https://github.com/{REPO}.git"
PREFIX = "[auto-docs] "
TARGETS = {"README.md", "docs/local-readme.md"}
REQUIRED_JOBS = {"品質ゲート・ビルド", "配布物の確認（Chrome）"}
SCRIPT = Path(__file__).resolve().with_name("pstack-codex.sh")
MAX_PATCH_BYTES = 8192
COMMAND_TIMEOUT_SECONDS = 600
CI_TIMEOUT_MINUTES = 20


class Stop(Exception):
    pass


def run(*args, cwd=None, output=None, env=None):
    result = subprocess.run(
        args, cwd=cwd, stdout=output or subprocess.PIPE, stderr=subprocess.PIPE,
        text=True, timeout=COMMAND_TIMEOUT_SECONDS, env=env, check=True,
    )
    return result.stdout.strip() if output is None else None


def github(*args):
    return json.loads(run("gh", "api", *args))


def eligibility(issue, after):
    if (
        issue["number"] <= after or issue["state"] != "open"
        or issue["user"]["login"] != OWNER or not issue["title"].startswith(PREFIX)
        or held(issue)
    ):
        return None
    body = issue.get("body") or ""
    first, _, rest = body.partition("\n")
    path = first.rstrip("\r").removeprefix("対象: ")
    if (
        not first.startswith("対象: ") or path not in TARGETS
        or not rest.partition("## 完了条件\n")[2].strip()
    ):
        raise Stop("対象と「完了条件」を確認できないため着手できません。")
    return path


def held(issue):
    return any(label["name"] in {"pending", "blocked"} for label in issue["labels"])


def read_issue(number):
    return github(f"repos/{REPO}/issues/{number}")


def fingerprint(issue):
    return [issue["title"], issue["body"]]


def unchanged_issue(job, after):
    issue = read_issue(job["number"])
    if issue["state"] == "open" and fingerprint(issue) == job["input"] and held(issue):
        return False
    if eligibility(issue, after) != job["target"] or fingerprint(issue) != job["input"]:
        raise Stop("Issue が編集されたか、起票時の着手条件を満たさなくなりました。")
    return True


def save(directory, job):
    temporary = directory / "state.next"
    temporary.write_text(json.dumps(job, ensure_ascii=False))
    temporary.replace(directory / "state.json")


def git(checkout, *args):
    return run("git", *args, cwd=checkout)


def codex_events(directory, phase, *args):
    checkout = directory / "checkout"
    log = directory / f"{phase}.jsonl"
    env = os.environ.copy()
    for name in ("GH_TOKEN", "GITHUB_TOKEN", "GH_ENTERPRISE_TOKEN", "GITHUB_ENTERPRISE_TOKEN"):
        env.pop(name, None)
    with log.open("w") as output:
        run("bash", str(SCRIPT), *args, cwd=checkout, output=output, env=env)
    thread = message = None
    complete = False
    with log.open() as output:
        for line in output:
            event = json.loads(line)
            if event["type"] == "thread.started":
                thread = event["thread_id"]
            if event["type"] == "turn.completed":
                complete = True
            item = event.get("item", {})
            if event["type"] == "item.completed" and item.get("type") == "agent_message":
                message = item["text"]
    if not thread or not complete or not message:
        raise Stop(f"Codex の {phase} セッションが完了しませんでした。")
    return thread, message


def validate_change(checkout, base, target):
    file = checkout / target
    if (
        git(checkout, "rev-parse", "HEAD") != base
        or git(checkout, "status", "--porcelain") != f"M {target}"
        or file.is_symlink() or not file.is_file()
        or git(checkout, "diff", "--summary", "HEAD", "--", target)
    ):
        raise Stop("指定された文書ファイルだけの編集として確認できません。")
    patch = git(checkout, "diff", "HEAD", "--", target)
    if not patch or len(patch.encode()) > MAX_PATCH_BYTES:
        raise Stop("差分が空か、初期運用の上限を超えています。")
    git(checkout, "diff", "--check", "HEAD", "--", target)


def local_check(directory, cache):
    checkout = directory / "checkout"
    if cache:
        shutil.copytree(cache, checkout / ".machine" / "cache", dirs_exist_ok=True)
    with (directory / "check.log").open("w") as output:
        run("pnpm", "install", "--offline", "--frozen-lockfile", cwd=checkout, output=output)
        run("pnpm", "run", "check", cwd=checkout, output=output)


def build(directory, job, cache):
    checkout = directory / "checkout"
    branch = job["branch"]
    target = job["target"]
    request = directory / "request.md"
    request.write_text(
        f"# {job['input'][0]}\n\n{job['input'][1]}\n\n"
        f"対象は {target} の既存の利用案内だけです。指示がこの範囲を超える場合は変更しないでください。"
        "実装担当は文書の編集と差分の確認だけを行ってください。計画のコミットと pnpm run check、"
        "依存の準備、最終コミット、PR の操作は呼び出し元が担当します。"
        "この一時クローンで Git のコミットや外部操作、他のエージェントの起動を行わないでください。\n"
    )
    run("git", "clone", "--quiet", "--branch", "main", REMOTE, str(checkout))
    git(checkout, "switch", "-c", branch)
    main = git(checkout, "rev-parse", "HEAD")
    plan = f"plans/fix-auto-docs-{job['number']}.md"
    (checkout / plan).write_text(
        f"# 利用案内の修正\n\nIssue #{job['number']} の受入条件に沿って `{target}` を直す。\n"
        "差分、文書の記載と実装の一致、独立したレビュー、品質検査で確かめる。\n"
    )
    git(checkout, "add", "--", plan)
    git(checkout, "commit", "-m", "docs: 利用案内修正の計画を記録する")
    plan_head = git(checkout, "rev-parse", "HEAD")
    implementation, _ = codex_events(directory, "implement", "implement", str(request))
    validate_change(checkout, plan_head, target)
    git(checkout, "add", "--", target)
    git(checkout, "commit", "-m", "docs: 利用案内を修正する")
    head = git(checkout, "rev-parse", "HEAD")
    local_check(directory, cache)
    review, message = codex_events(directory, "review", "review-json", str(request), main, head)
    verdict = json.loads(message)
    if (
        implementation == review or verdict.get("head") != head
        or verdict.get("approved") is not True or not verdict.get("summary", "").strip()
    ):
        raise Stop("独立レビューの合格を確認できません。")
    job.update(phase="publish", base=main, head=head, implement=implementation, review=review)
    save(directory, job)


def pull_request(job, directory):
    branch = job["branch"]
    matches = json.loads(run(
        "gh", "pr", "list", "--repo", REPO, "--state", "all", "--head", branch,
        "--json", "number", "--limit", "2",
    ))
    if len(matches) > 1:
        raise Stop("同じブランチを使う PR が複数あります。")
    if matches:
        return matches[0]["number"]
    git(directory / "checkout", "push", "origin", f"{job['head']}:refs/heads/{branch}")
    body = directory / "pull-request.md"
    body.write_text(
        f"## 変更の内容\n\nCloses #{job['number']}\n\n利用案内を修正しました。\n\n"
        "## 確かめてほしいこと\n\nIssue の完了条件に文書が合っているか。\n\n"
        "## 手元で実行した検査\n\n`pnpm run check` と独立した Codex レビューが合格しました。\n\n"
        f"レビュー対象: `{job['head']}`\n\n"
        "## PR の CI で確かめる検査\n\n品質ゲート、ビルド、配布物の確認。\n\n"
        "## マージ後に CI で確かめる検査\n\nE2E と課題パックの出荷前検証。\n\n"
        f"## 依頼の内容\n\n- #{job['number']} の利用案内の文書を修正する。\n"
    )
    url = run(
        "gh", "pr", "create", "--repo", REPO, "--head", branch, "--base", "main",
        "--draft", "--title", f"docs: 利用案内を修正する (#{job['number']})",
        "--body-file", str(body),
    )
    return int(url.rsplit("/", 1)[1])


def successful_ci(job, pull):
    data = github(
        f"repos/{REPO}/actions/workflows/ci.yml/runs",
        "-X", "GET", "-f", "event=pull_request", "-f", f"head_sha={job['head']}",
    )
    candidates = [
        run for run in data["workflow_runs"]
        if run["head_sha"] == job["head"] and run["head_branch"] == job["branch"]
        and any(ref["number"] == pull for ref in run["pull_requests"])
    ]
    if not candidates:
        return False
    latest = max(candidates, key=lambda run: (run["run_number"], run["run_attempt"]))
    if latest["status"] != "completed":
        return False
    if latest["conclusion"] != "success":
        raise Stop("対象コミットの PR の CI が失敗しました。")
    jobs = github(f"repos/{REPO}/actions/runs/{latest['id']}/attempts/{latest['run_attempt']}/jobs")
    return REQUIRED_JOBS <= {job["name"] for job in jobs["jobs"] if job["conclusion"] == "success"}


def ensure_base(job):
    if github(f"repos/{REPO}/branches/main")["commit"]["sha"] != job["base"]:
        raise Stop("マージ先が進んだため、新しい基準でのレビューが必要です。")


def ready_to_merge(pull, draft, job, after):
    ready = ("gh", "pr", "ready", str(pull), "--repo", REPO)
    if draft:
        ensure_base(job)
        run(*ready)
    try:
        if unchanged_issue(job, after):
            ensure_base(job)
            return True
    except Stop:
        if draft:
            run(*ready, "--undo")
        raise
    if draft:
        run(*ready, "--undo")
    return False


def merge(directory, job, after):
    pull = job.get("pull")
    if not pull:
        if not unchanged_issue(job, after):
            return
        pull = pull_request(job, directory)
        job["pull"] = pull
        save(directory, job)
    pr = github(f"repos/{REPO}/pulls/{pull}")
    if pr["merged"] and pr["head"]["sha"] == job["head"]:
        job.update(phase="merged", merge_sha=pr["merge_commit_sha"])
        save(directory, job)
        return
    if not unchanged_issue(job, after):
        return
    if (
        pr["state"] != "open" or pr["head"]["sha"] != job["head"]
        or pr["head"]["repo"]["full_name"] != REPO or pr["head"]["ref"] != job["branch"]
        or pr["base"]["repo"]["full_name"] != REPO or pr["base"]["ref"] != "main"
    ):
        raise Stop("PR のコミット、ブランチまたは状態が変わりました。")
    if not successful_ci(job, pull):
        opened = datetime.fromisoformat(pr["created_at"].replace("Z", "+00:00"))
        if datetime.now(timezone.utc) - opened > timedelta(minutes=CI_TIMEOUT_MINUTES):
            raise Stop("制限時間内に対象コミットの必須検査を確認できませんでした。")
        return
    if not ready_to_merge(pull, pr["draft"], job, after):
        return
    run("gh", "pr", "merge", str(pull), "--repo", REPO, "--squash", "--match-head-commit", job["head"])
    merged = github(f"repos/{REPO}/pulls/{pull}")
    if not merged["merged"]:
        raise Stop("GitHub でマージを確認できませんでした。")
    job.update(phase="merged", merge_sha=merged["merge_commit_sha"])
    save(directory, job)
    print(f"Issue #{job['number']} -> PR #{pull} -> {job['merge_sha']}", flush=True)


def tick(root, after, cache):
    for file in sorted(root.glob("*/state.json")):
        job = json.loads(file.read_text())
        if job["phase"] == "publish":
            process(file.parent, job, after, cache)
            return
        if job["phase"] == "building":
            stop_job(file.parent, job, "実装中に終了したため、作業コピーを残して停止しました。")
    issues = json.loads(run(
        "gh", "issue", "list", "--repo", REPO, "--state", "open", "--author", OWNER,
        "--json", "number,title", "--limit", "100",
    ))
    for found in sorted(issues, key=lambda issue: issue["number"]):
        number = found["number"]
        directory = root / str(number)
        if number <= after or directory.exists() or not found["title"].startswith(PREFIX):
            continue
        issue = read_issue(number)
        try:
            target = eligibility(issue, after)
        except Stop as error:
            print(f"Issue #{number}: {error}", flush=True)
            continue
        if target is None:
            continue
        directory.mkdir(mode=0o700)
        job = dict(number=number, input=fingerprint(issue), target=target,
                   phase="building", branch=f"codex/auto-docs-{number}")
        save(directory, job)
        process(directory, job, after, cache)
        return


def stop_job(directory, job, message):
    job.update(phase="stopped", reason=message)
    save(directory, job)
    print(f"Issue #{job['number']}: {message}", flush=True)


def process(directory, job, after, cache):
    try:
        if job["phase"] == "building":
            build(directory, job, cache)
        merge(directory, job, after)
    except (Stop, ValueError, OSError, subprocess.SubprocessError) as error:
        if isinstance(error, subprocess.CalledProcessError):
            (directory / "command-error.log").write_text(error.stderr or str(error))
        if job["phase"] == "publish" and isinstance(error, subprocess.SubprocessError):
            print(f"Issue #{job['number']}: GitHub の操作に失敗。次回再試行します。", flush=True)
            return
        stop_job(directory, job, str(error) if isinstance(error, Stop) else type(error).__name__)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--state", type=Path, required=True)
    parser.add_argument("--codex-home", type=Path, required=True)
    parser.add_argument("--after", type=int, required=True)
    parser.add_argument("--machine-cache", type=Path)
    args = parser.parse_args()
    if not args.codex_home.is_absolute() or not args.codex_home.is_dir():
        parser.error("--codex-home に実行専用の絶対パスを指定してください。")
    os.environ["CODEX_HOME"] = str(args.codex_home.resolve())
    args.state.mkdir(mode=0o700, parents=True, exist_ok=True)
    with (args.state / "lock").open("a") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return
        tick(args.state.resolve(), args.after, args.machine_cache)


if __name__ == "__main__":
    main()
