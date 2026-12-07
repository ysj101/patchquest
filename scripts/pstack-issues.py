import argparse
from datetime import datetime, timedelta, timezone
import fcntl
import json
import os
from pathlib import Path
import re
import shutil
import subprocess


REPO = "ysj101/patchquest"
OWNER = "ysj101"
REMOTE = f"https://github.com/{REPO}.git"
READY = "Ready"
DOC_TARGETS = {"README.md", "docs/local-readme.md"}
OTHER_TARGETS = DOC_TARGETS | {
    "runtimes/browser/build.ts", "platform/styles.css", "tests/e2e/stale-build.spec.ts",
    "tests/unit/popover-model.test.ts", "tests/unit/route.test.ts",
    "tests/unit/screen.test.ts", "tests/unit/stages.test.ts",
}
UI_SOURCE = re.compile(r"platform/ui/([a-z0-9]+(?:-[a-z0-9]+)*)\.ts")
MANUAL_UI = {"request-sender", "repair", "repair-record", "verdict", "vulnerability-terms"}
REQUIRED_JOBS = {"品質ゲート・ビルド", "配布物の確認（Chrome）"}
SCRIPT = Path(__file__).resolve().with_name("pstack-codex.sh")
MAX_PATCH_BYTES = 16384
MAX_TARGETS = 5
MISSION_REFERENCE = "確認した課題:"
MISSION_ID = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*")
MANUAL_SCOPE = re.compile(
    r"攻撃|脆弱|侵入|隔離|アクセス制御|ペイロード|exploit|payload|postmessage|xxe|redos|\bcsp\b",
    re.IGNORECASE,
)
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


def request_body(body):
    first, newline, rest = body.partition("\n")
    target_line = ""
    if first.startswith("対象: "):
        target_line = first + newline
        first, _, rest = rest.partition("\n")
    if not first.startswith(MISSION_REFERENCE):
        return body

    identifiers = first.removeprefix(MISSION_REFERENCE).split(",")
    if any(not MISSION_ID.fullmatch(identifier.strip()) for identifier in identifiers):
        raise Stop("「確認した課題」には課題 ID だけを半角コンマで区切って書いてください。")
    return target_line + rest


def allowed_target(path):
    if path in OTHER_TARGETS:
        return True
    match = UI_SOURCE.fullmatch(path)
    if not match:
        return False
    name = match[1]
    return name not in MANUAL_UI and not name.startswith("security-")


def eligibility(issue):
    if (
        issue["state"] != "open" or issue["user"]["login"] != OWNER or held(issue)
    ):
        return None
    body = request_body(issue.get("body") or "")
    if MANUAL_SCOPE.search(issue["title"] + "\n" + body):
        raise Stop("教材や安全性の判断を含むため、通常の不具合修正としては扱えません。")
    if not body.replace("\r\n", "\n").partition("## 完了条件\n")[2].strip():
        raise Stop("「完了条件」を確認できないため着手できません。")
    first = body.partition("\n")[0]
    if not first.startswith("対象: "):
        return []
    paths = [path.strip() for path in first.removeprefix("対象: ").split(",")]
    if len(paths) > MAX_TARGETS or len(paths) != len(set(paths)) or not all(map(allowed_target, paths)):
        raise Stop("指定された対象が自動修正の範囲に収まりません。")
    return paths


def held(issue):
    labels = {label["name"] for label in issue["labels"]}
    return READY not in labels or bool(labels & {"pending", "blocked"})


def read_issue(number):
    return github(f"repos/{REPO}/issues/{number}")


def ready_by_owner(number):
    pages = github(f"repos/{REPO}/issues/{number}/events", "--paginate", "--slurp")
    events = [
        event for page in pages for event in page
        if event["event"] in {"labeled", "unlabeled"} and event["label"]["name"] == READY
    ]
    latest = max(events, key=lambda event: event["id"], default=None)
    return bool(latest and latest["event"] == "labeled" and (latest["actor"] or {}).get("login") == OWNER)


def existing_pulls(number, own_branch=None):
    found = json.loads(run(
        "gh", "pr", "list", "--repo", REPO, "--state", "open",
        "--search", f'"{number}" in:title,body', "--limit", "100",
        "--json", "number,title,body,headRefName,isCrossRepository",
    ))
    local_reference = rf"(?:{re.escape(REPO)}#|https://github\.com/{re.escape(REPO)}/issues/){number}\b"
    reference = re.compile(rf"(?:{local_reference}|(?<![\w/])#{number}\b)", re.IGNORECASE)
    closing = re.compile(
        rf"\b(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?)\s+"
        rf"(?:{local_reference}|#{number}\b)",
        re.IGNORECASE,
    )
    return [
        pr["number"] for pr in found
        if (own_branch is None or pr["headRefName"] != own_branch or pr["isCrossRepository"])
        and (reference.search(pr["title"]) or closing.search(pr["body"]))
    ]


def ensure_no_other_pull(number, own_branch=None):
    existing = existing_pulls(number, own_branch)
    if existing:
        raise Stop(f"対応中の PR があります: {', '.join(map(str, existing))}")


def fingerprint(issue):
    return [issue["title"], issue["body"]]


def unchanged_issue(job):
    issue = read_issue(job["number"])
    if issue["state"] == "open" and fingerprint(issue) == job["input"]:
        if held(issue) or not ready_by_owner(job["number"]):
            return False
    targets = eligibility(issue)
    if fingerprint(issue) != job["input"] or targets is None or (targets and targets != job["targets"]):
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


def validate_change(checkout, base, targets):
    paths = git(checkout, "diff", "--no-renames", "--name-only", "-z", "HEAD").strip("\0").split("\0")
    if (
        git(checkout, "rev-parse", "HEAD") != base
        or (targets and not set(paths) <= set(targets))
        or not all(map(allowed_target, paths))
        or len(paths) > MAX_TARGETS
        or git(checkout, "ls-files", "--others", "--exclude-standard")
        or any((checkout / path).is_symlink() or not (checkout / path).is_file() for path in paths)
        or git(checkout, "diff", "--summary", "HEAD")
    ):
        raise Stop("指定された既存ファイルだけの編集として確認できません。")
    patch = git(checkout, "diff", "HEAD")
    if not patch or len(patch.encode()) > MAX_PATCH_BYTES:
        raise Stop("差分が空か、初期運用の上限を超えています。")
    git(checkout, "diff", "--check", "HEAD")
    return paths


def prepare_checkout(directory, cache):
    checkout = directory / "checkout"
    if cache:
        shutil.copytree(cache, checkout / ".machine" / "cache", dirs_exist_ok=True)
    with (directory / "install.log").open("w") as output:
        run("pnpm", "install", "--offline", "--frozen-lockfile", cwd=checkout, output=output)


def local_check(directory):
    checkout = directory / "checkout"
    with (directory / "check.log").open("w") as output:
        run("pnpm", "run", "check", cwd=checkout, output=output)


def build(directory, job, cache):
    checkout = directory / "checkout"
    branch = job["branch"]
    targets = job["targets"]
    request = directory / "request.md"
    title, body = job["input"]
    scope = ", ".join(targets) if targets else (
        f"platform/ui/ の画面表示・操作の既存ファイル。ほかに変更できるのは {', '.join(sorted(OTHER_TARGETS))}"
    )
    request.write_text(
        f"# {title}\n\n{request_body(body)}\n\n"
        f"変更範囲: {scope}。対象は通常の画面表示、操作、起動と表示の不具合です。"
        "攻撃の開発・再現、通信を送信する処理、対策を適用する処理、安全性の判定、隔離やアクセス制御、"
        "教材の問題や解き方の変更、外部システムを対象とする操作は扱いません。"
        "該当するときや受入条件を特定できないときは変更せず停止理由を返してください。"
        "実装担当は実際の入口と修正の根拠を確認し、画面や共通の入口の確認が必要なら実行結果を報告してください。"
        "計画のコミットと pnpm run check、"
        "依存の準備、最終コミット、PR の操作は呼び出し元が担当します。"
        "この一時クローンで Git のコミットや外部操作、他のエージェントの起動を行わないでください。\n"
    )
    run("git", "clone", "--quiet", "--branch", "main", REMOTE, str(checkout))
    git(checkout, "switch", "-c", branch)
    main = git(checkout, "rev-parse", "HEAD")
    plan = f"plans/fix-auto-ready-{job['number']}.md"
    (checkout / plan).write_text(
        f"# Issue #{job['number']} の修正\n\n完了条件を満たす最小の差分を作る。\n"
        "実際の入口と差分、独立したレビュー、品質検査で確かめる。\n"
    )
    git(checkout, "add", "--", plan)
    git(checkout, "commit", "-m", "docs: 修正の計画を記録する")
    plan_head = git(checkout, "rev-parse", "HEAD")
    prepare_checkout(directory, cache)
    implementation, result = codex_events(directory, "implement", "implement", str(request))
    paths = validate_change(checkout, plan_head, targets)
    git(checkout, "add", "--", *paths)
    kind = "docs" if set(paths) <= DOC_TARGETS else "fix"
    git(checkout, "commit", "-m", f"{kind}: Issue #{job['number']} の不具合を直す")
    head = git(checkout, "rev-parse", "HEAD")
    local_check(directory)
    review_request = directory / "review-request.md"
    review_request.write_text(request.read_text() + "\n## 実装担当が報告した確認結果\n" + result)
    review, message = codex_events(directory, "review", "review-json", str(review_request), main, head)
    verdict = json.loads(message)
    if (
        implementation == review or verdict.get("head") != head
        or verdict.get("approved") is not True or not verdict.get("summary", "").strip()
    ):
        raise Stop("独立レビューの合格を確認できません。")
    job.update(phase="publish", base=main, head=head, implement=implementation, review=review,
               paths=paths, kind=kind)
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
        f"## 変更の内容\n\nCloses #{job['number']}\n\n"
        f"{', '.join(job['paths'])} を修正しました。\n\n"
        "## 確かめてほしいこと\n\n変更が Issue の完了条件に合っているか。\n\n"
        "## 手元で実行した検査\n\n`pnpm run check` と独立した Codex レビューが合格しました。\n\n"
        f"レビュー対象: `{job['head']}`\n\n"
        "## PR の CI で確かめる検査\n\n品質ゲート、ビルド、配布物の確認。\n\n"
        "## マージ後に CI で確かめる検査\n\nE2E と課題パックの出荷前検証。\n\n"
        f"## 依頼の内容\n\n- #{job['number']} {job['input'][0]}\n"
    )
    url = run(
        "gh", "pr", "create", "--repo", REPO, "--head", branch, "--base", "main",
        "--draft", "--title", f"{job['kind']}: {job['input'][0]} (#{job['number']})",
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


def ready_to_merge(pull, draft, job):
    ready = ("gh", "pr", "ready", str(pull), "--repo", REPO)
    if draft:
        ensure_base(job)
        run(*ready)
    try:
        if unchanged_issue(job):
            ensure_base(job)
            return True
    except Stop:
        if draft:
            run(*ready, "--undo")
        raise
    if draft:
        run(*ready, "--undo")
    return False


def merge(directory, job):
    pull = job.get("pull")
    if not pull:
        if not unchanged_issue(job):
            return
        ensure_no_other_pull(job["number"], job["branch"])
        pull = pull_request(job, directory)
        job["pull"] = pull
        save(directory, job)
    pr = github(f"repos/{REPO}/pulls/{pull}")
    if pr["merged"] and pr["head"]["sha"] == job["head"]:
        job.update(phase="merged", merge_sha=pr["merge_commit_sha"])
        save(directory, job)
        return
    if not unchanged_issue(job):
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
    ensure_no_other_pull(job["number"], job["branch"])
    if not ready_to_merge(pull, pr["draft"], job):
        return
    run("gh", "pr", "merge", str(pull), "--repo", REPO, "--squash", "--match-head-commit", job["head"])
    merged = github(f"repos/{REPO}/pulls/{pull}")
    if not merged["merged"]:
        raise Stop("GitHub でマージを確認できませんでした。")
    job.update(phase="merged", merge_sha=merged["merge_commit_sha"])
    save(directory, job)
    print(f"Issue #{job['number']} -> PR #{pull} -> {job['merge_sha']}", flush=True)


def tick(root, cache):
    for file in sorted(root.glob("*/state.json")):
        job = json.loads(file.read_text())
        if job["phase"] == "publish":
            if "targets" not in job:
                if job.get("target") not in DOC_TARGETS:
                    stop_job(file.parent, job, "公開待ちの変更範囲を確認できません。")
                    continue
                job.update(targets=[job["target"]], paths=[job["target"]], kind="docs")
                save(file.parent, job)
            issue = read_issue(job["number"])
            if issue["state"] == "open" and fingerprint(issue) == job["input"]:
                if held(issue) or not ready_by_owner(job["number"]):
                    continue
            process(file.parent, job, cache)
            return
        if job["phase"] == "building":
            stop_job(file.parent, job, "実装中に終了したため、作業コピーを残して停止しました。")
    issues = json.loads(run(
        "gh", "issue", "list", "--repo", REPO, "--state", "open", "--author", OWNER,
        "--label", READY, "--json", "number", "--limit", "100",
    ))
    for found in sorted(issues, key=lambda issue: issue["number"]):
        number = found["number"]
        directory = root / str(number)
        if directory.exists():
            continue
        issue = read_issue(number)
        try:
            if issue["state"] == "open" and issue["user"]["login"] == OWNER and not held(issue):
                if not ready_by_owner(number):
                    raise Stop("所有者による Ready の付与を確認できません。")
                ensure_no_other_pull(number)
            targets = eligibility(issue)
        except Stop as error:
            intake = root / f"intake-{number}.log"
            message = f"Issue #{number}: {error}\n"
            if not intake.exists() or intake.read_text() != message:
                intake.write_text(message)
                print(message.rstrip(), flush=True)
            continue
        if targets is None:
            continue
        directory.mkdir(mode=0o700)
        job = dict(number=number, input=fingerprint(issue), targets=targets,
                   phase="building", branch=f"codex/auto-ready-{number}")
        save(directory, job)
        process(directory, job, cache)
        return


def stop_job(directory, job, message):
    job.update(phase="stopped", reason=message)
    save(directory, job)
    print(f"Issue #{job['number']}: {message}", flush=True)


def process(directory, job, cache):
    try:
        if job["phase"] == "building":
            build(directory, job, cache)
        merge(directory, job)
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
        tick(args.state.resolve(), args.machine_cache)


if __name__ == "__main__":
    main()
