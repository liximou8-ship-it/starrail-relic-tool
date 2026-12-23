#!/usr/bin/env python3
"""抓取崩坏：星穹铁道五星遗器 ID，生成横纵标目格式的 data/relics.md。

用法：
    python scripts/fetch_relics.py --trial      # 试跑 1 套外圈 + 1 套内圈并校验（不写文件）
    python scripts/fetch_relics.py --full       # 全量抓取并写入 data/relics.md（默认）
    python scripts/fetch_relics.py --full --refresh-names   # 忽略缓存，重新抓 BWIKI

依赖：Python 标准库 + 系统 curl（Windows 10+ 自带；BWIKI 会拦截 Python 的 TLS 指纹，需用 curl 兜底）。
"""

from __future__ import annotations

import argparse
import html as html_lib
import json
import os
import re
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import datetime
from typing import Any

# ------------------------------- 顶部配置项 -------------------------------
# 游戏数据版本：游戏更新后替换即可
VERSION = "957e082a26122ad5a9f41d7b7746a363c7fcef25_test12"

# 可选本地代理，例如 "http://127.0.0.1:12000"；环境变量 YUUKI_PROXY 优先
PROXY = os.environ.get("YUUKI_PROXY", "") or ""

# 接口
API_BASE = "https://api.yuuki.me/book/item"
WIKI_INDEX = "https://wiki.biligame.com/sr/%E5%88%86%E7%B1%BB:%E9%81%97%E5%99%A8"

# 请求间隔、重试与超时
WIKI_INTERVAL = 0.3
API_INTERVAL = 0.2
RETRY = 2
TIMEOUT = 12

# 路径
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CACHE_NAMES = os.path.join(ROOT, "scripts", "cache_relic_names.json")
REPORT_PATH = os.path.join(ROOT, "scripts", "fetch_report.txt")
OUTPUT_MD = os.path.join(ROOT, "data", "relics.md")

# 部位定义：(表格列名, 部位, ID 的尾号)
SLOTS: list[tuple[str, str, str]] = [
    ("头", "头部", "1"),
    ("手", "手部", "2"),
    ("躯干", "躯干", "3"),
    ("脚", "脚部", "4"),
    ("球", "位面球", "5"),
    ("绳", "连结绳", "6"),
]
OUTER_COLUMNS = [column for column, _, _ in SLOTS[:4]]
INNER_COLUMNS = [column for column, _, _ in SLOTS[4:]]

# BWIKI 与 LunarCore 用字差异（BWIKI 名称 -> 接口名称）；仅精确匹配失败时使用
NAME_ALIASES: dict[str, str] = {
    "火匠的黑耀目镜": "火匠的黑曜目镜",
}

# 试跑校验用例：外圈 1 套 + 内圈 1 套（含「瞬息欢愉的永恒舞台」，球位必须为 63295）
TRIAL_EXPECT: dict[str, dict[str, int]] = {
    "宝命长存的莳者": {"头": 61131, "手": 61132, "躯干": 61133, "脚": 61134},
    "神的瞬息欢愉": {"球": 63295, "绳": 63296},
}

USER_AGENT = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36"
)


def log(message: str) -> None:
    print(message, flush=True)


_curl_warned = False


# ------------------------------- HTTP 工具 -------------------------------
def _opener() -> urllib.request.OpenerDirector:
    handlers: list[urllib.request.BaseHandler] = []
    if PROXY:
        handlers.append(urllib.request.ProxyHandler({"http": PROXY, "https": PROXY}))
    return urllib.request.build_opener(*handlers)


def _curl_get(url: str, referer: str | None = None) -> str:
    """BWIKI 会按 TLS 指纹拦截 Python，改用系统 curl 取页面。"""
    global _curl_warned
    curl = shutil.which("curl")
    if not curl:
        raise RuntimeError("urllib 被目标站点拦截（HTTP 567），且系统未安装 curl，无法继续")
    if not _curl_warned:
        log("提示：urllib 被 BWIKI 拦截，已自动切换系统 curl 获取页面")
        _curl_warned = True
    command = [curl, "-sS", "-L", "--max-time", str(TIMEOUT), "-A", USER_AGENT]
    if PROXY:
        command.extend(["-x", PROXY])
    if referer:
        command.extend(["-H", f"Referer: {referer}"])
    command.append(url)
    result = subprocess.run(command, capture_output=True)
    if result.returncode != 0:
        detail = result.stderr.decode("utf-8", "ignore").strip()
        raise RuntimeError(f"curl 请求失败 {url}: {detail}")
    return result.stdout.decode("utf-8", "ignore")


def http_get(url: str, referer: str | None = None) -> str:
    """GET 一段文本；注意不要手动携带 Accept-Encoding: zstd。"""
    headers = {
        "User-Agent": USER_AGENT,
        "Accept": "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
        "Accept-Language": "zh-CN,zh;q=0.9",
        "Connection": "close",
    }
    if referer:
        headers["Referer"] = referer
    request = urllib.request.Request(url, headers=headers)
    try:
        with _opener().open(request, timeout=TIMEOUT) as response:
            return response.read().decode("utf-8", "ignore")
    except urllib.error.HTTPError as exc:
        if exc.code != 567:
            raise
        return _curl_get(url, referer=referer)


def request_with_retry(url: str, referer: str | None = None, retry: int = RETRY) -> str:
    last_error: Exception | None = None
    for attempt in range(retry + 1):
        try:
            return http_get(url, referer=referer)
        except (urllib.error.URLError, urllib.error.HTTPError, TimeoutError, OSError) as exc:
            last_error = exc
            if attempt < retry:
                time.sleep(1.0 + attempt)
    raise RuntimeError(f"请求失败 {url}: {last_error}")


# ------------------------------- BWIKI 抓取 -------------------------------
SET_LINK_PATTERN = re.compile(r'<li><a href="(/sr/[^"]+)" title="([^"]+)">')
PIECE_ALT_PATTERN = re.compile(r'alt="([^"]+)\.png"')


def parse_piece_names(page: str, set_name: str) -> list[str]:
    """从套装页「单件图标」行提取部位名称（首个 alt 为套装图标，需排除）。"""
    index = page.find("单件图标")
    if index < 0:
        return []
    row = re.search(r"<tr[^>]*>(.*?)</tr>", page[index:], re.S)
    if not row:
        return []
    names: list[str] = []
    for raw in PIECE_ALT_PATTERN.findall(row.group(1)):
        name = html_lib.unescape(raw).strip()
        if name and name != set_name and name not in names:
            names.append(name)
    return names


def save_cache(sets: list[dict[str, Any]]) -> None:
    payload = {
        "generated_at": datetime.now().isoformat(timespec="seconds"),
        "source": WIKI_INDEX,
        "version": VERSION,
        "sets": sets,
    }
    os.makedirs(os.path.dirname(CACHE_NAMES), exist_ok=True)
    with open(CACHE_NAMES, "w", encoding="utf-8") as handle:
        json.dump(payload, handle, ensure_ascii=False, indent=2)


def scrape_names(refresh: bool) -> list[dict[str, Any]]:
    entries: list[dict[str, Any]] = []

    if refresh:
        log("已指定 --refresh-names，忽略缓存并重新抓取 BWIKI")
    elif os.path.exists(CACHE_NAMES):
        try:
            with open(CACHE_NAMES, encoding="utf-8") as handle:
                cached = json.load(handle)
            entries = cached.get("sets") or []
            if entries:
                log(f"读取缓存 {CACHE_NAMES}（{len(entries)} 套）")
        except json.JSONDecodeError:
            log("缓存损坏，重新抓取 BWIKI")
            entries = []

    if not entries:
        log(f"抓取 BWIKI 遗器分类页：{WIKI_INDEX}")
        index_html = request_with_retry(WIKI_INDEX)
        seen: set[str] = set()
        for href, title in SET_LINK_PATTERN.findall(index_html):
            name = html_lib.unescape(title).strip()
            if not name or name in seen:
                continue
            seen.add(name)
            entries.append(
                {
                    "set": name,
                    "href": "https://wiki.biligame.com" + href,
                    "pieces": [],
                    "kind": "",
                    "error": "",
                }
            )
        log(f"发现 {len(entries)} 套遗器")

    pending = [entry for entry in entries if not entry.get("pieces") or entry.get("error")]
    if pending:
        log(f"待解析 {len(pending)} 套，逐套抓取部位名称（间隔 {WIKI_INTERVAL}s）")

    for index, entry in enumerate(pending, start=1):
        entry["error"] = ""
        time.sleep(WIKI_INTERVAL)
        try:
            page = request_with_retry(entry["href"])
        except RuntimeError as exc:
            entry["error"] = f"页面抓取失败：{exc}"
            log(f"  [{index}/{len(pending)}] {entry['set']} 抓取失败")
            continue
        pieces = parse_piece_names(page, entry["set"])
        entry["pieces"] = pieces
        if len(pieces) == 4:
            entry["kind"] = "外圈"
        elif len(pieces) == 2:
            entry["kind"] = "内圈"
        else:
            entry["error"] = f"单件数量异常：{len(pieces)}（应为 4 或 2）"
            log(f"  [{index}/{len(pending)}] {entry['set']} 解析异常（{len(pieces)} 件）")
            continue
        log(f"  [{index}/{len(pending)}] {entry['set']}（{entry['kind']}）-> " + " | ".join(pieces))
        # 每抓完一页就落盘，中断后可断点续抓
        save_cache(entries)

    save_cache(entries)
    log(f"名称缓存已就绪：{len(entries)} 套（{CACHE_NAMES}）")
    return entries


# ------------------------------- YuukiPS 接口 -------------------------------
def search_items(name: str) -> list[dict[str, Any]]:
    query = urllib.parse.urlencode(
        {
            "search": name,
            "page": 1,
            "limit": 28,
            "lang": "CHS",
            "game": 2,
            "version": VERSION,
        }
    )
    raw = request_with_retry(f"{API_BASE}?{query}", referer="https://api.yuuki.me/")
    payload = json.loads(raw)
    if payload.get("retcode") != 200:
        raise RuntimeError(f"接口返回异常：{payload.get('message')}")
    return payload.get("data") or []


def is_candidate(item: dict[str, Any], piece_name: str) -> bool:
    """精确筛选五星遗器：崩铁返回的 name 不带部位后缀，直接比对名称。"""
    return (
        item.get("game") == 2
        and item.get("type") == 9
        and item.get("starType") == 5
        and item.get("sub") == 5
        and item.get("name") == piece_name
    )


def slot_digit(item: dict[str, Any]) -> str:
    """部位以 ID 尾号为准（equipType 对位面球不可靠）。"""
    return str(int(item["id"]) % 10)


def icon_digit(item: dict[str, Any]) -> str:
    icon = str(item.get("icon") or "")
    match = re.search(r"_(\d)\.png$", icon)
    return match.group(1) if match else ""


def resolve_set(entry: dict[str, Any]) -> tuple[dict[str, str], list[str], list[str]]:
    """返回 ({列: ID}, 缺漏说明, 警告说明)。"""
    resolved: dict[str, str] = {}
    problems: list[str] = []
    warnings: list[str] = []
    expected = OUTER_COLUMNS if entry.get("kind") == "外圈" else INNER_COLUMNS

    for piece_name in entry.get("pieces") or []:
        time.sleep(API_INTERVAL)
        query_name = piece_name
        aliased = False
        try:
            items = search_items(query_name)
            matched = [item for item in items if is_candidate(item, query_name)]
            if not matched and piece_name in NAME_ALIASES:
                query_name = NAME_ALIASES[piece_name]
                aliased = True
                time.sleep(API_INTERVAL)
                items = search_items(query_name)
                matched = [item for item in items if is_candidate(item, query_name)]
        except (RuntimeError, json.JSONDecodeError) as exc:
            problems.append(f"「{piece_name}」接口请求失败：{exc}")
            continue

        if not matched:
            problems.append(f"「{piece_name}」未查到符合规则的五星遗器（返回 {len(items)} 条）")
            continue
        if aliased:
            warnings.append(f"「{piece_name}」按别名「{query_name}」命中（BWIKI 与 LunarCore 用字不同）")

        by_digit: dict[str, list[dict[str, Any]]] = {}
        for item in matched:
            if str(item.get("id", "")).isdigit():
                by_digit.setdefault(slot_digit(item), []).append(item)

        if len(by_digit) > 1:
            warnings.append(
                f"「{piece_name}」同时命中多个部位尾号："
                + "、".join(f"{digit}（{','.join(str(i['id']) for i in group)}）" for digit, group in by_digit.items())
            )

        for digit, group in by_digit.items():
            column = next((col for col, _, d in SLOTS if d == digit), "")
            if not column:
                problems.append(f"「{piece_name}」ID 尾号 {digit} 不属于已知部位：{','.join(str(i['id']) for i in group)}")
                continue
            chosen = group[0]["id"]
            if len(group) > 1:
                narrowed = [item for item in group if icon_digit(item) == digit]
                if len(narrowed) == 1:
                    chosen = narrowed[0]["id"]
                else:
                    warnings.append(
                        f"「{piece_name}」部位 {column} 存在多条候选：{','.join(str(i['id']) for i in group)}，取 {chosen}"
                    )
            if column in resolved and resolved[column] != str(chosen):
                problems.append(f"部位 {column} 重复命中：「{piece_name}」{chosen} 与已有 {resolved[column]}")
                continue
            resolved[column] = str(chosen)
            if column not in expected:
                warnings.append(f"「{piece_name}」落在 {column}，与套装类型（{entry.get('kind')}）不符")

    if entry.get("error"):
        problems.append(entry["error"])
        resolved = {}
    return resolved, problems, warnings


# ------------------------------- 输出 -------------------------------
def write_markdown(rows: list[tuple[str, dict[str, str]]]) -> None:
    header = "# 崩坏：星穹铁道五星遗器 ID 表"
    lines = [
        header,
        "",
        f"> 由 scripts/fetch_relics.py 自动生成 · VERSION: {VERSION} · {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}",
        "> 部位列：头 / 手 / 躯干 / 脚（隧洞遗器）· 球 / 绳（位面饰品）；`-` 表示未收录（见 scripts/fetch_report.txt）",
        "",
        "| 套装名称 | 头 | 手 | 躯干 | 脚 | 球 | 绳 |",
        "| --- | --- | --- | --- | --- | --- | --- |",
    ]
    for name, resolved in rows:
        cells = [resolved.get(column, "-") for column, _, _ in SLOTS]
        lines.append("| " + " | ".join([name, *cells]) + " |")
    os.makedirs(os.path.dirname(OUTPUT_MD), exist_ok=True)
    with open(OUTPUT_MD, "w", encoding="utf-8") as handle:
        handle.write("\n".join(lines) + "\n")
    log(f"已写入 {OUTPUT_MD}（{len(rows)} 套）")


def write_report(rows: list[tuple[str, dict[str, str]]], details: list[str]) -> None:
    outer = sum(1 for _, resolved in rows if any(col in resolved for col in OUTER_COLUMNS))
    inner = sum(1 for _, resolved in rows if any(col in resolved for col in INNER_COLUMNS))
    lines = [
        "# 崩铁遗器抓取报告",
        f"生成时间: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}",
        f"VERSION: {VERSION}",
        f"总计: {len(rows)} 套 | 外圈 {outer} 套 | 内圈 {inner} 套",
        "",
    ]
    lines.extend(details if details else ["（无异常）"])
    os.makedirs(os.path.dirname(REPORT_PATH), exist_ok=True)
    with open(REPORT_PATH, "w", encoding="utf-8") as handle:
        handle.write("\n".join(lines) + "\n")
    log(f"已写入 {REPORT_PATH}")


# ------------------------------- 主流程 -------------------------------
def run(entries: list[dict[str, Any]], mode: str) -> int:
    rows: list[tuple[str, dict[str, str]]] = []
    details: list[str] = []
    trial_failed = 0

    for index, entry in enumerate(entries, start=1):
        name = entry["set"]
        if entry.get("error"):
            rows.append((name, {}))
            details.append(f"[BWIKI解析失败] {name}: {entry['error']}")
            log(f"[{index}/{len(entries)}] {name} -> BWIKI 解析失败")
            continue

        resolved, problems, warnings = resolve_set(entry)
        rows.append((name, resolved))
        summary = " | ".join(resolved.get(column, "-") for column, _, _ in SLOTS)
        log(f"[{index}/{len(entries)}] {name} -> {summary}")

        for problem in problems:
            details.append(f"[缺漏] {name}: {problem}")
        for warning in warnings:
            details.append(f"[警告] {name}: {warning}")

        if mode == "trial" and name in TRIAL_EXPECT:
            expect = TRIAL_EXPECT[name]
            bad = [
                f"{column} 期望 {expect_id} 实际 {resolved.get(column, '-')}"
                for column, expect_id in expect.items()
                if resolved.get(column, "-") != str(expect_id)
            ]
            if bad:
                trial_failed += 1
                log(f"    ✗ 试跑校验失败：{'；'.join(bad)}")
            else:
                log("    ✓ 试跑校验通过")

    if mode == "trial":
        log("\n===== 试跑结果 =====")
        missing_sets = [name for name in TRIAL_EXPECT if all(name != row[0] for row in rows)]
        if missing_sets:
            log(f"未在 BWIKI 分类页中找到: {'、'.join(missing_sets)}")
            trial_failed += len(missing_sets)
        for detail in details:
            log(detail)
        return trial_failed

    write_markdown(rows)
    write_report(rows, details)

    incomplete = [name for name, resolved in rows if len(resolved) == 0]
    log(f"\n写入 {len(rows)} 套，其中存在未命中部位的 {len(incomplete)} 套")
    if incomplete:
        log(f"未命中（{len(incomplete)}）：{'、'.join(incomplete[:20])}{' 等' if len(incomplete) > 20 else ''}")
    return 0


def main() -> int:
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")

    parser = argparse.ArgumentParser(description="抓取五星遗器 ID 并生成 data/relics.md")
    parser.add_argument("--trial", action="store_true", help="只试跑外圈 + 内圈各 1 套，不写文件")
    parser.add_argument("--full", action="store_true", help="全量抓取并写入 data/relics.md（默认）")
    parser.add_argument("--refresh-names", action="store_true", help="忽略 cache_relic_names.json，重新抓取 BWIKI")
    args = parser.parse_args()

    entries = scrape_names(refresh=args.refresh_names)
    if not entries:
        log("未从 BWIKI 分类页解析到任何套装，终止")
        return 1

    if args.trial:
        targets = [entry for entry in entries if entry["set"] in TRIAL_EXPECT]
        if not targets:
            log("分类页中未找到试跑用例套装")
            return 1
        return run(targets, mode="trial")

    return run(entries, mode="full")


if __name__ == "__main__":
    raise SystemExit(main())
