"""Turns public agent test recordings into the small files this page reads.

The recordings come from Sierra Research's tau2-bench (MIT License). Run from the repository root:

    python3 tools/build.py [folder for downloads]

Downloads are several gigabytes and are kept, so a second run is quick. Needs Python 3.11 and no packages.
"""
import collections
import csv
import gzip
import json
import re
import sys
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

BUCKET = "https://sierra-tau-bench-public.s3.us-west-2.amazonaws.com/"
# Only models whose published score I could reproduce from the public recordings.
MODELS = [
    "qwen3-8-max_sierra_2026-08-04",
    "claude-opus-5_sierra_2026-08-04",
    "grok-4-5_sierra_2026-08-04",
    "gpt-5-5_sierra_2026-05-05",
    "claude-opus-4-7_sierra_2026-05-05",
    "claude-opus-4-8_sierra_2026-08-04",
    "kimi-k3_sierra_2026-08-04",
    "glm-5-2_sierra_2026-08-04",
    "inkling_sierra_2026-08-04",
]
SEARCH = {"shell", "KB_search_bm25", "KB_search_dense"}
SETUP = {"unlock_discoverable_agent_tool", "give_discoverable_user_tool", "list_discoverable_agent_tools", "get_current_time"}
WRAPPERS = {"call_discoverable_agent_tool", "call_discoverable_user_tool"}
HANDOFF = {"transfer_to_human_agents", "request_human_agent_transfer", "initial_transfer_to_human_agent"}
FREE_TEXT = {"summary", "reason"}  # Wording is up to the agent, so a difference here is not an error.
LONGEST = 320


def fetch(key, folder):
    path = folder / key
    if not path.exists():
        path.parent.mkdir(parents=True, exist_ok=True)
        with urllib.request.urlopen(BUCKET + urllib.parse.quote(key), timeout=300) as r:
            path.write_bytes(r.read())
    raw = path.read_bytes()
    return json.loads(gzip.decompress(raw) if raw[:2] == b"\x1f\x8b" else raw)


def keys(prefix):
    token, out = None, []
    while True:
        q = {"list-type": "2", "prefix": prefix} | ({"continuation-token": token} if token else {})
        with urllib.request.urlopen(BUCKET + "?" + urllib.parse.urlencode(q), timeout=120) as r:
            root = ET.fromstring(r.read())
        ns = {"s": root.tag[1 : root.tag.index("}")]}
        out += [e.text for e in root.findall("s:Contents/s:Key", ns)]
        token = root.findtext("s:NextContinuationToken", None, ns)
        if not token:
            return out


def unwrap(name, args):
    """Some tools are called through a wrapper. This returns the real tool and its arguments."""
    args = dict(args or {})
    if name not in WRAPPERS:
        return name, args
    real = args.get("agent_tool_name") or args.get("discoverable_tool_name") or args.get("user_tool_name") or ""
    inner = args.get("arguments") or {}
    if isinstance(inner, str):
        try:
            inner = json.loads(inner)
        except ValueError:
            inner = {}
    return re.sub(r"_\d{4}$", "", real), inner if isinstance(inner, dict) else {}


def plain(v):
    """Makes 25, 25.0 and "25.00" compare as equal."""
    if isinstance(v, (dict, list)):
        return json.dumps(v, sort_keys=True).lower()
    try:
        return repr(float(v))
    except (TypeError, ValueError):
        return re.sub(r"\s+", " ", str(v)).strip().lower()


def differs(want, got):
    return [k for k, v in want.items() if not k.startswith("time_") and k not in FREE_TEXT and plain(got.get(k)) != plain(v)]


def clip(s):
    s = re.sub(r"\s+", " ", re.sub(r"[*#`]+", "", s)).strip()
    return s if len(s) <= LONGEST else s[:LONGEST].rsplit(" ", 1)[0] + "…"


def reading(name):
    return name.startswith("get_") or name == "log_verification"


def study(run):
    """Reads one recording: did it pass, what was required, what happened, and where it first went wrong."""
    reward = run["reward_info"] or {}
    ok = reward.get("reward") == 1
    calls = [[*unwrap(c["name"], c["arguments"]), False] for m in run["messages"] for c in m.get("tool_calls") or []]
    steps = []
    for check in reward.get("action_checks") or []:
        a = check["action"]
        if a["name"] in SETUP:
            continue
        name, want = unwrap(a["name"], a["arguments"])
        hit = next((c for c in calls if not c[2] and c[0] == name and not differs(want, c[1])), None)
        if hit:
            hit[2] = True
        steps.append((name, want, bool(hit)))
    cause = None
    if run["termination_reason"] != "user_stop":
        cause = ["stuck" if run["termination_reason"] == "max_steps" else "lost"]
    elif not ok:
        missing = [s for s in steps if not s[2] and not reading(s[0])] or [s for s in steps if not s[2] and s[0] == "log_verification"]
        spare = [c for c in calls if not c[2] and not reading(c[0]) and c[0] not in SEARCH | SETUP | HANDOFF]
        close = next((s for s in missing if any(c[0] == s[0] for c in spare)), None)
        if close:
            best = min((c for c in spare if c[0] == close[0]), key=lambda c: len(differs(close[1], c[1])))
            cause = ["wrong", close[0], *([k, str(close[1][k])[:70], str(best[1].get(k, "nothing"))[:70]] for k in differs(close[1], best[1])[:3])]
        elif missing:
            cause = ["missed", missing[0][0]]
        elif spare:
            cause = ["extra", spare[0][0]]
        else:
            cause = ["other"]
    events = []
    for m in run["messages"]:
        text = (m.get("content") or "").replace("###STOP###", "").strip()
        if text and m["role"] in ("user", "assistant"):
            events.append(["c" if m["role"] == "user" else "a", clip(text)])
        for c in m.get("tool_calls") or []:
            name, _ = unwrap(c["name"], c["arguments"])
            if name in SEARCH:
                if events and events[-1][0] == "s":
                    events[-1][1] += 1
                else:
                    events.append(["s", 1])
            elif name not in SETUP:
                events.append(["u" if m["role"] == "user" else "t", name])
    return {
        "ok": ok,
        "cause": cause,
        "steps": [[s[0], s[2]] for s in steps if not reading(s[0])],
        "events": events,
        "handoff": any(c[0] in HANDOFF for c in calls),
    }


def main(folder="downloads"):
    folder = Path(folder)
    jobs = [dict(zip(("id", "group", "title"), r)) for r in csv.reader(open("tools/jobs.csv"))]
    for j in jobs:
        j["title"] = re.sub(r"\$(\d+)", lambda m: f"${int(m[1]):,}", j["title"])
    models, causes, handed, failed = [], collections.Counter(), 0, 0
    after = {n: [0, 0] for n in (1, 2, 3)}  # Clean tries so far, to [next try passed, times it could be checked].
    for sub in MODELS:
        about = fetch(f"submissions/{sub}/submission.json", folder)
        base = f"submissions/{sub}/trajectories/banking_knowledge/"
        tries = collections.defaultdict(dict)
        for key in keys(base + "simulations/"):
            if key.endswith(".json"):
                run = fetch(key, folder)
                tries[run["task_id"][5:]][run["trial"]] = study(run)
        assert len(tries) == 97 and all(len(t) == 4 for t in tries.values()), sub
        runs = [[tries[j["id"]][i] for i in range(4)] for j in jobs]
        once = sum(r["ok"] for t in runs for r in t) / 388
        every = sum(all(r["ok"] for r in t) for t in runs) / 97
        score = about["results"]["banking_knowledge"]
        assert abs(once * 100 - score["pass_1"]) < 0.6 and abs(every * 100 - score["pass_4"]) < 0.6, (sub, once, every, score)
        for t in runs:
            for r in t:
                if r["cause"]:
                    causes[r["cause"][0]] += 1
                    failed += 1
                    handed += r["handoff"]
            # Every order counts, since the four tries are interchangeable.
            wins = sum(r["ok"] for r in t)
            for n in after:
                ways = {1: wins, 2: wins * (wins - 1), 3: wins * (wins - 1) * (wins - 2)}[n]
                after[n][0] += ways * (wins - n)
                after[n][1] += ways * (4 - n)
        slug = sub.split("_")[0]
        models.append({"slug": slug, "name": about["model_name"], "maker": about["model_organization"], "tested": sub.split("_")[-1], "once": round(once, 4), "every": round(every, 4), "marks": ["".join("1" if r["ok"] else "0" for r in t) for t in runs]})
        out = json.dumps(runs, ensure_ascii=False, separators=(",", ":"))
        Path(f"public/runs/{slug}.json").write_text(out)
        print(slug, f"{once:.1%} {every:.1%}", round(len(out.encode()) / 1e6, 2), "MB", flush=True)
    data = {"jobs": jobs, "models": models, "causes": dict(causes.most_common()), "failed": failed, "handed": handed, "after": [round(a / b, 3) for a, b in after.values()]}
    Path("src/summary.json").write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n")
    print({k: v for k, v in data.items() if k not in ("jobs", "models")})


if __name__ == "__main__":
    main(*sys.argv[1:2])
