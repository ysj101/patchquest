import argparse
import base64
import binascii
from collections import deque
from datetime import datetime, timedelta, timezone
import fcntl
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile


REPO = "ysj101/patchquest"
OWNER = "ysj101"
REMOTE = f"https://github.com/{REPO}.git"
READY = "Ready"
HOLD_LABELS = {"pending", "blocked"}
LEGACY_DOC_TARGETS = {"README.md", "docs/local-readme.md"}
PROTECTED_DIRECTORIES = {".github", ".githooks", ".machine", "apps", "catalog", "missions"}
PROTECTED_FILES = {"package.json", "pnpm-lock.yaml", "pnpm-workspace.yaml"}
PROTECTED_PREFIXES = {"scripts/pstack-", "platform/ui/security-"}
MISSION_TEST = re.compile(r"missions/[a-z0-9]+(?:-[a-z0-9]+)*/__tests__/[^/]+\.spec\.ts")
BROWSER_TEST_ENV = re.compile(r"""\bprocess(?:\s*\.\s*env\b|\s*\[\s*['"]env['"]\s*\])""")
MANUAL_UI = {"request-sender", "repair", "repair-record", "verdict", "vulnerability-terms"}
REQUIRED_JOBS = {"品質ゲート・ビルド", "配布物の確認（Chrome）"}
SCRIPT = Path(__file__).resolve().with_name("pstack-codex.sh")
MAX_PATCH_BYTES = 256 * 1024
TARGET_HINT = "対象:"
MISSION_REFERENCE = "確認した課題:"
MISSION_ID = re.compile(r"[a-z0-9]+(?:-[a-z0-9]+)*")
MANUAL_SCOPE = re.compile(
    r"攻撃|脆弱|侵入|隔離|アクセス制御|ペイロード|exploit|payload|postmessage|xxe|redos|\bcsp\b",
    re.IGNORECASE,
)
COMMAND_TIMEOUT_SECONDS = 600
E2E_TIMEOUT_SECONDS = 1800
MAX_E2E_REPORT_BYTES = 16 * 1024 * 1024
MAX_REVIEW_BROWSER_CASES = 80
MAX_BROWSER_COMPARISON_LENGTH = 1024
E2E_LOG_TAIL_LINES = 20
FAILURE_EXCERPT_LINES = 200
MAX_FIX_ROUNDS = 1
MAX_REVIEW_ROUNDS = 1
MAX_PULL_PUBLISH_ATTEMPTS = 3
MAX_BROWSER_REPORT_BYTES = 16 * 1024
PULL_MERGE_PHASES = {"review-resolution", "merge-resolution"}
PULL_REVIEW_REJECTED = "競合解消後の独立レビューの合格を確認できません。"
CI_TIMEOUT_MINUTES = 20
BASE_MOVED = "マージ先が進んだため、新しい基準でのレビューが必要です。"
LEGACY_RECOVERY_STOPS = {
    BASE_MOVED,
    "競合解消を停止しました。E2E のビルドまたは画面検査が失敗しました。e2e.log を確認してください。",
    "競合解消を停止しました。E2E が制限時間を超えました。e2e.log を確認してください。",
}
RECOVERY_BROWSER_SPEC = "tests/e2e-dist/exercise-navigation.spec.ts"
RECOVERY_CI_PATHS = {
    RECOVERY_BROWSER_SPEC, "playwright.dist.config.ts", "scripts/test-dist.mjs", "tests/e2e/fixtures.ts",
}


class Stop(Exception):
    pass


class BaseMoved(Stop):
    pass


def run(*args, cwd=None, output=None, env=None, timeout=COMMAND_TIMEOUT_SECONDS, raw=False, combine=False):
    result = subprocess.run(
        args, cwd=cwd, stdout=output if output is not None else subprocess.PIPE,
        stderr=subprocess.STDOUT if combine else subprocess.PIPE,
        text=not raw, timeout=timeout, env=env, check=True,
    )
    if raw:
        return result.stdout
    return result.stdout.strip() if output is None else None


def github(*args):
    return json.loads(run("gh", "api", *args))


def request_body(body):
    first, newline, rest = body.partition("\n")
    target_line = ""
    if first.startswith(TARGET_HINT):
        target_line = first + newline
        first, _, rest = rest.partition("\n")
    if not first.startswith(MISSION_REFERENCE):
        return body

    identifiers = first.removeprefix(MISSION_REFERENCE).split(",")
    if any(not MISSION_ID.fullmatch(identifier.strip()) for identifier in identifiers):
        raise Stop("「確認した課題」には課題 ID だけを半角コンマで区切って書いてください。")
    return target_line + rest


def eligibility(issue):
    if (
        issue["state"] != "open" or issue["user"]["login"] != OWNER or held(issue)
    ):
        return None
    body = request_body(issue.get("body") or "")
    first, _, rest = body.partition("\n")
    has_hint = first.startswith(TARGET_HINT)
    issue_content = rest if has_hint else body
    if MANUAL_SCOPE.search(issue["title"] + "\n" + issue_content):
        raise Stop("教材や安全性の判断を含むため、通常の不具合修正としては扱えません。")
    if not issue_content.replace("\r\n", "\n").partition("## 完了条件\n")[2].strip():
        raise Stop("「完了条件」を確認できないため着手できません。")
    if not has_hint:
        return []
    paths = [path.strip() for path in first.removeprefix(TARGET_HINT).split(",")]
    if not all(paths) or len(paths) != len(set(paths)):
        raise Stop("「対象」には空欄や重複のないパスを半角コンマで区切って書いてください。")
    return paths


def held(issue):
    labels = {label["name"] for label in issue["labels"]}
    return READY not in labels or bool(labels & HOLD_LABELS)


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
    if fingerprint(issue) != job["input"] or eligibility(issue) is None:
        raise Stop("Issue が編集されたか、起票時の着手条件を満たさなくなりました。")
    return True


def save(directory, job):
    temporary = directory / "state.next"
    temporary.write_text(json.dumps(job, ensure_ascii=False))
    temporary.replace(directory / "state.json")


def git(checkout, *args, raw=False):
    return run("git", *args, cwd=checkout, raw=raw)


def codex_events(directory, phase, *args):
    checkout = directory / "checkout"
    log = directory / f"{phase}.jsonl"
    env = os.environ.copy()
    for name in ("GH_TOKEN", "GITHUB_TOKEN", "GH_ENTERPRISE_TOKEN", "GITHUB_ENTERPRISE_TOKEN"):
        env.pop(name, None)
    with log.open("w") as output:
        run("bash", str(SCRIPT), *args, cwd=checkout, output=output, env=env)
    return codex_result(log)


def codex_result(log):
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
        raise Stop(f"Codex の {log.stem} セッションが完了しませんでした。")
    return thread, message


def protected_paths():
    return PROTECTED_DIRECTORIES | PROTECTED_FILES | {f"platform/ui/{name}.ts" for name in MANUAL_UI}


def validate_path(root, name):
    path = Path(name)
    if not path.parts or path.is_absolute() or ".." in path.parts:
        raise Stop(f"リポジトリ内のパスを確認できません: {name!r}")
    normalized = path.as_posix().casefold()
    if MISSION_TEST.fullmatch(path.as_posix()):
        pass
    elif any(normalized.startswith(prefix) for prefix in PROTECTED_PREFIXES) or any(
        normalized == protected or normalized.startswith(protected + "/")
        for protected in protected_paths()
    ):
        raise Stop(f"保護対象のパスが変更されています: {name!r}")
    candidate = root / path
    for parent in (candidate, *candidate.parents):
        if parent == root:
            break
        if parent.is_symlink():
            raise Stop(f"シンボリックリンクを含む変更です: {name!r}")
    if candidate.exists() and not (candidate.is_file() or candidate.is_dir()):
        raise Stop(f"通常のファイルの変更として確認できません: {name!r}")


def staged_paths(checkout):
    raw = git(checkout, "diff", "--cached", "--raw", "--no-renames", "-z", "HEAD", raw=True)
    fields = raw.split(b"\0")[:-1]
    paths = []
    for metadata, filename in zip(fields[::2], fields[1::2]):
        old_mode, new_mode, *_ = metadata[1:].split()
        path = os.fsdecode(filename)
        if (old_mode, new_mode) not in {
            (b"100644", b"100644"), (b"100755", b"100755"),
            (b"000000", b"100644"), (b"100644", b"000000"), (b"100755", b"000000"),
        }:
            raise Stop(f"ファイルの種類またはモードが変わっています: {path!r}")
        paths.append(path)
    return paths


def committed_paths(checkout, base):
    raw = git(checkout, "diff", "--raw", "--no-renames", "-z", base, raw=True)
    fields = raw.split(b"\0")[:-1]
    paths = []
    for metadata, filename in zip(fields[::2], fields[1::2]):
        old_mode, new_mode, *_ = metadata[1:].split()
        path = os.fsdecode(filename)
        if (old_mode, new_mode) not in {
            (b"100644", b"100644"), (b"100755", b"100755"),
            (b"000000", b"100644"), (b"100644", b"000000"), (b"100755", b"000000"),
        }:
            raise Stop(f"ファイルの種類またはモードが変わっています: {path!r}")
        validate_path(checkout.resolve(), path)
        paths.append(path)
    return paths


def validate_change(checkout, base):
    head = git(checkout, "rev-parse", "HEAD")
    parent = git(checkout, "rev-list", "--parents", "-n", "1", "HEAD").split()[1:]
    if head != base and parent != [base]:
        raise Stop("実装前のコミットから HEAD が変わっています。")
    status = git(
        checkout, "-c", "core.fileMode=true", "status", "--porcelain", "-z",
        "--untracked-files=all", "--no-renames", raw=True,
    )
    root = checkout.resolve()
    unstaged = []
    for entry in filter(None, status.split(b"\0")):
        path = os.fsdecode(entry[3:])
        validate_path(root, path)
        if entry[1:2] != b" ":
            unstaged.append(path)
    if unstaged:
        git(checkout, "-c", "core.fileMode=true", "--literal-pathspecs", "add", "-A", "--", *unstaged)
    staged_paths(checkout)
    paths = committed_paths(checkout, base)
    patch = git(checkout, "diff", "--binary", base, raw=True)
    if not paths or not patch or len(patch) > MAX_PATCH_BYTES:
        raise Stop("差分が空か、差分の上限を超えています。")
    git(checkout, "diff", "--cached", "--check", "HEAD")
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


def prune_suppressions(directory):
    with (directory / "lint-prune.log").open("w") as output:
        run("pnpm", "run", "lint:prune", cwd=directory / "checkout", output=output, combine=True)


def browser_specs(paths):
    return {
        path for path in paths
        if (path.startswith("tests/e2e/") and path.endswith(".spec.ts")) or MISSION_TEST.fullmatch(path)
    }


def require_default_browser_cases(checkout, base, specs):
    for spec in sorted(specs):
        diff = git(checkout, "--literal-pathspecs", "diff", "--no-ext-diff", "--no-textconv", "--unified=0", base, "--", spec)
        if any(BROWSER_TEST_ENV.search(line[1:]) for line in diff.splitlines() if line.startswith("+") and not line.startswith("+++")):
            raise Stop(f"{spec} に環境変数で検査を切り替える変更があります。比較条件を通常実行される別々の Playwright ケースに分けてください。")


def comparison_measurement(result):
    for attachment in result.get("attachments", []):
        if attachment.get("name") != "browser-comparison" or attachment.get("contentType") != "application/json":
            continue
        body = attachment.get("body", "")
        if not isinstance(body, str) or not 0 < len(body) <= MAX_BROWSER_COMPARISON_LENGTH:
            continue
        try:
            data = json.loads(base64.b64decode(body, validate=True))
        except (binascii.Error, ValueError, RecursionError):
            continue
        if isinstance(data, dict):
            return json.dumps(data, ensure_ascii=False)
    return ""


def browser_cases(suites, group=()):
    for suite in suites:
        title = suite.get("title")
        names = (*group, title) if title and title != suite.get("file") else group
        for spec in suite["specs"]:
            for test in spec["tests"]:
                ran = [result for result in test["results"] if result["status"] != "skipped"]
                result = ran[-1] if ran else {"status": "skipped"}
                yield (test["projectName"], spec["file"], " › ".join((*names, spec.get("title", ""))),
                       result["status"], comparison_measurement(result))
        yield from browser_cases(suite.get("suites", []), names)


def changed_browser_summary(cases, changed_specs):
    relevant = [case for case in cases if case[1] in changed_specs]
    if not changed_specs:
        return ""
    lines = ["\n変更した画面検査のケースと結果（JSON レポート）\n\n"]
    for project, path, title, outcome, measurement in sorted(relevant)[:MAX_REVIEW_BROWSER_CASES]:
        evidence = f"、測定値 {measurement}" if measurement else ""
        lines.append(f"- [{project}] {path} {json.dumps(title, ensure_ascii=False)}: {outcome}{evidence}\n")
    missing = changed_specs - {path for _, path, _, outcome, _ in relevant if outcome != "skipped"}
    for path in sorted(missing):
        lines.append(f"- {path}: 実行されたケースはありません。\n")
    if len(relevant) > MAX_REVIEW_BROWSER_CASES:
        lines.append(f"- 残り {len(relevant) - MAX_REVIEW_BROWSER_CASES} 件は {MAX_REVIEW_BROWSER_CASES} 件の上限により省略。\n")
    return "".join(lines)


def e2e_summary(report_path, log_path, changed_specs):
    with report_path.open("rb") as output:
        data = output.read(MAX_E2E_REPORT_BYTES + 1)
    if len(data) > MAX_E2E_REPORT_BYTES:
        raise Stop("E2E の結果が大きすぎます。e2e.log と e2e-results.json を確認してください。")
    report = json.loads(data)
    stats = report["stats"]
    cases = list(browser_cases(report["suites"]))
    specs = sorted({f"[{project}] {path}" for project, path, _, outcome, _ in cases if outcome != "skipped"})
    if not specs or stats["unexpected"] or not (stats["expected"] or stats["flaky"]):
        raise Stop("実行済みの E2E の合格を確認できません。e2e.log を確認してください。")
    with log_path.open(errors="replace") as output:
        tail = "".join(deque(output, maxlen=E2E_LOG_TAIL_LINES))
    return (
        "\n\n## 呼び出し元が実行した E2E の結果\n\n"
        "`node scripts/build.mjs --test` と `pnpm exec playwright test --project chrome --project chrome-quiet --retries=2` が成功。\n\n"
        "Playwright の集計（件数）\n\n"
        f"- 期待どおり {stats['expected']}、失敗 {stats['unexpected']}、"
        f"再試行で成功 {stats['flaky']}、未実行 {stats['skipped']}\n\n"
        "実行した検査ファイル\n\n" + "\n".join(f"- {spec}" for spec in specs)
        + "\n" + changed_browser_summary(cases, changed_specs)
        + "\n\ne2e.log の末尾\n\n" + "".join(f"    {line}\n" for line in tail.splitlines())
    )


ANSI = re.compile(r"\x1b\[[0-9;]*m")


def check_summary(directory):
    try:
        text = ANSI.sub("", (directory / "check.log").read_text(errors="replace"))
    except OSError:
        return ""
    picked = [line.strip() for line in text.splitlines()
              if line.strip().startswith(("Test Files", "Tests "))]
    return (
        "\n\n## 呼び出し元が実行した品質検査の結果\n\n"
        "`pnpm run check`（型、lint、依存の境界、重複、未使用コード、ユニットテスト）が成功。\n\n"
        + "".join(f"    {line}\n" for line in picked[-40:])
    )


def failure_excerpt(directory, error):
    log = directory / ("check.log" if isinstance(error, subprocess.CalledProcessError) else "e2e.log")
    try:
        lines = [line for line in log.read_text(errors="replace").splitlines() if "[WebServer]" not in line]
    except OSError:
        return ""
    start = next((index for index, line in enumerate(lines) if line.strip().startswith("1) ")), None)
    picked = lines[start:start + FAILURE_EXCERPT_LINES] if start is not None else lines[-FAILURE_EXCERPT_LINES:]
    return f"{log.name} の抜粋\n\n" + "".join(f"    {line}\n" for line in picked)


def local_e2e(directory, base, paths):
    checkout = directory / "checkout"
    specs = {path for path in browser_specs(paths) if (checkout / path).is_file()}
    log = directory / "e2e.log"
    report = directory / "e2e-results.json"
    env = dict(os.environ, CI="true", PLAYWRIGHT_JSON_OUTPUT_FILE=str(report))
    try:
        with log.open("w") as output:
            try:
                require_default_browser_cases(checkout, base, specs)
            except Stop as error:
                output.write(f"{error}\n")
                raise
            options = dict(cwd=checkout, output=output, timeout=E2E_TIMEOUT_SECONDS, combine=True)
            run("node", "scripts/build.mjs", "--test", **options)
            run("pnpm", "exec", "playwright", "test", "--project", "chrome", "--project", "chrome-quiet",
                "--retries=2", "--reporter=list,json", env=env, **options)
    except subprocess.TimeoutExpired as error:
        raise Stop("E2E が制限時間を超えました。e2e.log を確認してください。") from error
    except subprocess.CalledProcessError as error:
        raise Stop("E2E のビルドまたは画面検査が失敗しました。e2e.log を確認してください。") from error
    try:
        return e2e_summary(report, log, specs)
    except (OSError, ValueError, TypeError, KeyError) as error:
        raise Stop("E2E の結果を読み取れません。e2e.log を確認してください。") from error


def build(directory, job, cache):
    checkout = directory / "checkout"
    branch = job["branch"]
    request = directory / "request.md"
    title, body = job["input"]
    request.write_text(
        f"# {title}\n\n{request_body(body)}\n\n"
        "変更範囲の「対象」は参考情報です。示されたファイルを中心に、完了条件に必要な"
        "関連テスト（tests/e2e を含む）、文書、新規ファイルも変更できます。"
        f"次のパスや配下は変更しないでください: {', '.join(sorted(protected_paths()))}。"
        f"次で始まるパスも変更しないでください: {', '.join(sorted(PROTECTED_PREFIXES))}。"
        "ただし画面の変更で壊れる課題の Playwright 検査（missions/<課題>/__tests__/*.spec.ts）は、確認内容を保ったまま更新できます。"
        "シンボリックリンク、ファイルモード、リポジトリ外のパスも変更しないでください。\n"
        "対象は利用案内と通常の画面表示、操作、起動と表示の不具合です。"
        "攻撃の開発・再現、通信を送信する処理、対策を適用する処理、安全性の判定、隔離やアクセス制御、"
        "教材の問題や解き方の変更、外部システムを対象とする操作は扱いません。"
        "該当するときや受入条件を特定できないときは変更せず停止理由を返してください。"
        "実装担当は実際の入口と修正の根拠を確認し、実行できた検査の結果を報告してください。"
        "画面の受入条件に対応する Playwright 検査を tests/e2e に追加または更新してください。"
        "複数案を比較するときは、案ごとの名前を付けたケースを登録し、通常の Chrome 検査で全案が実行されるようにしてください。"
        "環境変数によってテスト内の検査内容を変えず、比較用のケースの中で条件を設定してください。"
        "比較して得た数値や可否は testInfo.attach で browser-comparison という名前の短い application/json として記録してください。"
        "サンドボックス内でブラウザを起動できなくても構いません。呼び出し元がサンドボックス外で実行し、結果をレビューに渡します。"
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
    for attempt in range(MAX_FIX_ROUNDS + 1):
        validate_change(checkout, plan_head)
        prune_suppressions(directory)
        paths = validate_change(checkout, plan_head)
        try:
            local_check(directory)
            e2e = local_e2e(directory, plan_head, paths)
            break
        except (Stop, subprocess.CalledProcessError) as error:
            if attempt == MAX_FIX_ROUNDS:
                raise
            fix_request = directory / f"fix-request-{attempt + 1}.md"
            fix_request.write_text(
                request.read_text() + "\n## 前回の実装で失敗した検査\n\n"
                "前回の実装は作業ツリーに残っています。下の失敗を読み、完了条件を保ったまま実装か検査を直してください。"
                "既存の検査が意図した仕様変更と食い違うなら、その検査を新しい仕様に合わせて更新してください。"
                "負荷で揺れるだけの検査なら、その根拠を報告してください。\n\n"
                f"停止理由: {error if isinstance(error, Stop) else 'pnpm run check が失敗しました。'}\n\n"
                + failure_excerpt(directory, error)
            )
            implementation, result = codex_events(directory, f"fix-{attempt + 1}", "implement", str(fix_request))
    kind = "docs" if all(path.endswith(".md") for path in paths) else "fix"
    amend = False
    for review_round in range(MAX_REVIEW_ROUNDS + 1):
        git(checkout, "commit", *(["--amend"] if amend else []), "-m", f"{kind}: Issue #{job['number']} の不具合を直す")
        head = git(checkout, "rev-parse", "HEAD")
        review_request = directory / ("review-request.md" if review_round == 0 else f"review-request-{review_round + 1}.md")
        review_request.write_text(
            request.read_text() + "\n## 実装担当が報告した確認結果\n" + result + check_summary(directory) + e2e
        )
        review, message = codex_events(directory, "review" if review_round == 0 else f"review-{review_round + 1}",
                                       "review-json", str(review_request), main, head)
        verdict = json.loads(message)
        approved = (
            implementation != review and verdict.get("head") == head
            and verdict.get("approved") is True and bool(verdict.get("summary", "").strip())
        )
        if approved or review_round == MAX_REVIEW_ROUNDS:
            break
        fix_request = directory / f"review-fix-{review_round + 1}.md"
        fix_request.write_text(
            request.read_text() + "\n## 独立レビューの差し戻し\n\n"
            "前回の実装は作業ツリーに残っています。独立レビューが次の理由で合格にしませんでした。"
            "指摘が受入条件の検証不足なら、その受入条件を確かめる Playwright 検査を tests/e2e に追加または更新してください。"
            "特定の案や条件の実行記録がなければ、その案や条件を通常の Chrome 検査で実行する名前付きのケースにしてください。"
            "実装の不具合なら直してください。保護対象のパスは変更しないでください。\n\n"
            + str(verdict.get("summary", "")) + "\n"
        )
        implementation, result = codex_events(directory, f"review-fix-{review_round + 1}", "implement", str(fix_request))
        amend = True
        for attempt in range(MAX_FIX_ROUNDS + 1):
            validate_change(checkout, plan_head)
            prune_suppressions(directory)
            paths = validate_change(checkout, plan_head)
            try:
                local_check(directory)
                e2e = local_e2e(directory, plan_head, paths)
                break
            except (Stop, subprocess.CalledProcessError) as error:
                if attempt == MAX_FIX_ROUNDS:
                    raise
                again = directory / f"review-fix-{review_round + 1}-retry.md"
                again.write_text(fix_request.read_text() + "\n## 直したあとに失敗した検査\n\n"
                                 + failure_excerpt(directory, error))
                implementation, result = codex_events(directory, f"review-fix-{review_round + 1}-retry", "implement", str(again))
    if not approved:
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


def main_head():
    return github(f"repos/{REPO}/branches/main")["commit"]["sha"]


def ensure_base(job):
    if main_head() != job["base"]:
        raise BaseMoved(BASE_MOVED)


def diff_names(checkout, *revisions):
    raw = git(checkout, "-c", "core.fileMode=true", "diff", "--name-only", "--no-renames", "-z", *revisions, raw=True)
    return {os.fsdecode(path) for path in raw.split(b"\0") if path}


def resolve_conflicts(directory, base, head, scope, request, implementation):
    checkout = directory / "checkout"
    try:
        git(checkout, "-c", "rerere.enabled=false", "merge", "--no-ff", "--no-commit", head)
    except subprocess.CalledProcessError:
        if not diff_names(checkout, "--diff-filter=U"):
            raise
    if git(checkout, "rev-parse", "MERGE_HEAD") != head:
        raise Stop("取り込むコミットを確認できません。")
    conflicts = diff_names(checkout, "--diff-filter=U")
    if not conflicts:
        return implementation, "Git が変更を取り込みました。"
    if not conflicts <= scope:
        raise Stop("元の PR の範囲外で競合しています。")
    for path in conflicts:
        validate_path(checkout, path)
        file = checkout / path
        if MISSION_TEST.fullmatch(path) or not file.is_file():
            raise Stop(f"自動で解消できる通常ファイルの競合ではありません: {path!r}")
        with file.open("rb") as content:
            if b"<<<<<<< " not in content.read(MAX_PATCH_BYTES):
                raise Stop(f"テキストの競合箇所を確認できません: {path!r}")
    entries = git(checkout, "ls-files", "--unmerged", "-z", raw=True)
    if len(entries.split(b"\0")[:-1]) != len(conflicts) * 3 or any(
        not entry.startswith((b"100644 ", b"100755 "))
        for entry in entries.split(b"\0") if entry
    ):
        raise Stop("ファイルの追加・削除や種類の変更を含む競合は個別対応が必要です。")
    index = git(checkout, "ls-files", "--stage", "-z", raw=True)
    conflict_request = directory / "resolve-request.md"
    conflict_request.write_text(
        request + "\n## 競合の解消\n\n"
        "作業コピーには最新の main と元の PR の競合箇所が残っています。両方の意図を保って、"
        "次のファイルの競合箇所だけを編集してください。Git の追加、コミット、外部操作は行わないでください。"
        "安全性に関わる処理や教材の内容は変更しないでください。判断できない場合は理由を報告してください。\n\n"
        + "\n".join(f"- {path!r}" for path in sorted(conflicts)) + "\n"
    )
    implementation, result = codex_events(directory, "resolve", "implement", str(conflict_request))
    if (
        git(checkout, "rev-parse", "HEAD") != base
        or git(checkout, "rev-parse", "MERGE_HEAD") != head
        or git(checkout, "ls-files", "--stage", "-z", raw=True) != index
        or not diff_names(checkout) <= conflicts
        or git(checkout, "ls-files", "--others", "--exclude-standard")
    ):
        raise Stop("競合箇所以外の変更か、作業コピーの想定外の操作を検出しました。")
    for path in conflicts:
        validate_path(checkout, path)
        if not (checkout / path).is_file():
            raise Stop(f"競合の解消後にファイルを確認できません: {path!r}")
    git(checkout, "--literal-pathspecs", "add", "--", *sorted(conflicts))
    return implementation, result


def recovery_checkout(recovery, base):
    recovery.mkdir(mode=0o700)
    checkout = recovery / "checkout"
    run("git", "clone", "--quiet", "--no-checkout", REMOTE, str(checkout))
    if git(checkout, "rev-parse", "origin/main") != base:
        raise Stop("競合解消の準備中にマージ先が進みました。")
    git(checkout, "switch", "--detach", base)
    return checkout


def commit_recovery(recovery, base, original_base, previous, request, implementation, subject):
    checkout = recovery / "checkout"
    git(checkout, "merge-base", "--is-ancestor", original_base, previous)
    scope = diff_names(checkout, original_base, previous)
    for path in scope:
        validate_path(checkout, path)
    implementation, result = resolve_conflicts(recovery, base, previous, scope, request, implementation)
    paths = validate_change(checkout, base)
    if not set(paths) <= scope:
        raise Stop("解消後の差分が元の PR の範囲を超えています。")
    git(checkout, "commit", "-m", subject)
    head, *parents = git(checkout, "rev-list", "--parents", "-n", "1", "HEAD").split()
    if parents != [base, previous]:
        raise Stop("競合解消後のコミットを確認できません。")
    (recovery / "resolution-summary.md").write_text(result)
    return head, paths, implementation


def repair(directory, job, base):
    if job.get("previous_head") or job.get("recovered_at"):
        raise Stop("競合解消を試みたあとにマージ先が進みました。再レビューが必要です。")
    job.update(phase="repairing")
    save(directory, job)
    recovery = directory / "recovery-ci"
    checkout = recovery_checkout(recovery, base)
    previous = job["head"]
    request = (directory / "request.md").read_text()
    head, paths, implementation = commit_recovery(
        recovery, base, job["base"], previous, request, job["implement"],
        f"fix: Issue #{job['number']} の競合を解消する",
    )
    if not (checkout / RECOVERY_BROWSER_SPEC).is_file() or RECOVERY_CI_PATHS.intersection(paths):
        raise Stop("配布物の画面検査を最新の main から利用できません。")
    job.pop("reason", None)
    job.update(phase="publish", base=base, head=head, previous_head=previous,
               implement=implementation, paths=paths, recovery_review_pending=True)
    save(directory, job)


def recovery_pull(number):
    pull = github(f"repos/{REPO}/pulls/{number}")
    if pull_on_hold(pull):
        raise Stop("対象の PR が保留中です。")
    return validate_recovery_pull(pull)


def pull_on_hold(pull):
    return bool({label["name"] for label in pull["labels"]} & HOLD_LABELS)


def validate_recovery_pull(pull):
    head = pull["head"]
    if (
        pull["state"] != "open" or pull["user"]["login"] != OWNER
        or (head["repo"] or {}).get("full_name") != REPO
        or head["ref"] == "main" or head["ref"].startswith("codex/auto-")
        or pull["base"]["repo"]["full_name"] != REPO or pull["base"]["ref"] != "main"
    ):
        raise Stop("所有者が作成した、このリポジトリの main 向けの既存 PR を指定してください。")
    return head["ref"], head["sha"]


def queue_pull(root, number, issue_number):
    directory = root / "pull-recovery" / str(number)
    if directory.exists():
        raise Stop(f"PR #{number} の競合解消は登録済みです。")
    branch, head = recovery_pull(number)
    issue = read_issue(issue_number)
    if "pull_request" in issue or eligibility(issue) is None or not ready_by_owner(issue_number):
        raise Stop("所有者が Ready を付けた、対象 PR の Issue を指定してください。")
    if number not in existing_pulls(issue_number):
        raise Stop(f"PR #{number} と Issue #{issue_number} の関連を確認できません。")
    directory.parent.mkdir(mode=0o700, exist_ok=True)
    directory.mkdir(mode=0o700)
    save(directory, dict(number=issue_number, pull=number, input=fingerprint(issue),
                         branch=branch, head=head, phase="queued", publish_resolution=True, auto_merge=True))
    print(f"PR #{number} の競合解消を登録しました。", flush=True)


def queue_prepared_publication(root, number):
    directory = root / "pull-recovery" / str(number)
    file = directory / "state.json"
    if not file.is_file():
        raise Stop(f"PR #{number} は登録されていません。")
    job = json.loads(file.read_text())
    if job["phase"] != "prepared":
        raise Stop(f"PR #{number} の手元に保存した解消コミットを確認できません。")
    job["phase"] = "publish-resolution"
    save(directory, job)
    print(f"PR #{number} への反映を登録しました。", flush=True)


def request_pull_review(directory, job):
    job.update(phase="review-resolution", merge_requested_at=datetime.now(timezone.utc).isoformat())
    save(directory, job)


def read_browser_report(path):
    with path.open("rb") as report:
        data = report.read(MAX_BROWSER_REPORT_BYTES + 1)
    if len(data) > MAX_BROWSER_REPORT_BYTES:
        raise Stop("追加の画面検査の報告が上限を超えています。")
    report = json.loads(data)
    result = report.get("result") if isinstance(report, dict) else None
    if not isinstance(result, str) or not result.strip():
        raise Stop("追加の画面検査の報告に実行結果がありません。")
    return report


def write_pull_request(path, data):
    with tempfile.NamedTemporaryFile(mode="w", dir=path.parent, delete=False) as request:
        json.dump(data, request, ensure_ascii=False)
    Path(request.name).replace(path)


def queue_published_merge(root, number, browser_report=None):
    directory = root / "pull-recovery" / str(number)
    file = directory / "state.json"
    if not file.is_file():
        raise Stop(f"PR #{number} は登録されていません。")
    job = json.loads(file.read_text())
    rejected = job["phase"] == "stopped" and job.get("reason") == PULL_REVIEW_REJECTED
    if job["phase"] != "published" and not (rejected and browser_report):
        raise Stop(f"PR #{number} の反映済みの解消コミットを確認できません。")
    head = job["prepared_head"]
    report = read_browser_report(browser_report) if browser_report else None
    if report and report.get("head") != head:
        raise Stop("追加の画面検査の報告が対象コミットと一致しません。")
    write_pull_request(directory / "merge-request", dict(head=head, browser_report=report and report["result"]))
    print(f"PR #{number} の自動マージを登録しました。", flush=True)


def begin_published_merge(directory, job):
    request = directory / "merge-request"
    data = json.loads(request.read_text() or "{}")
    if data.get("head", job["prepared_head"]) != job["prepared_head"]:
        raise Stop("自動マージの登録後に対象コミットが変わりました。")
    job.pop("reason", None)
    job["browser_report"] = data.get("browser_report")
    log = pull_recovery(directory, job) / "resolve.jsonl"
    if "implement" not in job and log.is_file():
        job["implement"], _ = codex_result(log)
    request_pull_review(directory, job)
    request.unlink(missing_ok=True)


def pull_recovery(directory, job):
    return directory / (f"recovery-{job['round']}" if job.get("round") else "recovery")


def queue_pull_refresh(root, number, browser_report=None):
    directory = root / "pull-recovery" / str(number)
    file = directory / "state.json"
    if not file.is_file():
        raise Stop(f"PR #{number} は登録されていません。")
    job = json.loads(file.read_text())
    if job["phase"] != "stopped" or not job.get("prepared_head") or not job.get("base"):
        raise Stop("競合解消をやり直せる状態を確認できません。")
    report = read_browser_report(browser_report) if browser_report else None
    if report and not re.fullmatch(r"[0-9a-f]{40}", str(report.get("tree"))):
        raise Stop("追加の画面検査の報告に検査対象の Git のツリーがありません。")
    write_pull_request(directory / "refresh-request", dict(head=job["prepared_head"], browser_report=report))
    print(f"PR #{number} の最新の main での競合解消を登録しました。", flush=True)


def refresh_queued_pull(directory, job):
    request = directory / "refresh-request"
    data = json.loads(request.read_text() or "{}")
    request.unlink()
    if data.get("head", job["prepared_head"]) != job["prepared_head"]:
        raise Stop("再解消の登録後に対象コミットが変わりました。")
    check_pull_head(github(f"repos/{REPO}/pulls/{job['pull']}"), job)
    if main_head() == job["base"] or not unchanged_issue(job):
        raise Stop("前回から main が進み、Issue が着手可能であることを確認してください。")
    (directory / "merge-request").unlink(missing_ok=True)
    job["head"] = job.pop("prepared_head")
    for key in ("base", "paths", "review", "browser_report", "reason", "attempts", "merge_requested_at"):
        job.pop(key, None)
    job.update(phase="queued", round=job.get("round", 1) + 1, publish_resolution=True, auto_merge=False,
               pending_browser_report=data.get("browser_report"))
    save(directory, job)
    return True


def check_queued_pull(job):
    if recovery_pull(job["pull"]) != (job["branch"], job["head"]):
        raise Stop("登録した PR のブランチまたはコミットが変わりました。")


def prepare_queued_pull(directory, job):
    if not unchanged_issue(job):
        return False
    check_queued_pull(job)
    job["phase"] = "preparing"
    save(directory, job)
    base = main_head()
    recovery = pull_recovery(directory, job)
    checkout = recovery_checkout(recovery, base)
    if git(checkout, "rev-parse", f"refs/remotes/origin/{job['branch']}") != job["head"]:
        raise Stop("作業コピーに登録時の PR のコミットを確認できません。")
    original_base = git(checkout, "merge-base", "--all", base, job["head"]).splitlines()
    if len(original_base) != 1 or original_base[0] == base:
        raise Stop("最新の main と PR の差分の基準を確認できません。")
    title, body = job["input"]
    head, paths, implementation = commit_recovery(
        recovery, base, original_base[0], job["head"], f"# {title}\n\n{request_body(body)}\n", job.get("implement"),
        f"fix: PR #{job['pull']} の競合を解消する",
    )
    check_queued_pull(job)
    if main_head() != base or not unchanged_issue(job):
        raise Stop("解消中に main または Issue の状態が変わりました。")
    report = job.pop("pending_browser_report", None)
    if report:
        tree = git(checkout, "rev-parse", f"{head}^{{tree}}")
        if tree == report["tree"]:
            job.update(auto_merge=True, browser_report=f"検査した Git ツリー `{tree}` は対象コミットと一致します。\n\n"
                            + report["result"])
        else:
            print(f"PR #{job['pull']}: 解消後のファイル一式が画面検査時と異なるため、反映後に再検査を待ちます。", flush=True)
    phase = "publish-resolution" if job.get("publish_resolution") else "prepared"
    job.update(phase=phase, base=base, prepared_head=head, paths=paths, implement=implementation)
    save(directory, job)
    print(f"PR #{job['pull']} の競合解消コミットを手元に保存しました。", flush=True)
    return True


def publish_queued_pull(directory, job):
    pull = job["pull"]
    branch, remote_head = recovery_pull(pull)
    prepared = job["prepared_head"]
    if branch != job["branch"] or remote_head not in {job["head"], prepared}:
        raise Stop("登録した PR のブランチまたはコミットが変わりました。")
    if remote_head == prepared:
        if job.get("auto_merge"):
            request_pull_review(directory, job)
        else:
            job["phase"] = "published"
            save(directory, job)
        print(f"PR #{pull} に競合解消コミットが反映されました。", flush=True)
        return True
    if not unchanged_issue(job):
        return False
    checkout = pull_recovery(directory, job) / "checkout"
    if git(checkout, "rev-list", "--parents", "-n", "1", prepared).split() != [prepared, job["base"], job["head"]]:
        raise Stop("作業コピーの競合解消コミットを確認できません。")
    git(checkout, "diff", "--check", job["base"], prepared)
    if main_head() != job["base"]:
        raise Stop("競合解消後に main が進みました。")
    ref = f"refs/heads/{branch}"
    advertised = git(checkout, "ls-remote", "--refs", REMOTE, ref)
    if advertised == f"{prepared}\t{ref}":
        return True  # GitHub の PR 情報が追いつくまで再送しない。
    if advertised != f"{job['head']}\t{ref}":
        raise Stop("送信前に PR のブランチが更新または削除されました。")
    git(checkout, "push", REMOTE, f"{prepared}:{ref}")
    return True


def tick_queued_pulls(root, cache):
    for file in sorted((root / "pull-recovery").glob("*/state.json")):
        job = json.loads(file.read_text())
        if job["phase"] == "preparing":
            stop_job(file.parent, job, "競合解消中に終了したため、作業コピーを残して停止しました。")
        requested = (job["phase"] == "published" or job.get("reason") == PULL_REVIEW_REJECTED) and (
            file.parent / "merge-request"
        ).is_file()
        refresh = job["phase"] == "stopped" and (file.parent / "refresh-request").is_file()
        if requested or refresh or job["phase"] in {"queued", "publish-resolution"} | PULL_MERGE_PHASES:
            if process(file.parent, job, cache):
                return True
    return False


def review_recovery(directory, job):
    recovery = directory / "recovery-ci"
    request = (directory / "request.md").read_text()
    job["review"] = review_resolution(recovery, request, job["base"], job["head"], {job["implement"], job["review"]})
    job.pop("recovery_review_pending")
    save(directory, job)


def review_resolution(recovery, request, base, head, previous_sessions, browser_report=None):
    result = (recovery / "resolution-summary.md").read_text()
    review_request = recovery / "review-request.md"
    review_request.write_text(
        request + "\n## 競合解消の確認\n\n最新の main と元の PR の意図が両方保たれているか確認してください。\n"
        + result + "\n\n## GitHub の検査結果\n\n"
        f"対象コミット `{head}` の品質ゲート・ビルドと配布物の確認（Chrome）が合格しました。\n"
        f"配布物の画面検査は `{RECOVERY_BROWSER_SPEC}` を含みます。\n"
        "この検査と差分を照合し、依頼の動作を確かめる証拠が足りなければ差し戻してください。\n"
        + ("\n## 対象コミットの追加の画面検査\n\n"
           "運用者から提出された実行結果です。差分と照合する資料として扱ってください。\n\n"
           + browser_report + "\n" if browser_report else "")
    )
    review, message = codex_events(recovery, "review", "review-json", str(review_request), base, head)
    verdict = json.loads(message)
    if (
        review in previous_sessions or verdict.get("head") != head
        or verdict.get("approved") is not True or not verdict.get("summary", "").strip()
    ):
        raise Stop(PULL_REVIEW_REJECTED)
    return review


def check_pull_head(pr, job):
    if validate_recovery_pull(pr) != (job["branch"], job["prepared_head"]):
        raise Stop("解消後の PR のブランチまたはコミットが変わりました。")


def check_merge_candidate(pr, job):
    check_pull_head(pr, job)
    if pr["mergeable"] is False:
        raise Stop("解消後の PR に GitHub が競合を検出しました。")


def squash_pull(pull, head):
    run("gh", "pr", "merge", str(pull), "--repo", REPO, "--squash", "--match-head-commit", head)


def merge_queued_pull(directory, job):
    pull, head, base = job["pull"], job["prepared_head"], job["base"]
    endpoint = f"repos/{REPO}/pulls/{pull}"
    pr = github(endpoint)
    if pr["merged"] and pr["head"]["sha"] == head:
        job.update(phase="merged", merge_sha=pr["merge_commit_sha"])
        save(directory, job)
        print(f"PR #{pull} を自動マージしました。", flush=True)
        return True
    check_merge_candidate(pr, job)
    if pr["draft"] or pull_on_hold(pr) or not unchanged_issue(job):
        return False
    if main_head() != base:
        raise Stop("競合解消後に main が進んだため、再レビューが必要です。")
    if not successful_ci(dict(job, head=head), pull):
        started = datetime.fromisoformat(job["merge_requested_at"])
        if datetime.now(timezone.utc) - started > timedelta(minutes=CI_TIMEOUT_MINUTES):
            raise Stop("制限時間内に解消コミットの必須検査を確認できませんでした。")
        return True  # 検査待ちの間に別の Issue が main を進めないようにする。
    ensure_no_other_pull(job["number"], job["branch"])
    if job["phase"] == "review-resolution":
        recovery = pull_recovery(directory, job)
        if not (recovery / "checkout" / RECOVERY_BROWSER_SPEC).is_file() or RECOVERY_CI_PATHS.intersection(job["paths"]):
            raise Stop("配布物の画面検査を最新の main から利用できません。")
        title, body = job["input"]
        request = f"# {title}\n\n{request_body(body)}\n"
        review = review_resolution(recovery, request, base, head, {job.get("implement")}, job.get("browser_report"))
        job.update(phase="merge-resolution", review=review)
        save(directory, job)
        return True
    if not job.get("review"):
        raise Stop("解消コミットの独立レビューの合格を確認できません。")
    if not unchanged_issue(job):
        return False
    current = github(endpoint)
    check_merge_candidate(current, job)
    if (
        current["draft"] or pull_on_hold(current)
        or current["mergeable"] is not True or current["mergeable_state"] != "clean"
    ):
        return False
    if main_head() != base:
        raise Stop("独立レビュー後に main が進んだため、マージを停止しました。")
    squash_pull(pull, head)
    return True


def push_repair(directory, job, pr):
    if not pr["draft"]:
        run("gh", "pr", "ready", str(job["pull"]), "--repo", REPO, "--undo")
    if pr["head"]["sha"] == job["previous_head"]:
        recovery = "recovery-ci" if job.get("recovery_review_pending") else "recovery"
        checkout = directory / recovery / "checkout"
        git(checkout, "push", "origin", f"{job['head']}:refs/heads/{job['branch']}")
        return
    job.pop("previous_head")
    job["recovered_at"] = datetime.now(timezone.utc).isoformat()
    save(directory, job)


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
        pr["state"] != "open" or pr["head"]["sha"] not in {job["head"], job.get("previous_head")}
        or (pr["head"]["repo"] or {}).get("full_name") != REPO or pr["head"]["ref"] != job["branch"]
        or pr["base"]["repo"]["full_name"] != REPO or pr["base"]["ref"] != "main"
    ):
        raise Stop("PR のコミット、ブランチまたは状態が変わりました。")
    base = main_head()
    if base != job["base"]:
        ensure_no_other_pull(job["number"], job["branch"])
        repair(directory, job, base)
        return
    if job.get("previous_head"):
        ensure_no_other_pull(job["number"], job["branch"])
        push_repair(directory, job, pr)
        return
    if not successful_ci(job, pull):
        ci_start = job.get("recovered_at") or pr["created_at"]
        opened = datetime.fromisoformat(ci_start.replace("Z", "+00:00"))
        if datetime.now(timezone.utc) - opened > timedelta(minutes=CI_TIMEOUT_MINUTES):
            raise Stop("制限時間内に対象コミットの必須検査を確認できませんでした。")
        return
    ensure_no_other_pull(job["number"], job["branch"])
    if pr.get("mergeable") is False:
        raise Stop("対象コミットに GitHub が解消できない競合を検出しました。")
    if job.get("recovery_review_pending"):
        review_recovery(directory, job)
        return
    if not ready_to_merge(pull, pr["draft"], job):
        return
    squash_pull(pull, job["head"])
    merged = github(f"repos/{REPO}/pulls/{pull}")
    if not merged["merged"]:
        raise Stop("GitHub でマージを確認できませんでした。")
    job.update(phase="merged", merge_sha=merged["merge_commit_sha"])
    save(directory, job)
    print(f"Issue #{job['number']} -> PR #{pull} -> {job['merge_sha']}", flush=True)


def tick(root, cache):
    if tick_queued_pulls(root, cache):
        return
    for file in sorted(root.glob("*/state.json")):
        job = json.loads(file.read_text())
        if job["phase"] == "publish" or (
            job["phase"] == "stopped" and job.get("reason") in LEGACY_RECOVERY_STOPS and job.get("pull")
        ):
            if "targets" not in job:
                if job.get("target") not in LEGACY_DOC_TARGETS:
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
        if job["phase"] == "repairing":
            stop_job(file.parent, job, "競合解消中に終了したため、作業コピーを残して停止しました。")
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
    existing_pull = "prepared_head" in job or job["phase"] in {"queued", "preparing", "publish-resolution", "published"}
    target = f"PR #{job['pull']}" if existing_pull else f"Issue #{job['number']}"
    job.update(phase="stopped", reason=message)
    save(directory, job)
    print(f"{target}: {message}", flush=True)


def process(directory, job, cache):
    try:
        if job["phase"] == "stopped" and (directory / "refresh-request").is_file():
            return refresh_queued_pull(directory, job)
        if job["phase"] == "queued":
            return prepare_queued_pull(directory, job)
        if job["phase"] == "publish-resolution":
            return publish_queued_pull(directory, job)
        if job["phase"] == "published" or job.get("reason") == PULL_REVIEW_REJECTED:
            begin_published_merge(directory, job)
        if job["phase"] in PULL_MERGE_PHASES:
            return merge_queued_pull(directory, job)
        if job["phase"] == "building":
            build(directory, job, cache)
        merge(directory, job)
    except BaseMoved:
        print(f"Issue #{job['number']}: マージ先が進んだため、次回の定期確認で再判定します。", flush=True)
    except (Stop, ValueError, OSError, subprocess.SubprocessError) as error:
        if isinstance(error, subprocess.CalledProcessError):
            details = error.stderr or error.stdout
            if isinstance(details, bytes):
                details = details.decode(errors="replace")
            (directory / "command-error.log").write_text(details or str(error))
        if job["phase"] in {"publish-resolution"} | PULL_MERGE_PHASES and isinstance(error, subprocess.SubprocessError):
            attempts = job.setdefault("attempts", {})
            phase = job["phase"]
            attempts[phase] = attempts.get(phase, 0) + 1
            if attempts[phase] >= MAX_PULL_PUBLISH_ATTEMPTS:
                stop_job(directory, job, "PR の操作を確認できませんでした。command-error.log を確認してください。")
            else:
                save(directory, job)
                print(f"PR #{job['pull']}: 操作に失敗。次回再試行します。", flush=True)
            return True
        if job["phase"] == "publish" and isinstance(error, subprocess.SubprocessError):
            print(f"Issue #{job['number']}: GitHub の操作に失敗。次回再試行します。", flush=True)
            return
        reason = str(error) if isinstance(error, Stop) else type(error).__name__
        if job["phase"] == "repairing":
            reason = f"競合解消を停止しました。{reason}"
        stop_job(directory, job, reason)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--state", type=Path, required=True)
    parser.add_argument("--codex-home", type=Path, required=True)
    parser.add_argument("--machine-cache", type=Path)
    enrollment = parser.add_mutually_exclusive_group()
    enrollment.add_argument("--queue-pull", type=int, metavar="PR")
    enrollment.add_argument("--publish-pull", type=int, metavar="PR")
    enrollment.add_argument("--merge-pull", type=int, metavar="PR")
    enrollment.add_argument("--refresh-pull", type=int, metavar="PR")
    parser.add_argument("--browser-report", type=Path, metavar="FILE")
    parser.add_argument("--issue", type=int, metavar="ISSUE")
    args = parser.parse_args()
    if (args.queue_pull is None) != (args.issue is None) or any(
        number is not None and number < 1
        for number in (args.queue_pull, args.publish_pull, args.merge_pull, args.refresh_pull, args.issue)
    ):
        parser.error("PR または Issue には正の番号を指定し、--queue-pull と --issue は組で使ってください。")
    if args.browser_report is not None and args.merge_pull is None and args.refresh_pull is None:
        parser.error("--browser-report は --merge-pull または --refresh-pull と組で使ってください。")
    if not args.codex_home.is_absolute() or not args.codex_home.is_dir():
        parser.error("--codex-home に実行専用の絶対パスを指定してください。")
    os.environ["CODEX_HOME"] = str(args.codex_home.resolve())
    args.state.mkdir(mode=0o700, parents=True, exist_ok=True)
    if args.merge_pull is not None:
        try:
            queue_published_merge(args.state.resolve(), args.merge_pull, args.browser_report)
        except (Stop, OSError, ValueError) as error:
            parser.exit(1, f"{error}\n")
        return
    if args.refresh_pull is not None:
        try:
            queue_pull_refresh(args.state.resolve(), args.refresh_pull, args.browser_report)
        except (Stop, OSError, ValueError) as error:
            parser.exit(1, f"{error}\n")
        return
    with (args.state / "lock").open("a") as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            if args.queue_pull is not None or args.publish_pull is not None:
                parser.exit(1, "別の処理が実行中です。終了してから PR を登録してください。\n")
            return
        try:
            if args.queue_pull is not None:
                queue_pull(args.state.resolve(), args.queue_pull, args.issue)
            elif args.publish_pull is not None:
                queue_prepared_publication(args.state.resolve(), args.publish_pull)
            else:
                tick(args.state.resolve(), args.machine_cache)
        except Stop as error:
            parser.exit(1, f"{error}\n")


if __name__ == "__main__":
    main()
