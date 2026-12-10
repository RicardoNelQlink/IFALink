#!/usr/bin/env python3
"""Traceability matrix: specification criteria -> work items -> tests.

Reads the specification (acceptance criteria `**Exx-ACnn.**` and rules `**Exx-Rnn.**` in the
epic files, and wbs-map.md) from the meta repository and the test names of this repository
(methods or titles named `Exx_ACnn_*` / `Exx_Rnn_*`, testing standard, E15-R03), and writes the
matrix. Python 3 standard library only. See scripts/traceability.sh.

One copy of this file lives in IFALink-Api and one in IFALink-Web; keep them identical.
"""
import argparse
import difflib
import os
import re
import sys

ID_RE = re.compile(r"\*\*(E\d\d)-(AC|R)(\d+[a-z]?)\b[^*]*\*\*")
LINE_RE = re.compile(r"^\s*(?:[-*]\s+)?\*\*(E\d\d)-(AC|R)(\d+[a-z]?)\b([^*]*)\*\*\s*(.*)$")
HEADING_RE = re.compile(r"^#{1,6}\s+(.*)$")
W_RE = re.compile(r"\bW(\d{3})\b")
FR_RE = re.compile(r"\b(?:NFR|FR)\d{2}\.\d+[a-z]?\b")
CITE_RE = re.compile(r"\b(E\d\d)-(AC|R)(\d+[a-z]?)\b")
RANGE_RE = re.compile(r"\b(E\d\d)-(AC|R)(\d+)\s+to\s+(?:(E\d\d)-)?(?:AC|R)?(\d+)\b")
CS_METHOD_RE = re.compile(r"^\s*(?:public|internal)\s+(?:async\s+)?(?:Task|void)\s+(E\d\d_\w+)\s*\(", re.M)
WEB_TITLE_RE = re.compile(
    r"\b(?:it|test)(?:\.(?:each|only))?\s*(?:\([^()]*(?:\([^()]*\)[^()]*)*\))?\s*\(\s*(['\"`])(E\d\d_(?:(?!\1).)*)\1")
NAME_TOKEN_ID = re.compile(r"^(AC|R)(\d+[a-z]?)$")
NAME_TOKEN_EPIC = re.compile(r"^E\d\d$")


def natural(identifier):
    """Sort key for ids such as E01-AC09, E01-AC10, E01-R06a."""
    m = re.match(r"^(E\d\d)-(AC|R)(\d+)([a-z]?)$", identifier)
    return (m.group(1), m.group(2), int(m.group(3)), m.group(4))


def within(base, path, what):
    """The real path of `path`, links resolved, which must be `base` or inside it; raises otherwise."""
    real = os.path.realpath(path)
    if real != base and not real.startswith(base + os.sep):
        raise ValueError("traceability: %s %s is outside %s" % (what, path, base))
    return real


def read(path):
    with open(path, encoding="utf-8") as handle:
        return handle.read()


def short(text, limit=110):
    if "Replaced:" in text:
        text = text.split("Replaced:", 1)[1]
    text = re.sub(r"`([^`]*)`", r"\1", text)
    text = re.sub(r"\*\*|__", "", text)
    text = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", text)
    text = re.sub(r"\s+", " ", text).strip()
    if len(text) <= limit:
        return text
    cut = text[:limit].rsplit(" ", 1)[0].rstrip(",;:.")
    return cut + " ..."


def cell(text):
    return text.replace("|", "\\|").replace("\n", " ")


# ---------------------------------------------------------------- specification

def parse_spec(spec_dir):
    """Returns (criteria, rules, work_items, epic_work_items)."""
    criteria = {}
    rules = {}
    epic_items = {}
    files = sorted(name for name in os.listdir(spec_dir) if name.endswith(".md"))
    for name in files:
        lines = read(os.path.join(spec_dir, name)).split("\n")
        heading_w = []
        index = 0
        while index < len(lines):
            line = lines[index]
            hm = HEADING_RE.match(line)
            if hm:
                heading_w = sorted(set("W" + n for n in W_RE.findall(hm.group(1))))
            if line.startswith("- **Work items:**"):
                epic_items[name] = sorted(set("W" + n for n in W_RE.findall(line)))
            lm = LINE_RE.match(line)
            if lm:
                epic, kind, num, paren, rest = lm.groups()
                ident = "%s-%s%s" % (epic, kind, num)
                renamed = re.search(r"this rule is (E\d\d-R\d+[a-z]?)", paren)
                if renamed:
                    ident = renamed.group(1)
                text = rest
                look = index + 1
                while look < len(lines) and re.match(r"^\s{2,}\S", lines[look]) and not LINE_RE.match(lines[look]):
                    text += " " + lines[look].strip()
                    look += 1
                own_w = sorted(set("W" + n for n in W_RE.findall(paren)))
                entry = {
                    "id": ident,
                    "epic": epic,
                    "file": name,
                    "text": text.strip(),
                    "paren": paren.strip(),
                    "w": own_w or list(heading_w),
                    # A withdrawn criterion that names its replacement is in force as the replacement.
                    "withdrawn": (bool(re.match(r"^\(?\s*withdrawn\b", text.strip(), re.I)) or "withdrawn" in paren.lower())
                    and "Replaced:" not in text,
                }
                target = criteria if kind == "AC" else rules
                if ident not in target:
                    target[ident] = entry
            index += 1
    return criteria, rules, epic_items


def parse_wbs(spec_dir):
    items = {}
    for line in read(os.path.join(spec_dir, "wbs-map.md")).split("\n"):
        cols = [c.strip() for c in line.strip().strip("|").split("|")]
        if len(cols) == 6 and re.match(r"^W\d{3}$", cols[0]):
            link = re.search(r"\[([^\]]*)\]", cols[5])
            items[cols[0]] = {
                "id": cols[0],
                "phase": cols[1],
                "epic": cols[2],
                "title": cols[3],
                "brs": cols[4],
                "frs": sorted(set(FR_RE.findall(cols[4]))),
                "spec": link.group(1) if link else cols[5],
            }
    return items


def expand_cited(text, known):
    """Ids named in text, with `E02-AC31 to E02-AC39` ranges expanded over known ids."""
    found = set()
    for m in RANGE_RE.finditer(text):
        epic, kind, low, _epic2, high = m.groups()
        for number in range(int(low), int(high) + 1):
            candidate = "%s-%s%02d" % (epic, kind, number)
            if candidate in known:
                found.add(candidate)
    for m in CITE_RE.finditer(text):
        ident = "%s-%s%s" % m.groups()
        if ident in known:
            found.add(ident)
    return found


def link_work_items(criteria, rules, wbs, epic_items):
    """Work items per criterion: named in its text; naming it in wbs-map; through a rule it cites;
    else the work items of the epic (flagged)."""
    known = set(criteria) | set(rules)
    by_wbs = {}
    for wid, item in wbs.items():
        for ident in expand_cited(item["title"], known):
            by_wbs.setdefault(ident, set()).add(wid)
    for ident, crit in sorted(criteria.items()):
        direct = set("W" + n for n in W_RE.findall(crit["text"]))
        direct |= set(crit["w"])
        direct |= by_wbs.get(ident, set())
        via_rules = set()
        for cited in expand_cited(crit["text"], set(rules)):
            via_rules |= set(rules[cited]["w"]) | by_wbs.get(cited, set())
        crit["items"] = sorted(direct)
        crit["items_via_rules"] = sorted(via_rules - direct)
        file_items = set(epic_items.get(crit["file"], []))
        crit["items_epic"] = sorted(file_items) if not (direct or via_rules) else []
        crit["cited_rules"] = sorted(expand_cited(crit["text"], set(rules)), key=natural)


# ---------------------------------------------------------------- tests

def ids_in_name(name):
    """Ids cited by the leading tokens of a test name: E10_R02_..., E02_R18_R19_..., E09_R15_E09_AC12_..."""
    tokens = name.split("_")
    ids = []
    epic = None
    index = 0
    while index < len(tokens):
        token = tokens[index]
        if NAME_TOKEN_EPIC.match(token):
            epic = token
        elif epic and NAME_TOKEN_ID.match(token):
            m = NAME_TOKEN_ID.match(token)
            ids.append("%s-%s%s" % (epic, m.group(1), m.group(2)))
        else:
            break
        index += 1
    return ids


def skip_dirs(dirs):
    dirs[:] = sorted(d for d in dirs if d not in ("bin", "obj", "node_modules", "dist", "coverage", ".git"))


def collect_api_tests(root):
    tests = []
    base = os.path.join(root, "tests")
    for current, dirs, names in os.walk(base):
        skip_dirs(dirs)
        for name in sorted(names):
            if not name.endswith(".cs"):
                continue
            path = os.path.join(current, name)
            rel = os.path.relpath(path, base).split(os.sep)
            project = rel[0]
            for m in CS_METHOD_RE.finditer(read(path)):
                tests.append((project, m.group(1)))
    return tests


def collect_web_tests(root):
    tests = []
    for top, label in (("src", "Vitest"), ("e2e", "Playwright")):
        for current, dirs, names in os.walk(os.path.join(root, top)):
            skip_dirs(dirs)
            for name in sorted(names):
                if not re.search(r"\.(spec|test)\.[cm]?[jt]sx?$", name):
                    continue
                for m in WEB_TITLE_RE.finditer(read(os.path.join(current, name))):
                    tests.append((label, m.group(2)))
    return tests


def index_tests(tests):
    """id -> sorted unique list of 'Project: name'."""
    cited = {}
    for project, name in sorted(set(tests)):
        for ident in sorted(set(ids_in_name(name))):
            cited.setdefault(ident, []).append("%s: %s" % (project, name))
    return cited


# ---------------------------------------------------------------- evaluation

def evaluate(criteria, rules, cited):
    for ident, crit in criteria.items():
        crit["tests"] = cited.get(ident, [])
        rule_tests = []
        for rule in crit["cited_rules"]:
            rule_tests += ["%s (%s)" % (t, rule) for t in cited.get(rule, [])]
        crit["rule_tests"] = rule_tests


def frs_of(crit, wbs):
    """FR ids through the work items; the flag says they come only from the epic's work items."""
    items = crit["items"] or crit["items_via_rules"] or crit["items_epic"]
    return sorted({fr for w in items if w in wbs for fr in wbs[w]["frs"]}), not (crit["items"] or crit["items_via_rules"])


def frs_text(crit, wbs):
    frs, epic_only = frs_of(crit, wbs)
    if not frs:
        return "n/a"
    return ("epic: " if epic_only else "") + ", ".join(frs)


def items_text(crit):
    parts = []
    if crit["items"]:
        parts.append(", ".join(crit["items"]))
    if crit["items_via_rules"]:
        parts.append("via rules: " + ", ".join(crit["items_via_rules"]))
    if not parts and crit["items_epic"]:
        parts.append("epic: " + ", ".join(crit["items_epic"]))
    return "; ".join(parts) if parts else "none named"


# ---------------------------------------------------------------- rendering

def names_cell(names):
    return "<br>".join(cell(n) for n in names) if names else "no test"


def render(kind, criteria, rules, cited, wbs):
    label = {"api": "API", "web": "web"}[kind]
    live = [c for _, c in sorted(criteria.items(), key=lambda kv: natural(kv[0])) if not c["withdrawn"]]
    withdrawn = [c for _, c in sorted(criteria.items(), key=lambda kv: natural(kv[0])) if c["withdrawn"]]
    proven = [c for c in live if c["tests"]]
    rule_only = [c for c in live if not c["tests"] and c["rule_tests"]]
    none = [c for c in live if not c["tests"] and not c["rule_tests"]]
    unknown = []
    for ident in sorted(cited, key=lambda i: natural(i) if re.match(r"^E\d\d-(AC|R)\d+[a-z]?$", i) else (i, "", 0, "")):
        if ident not in criteria and ident not in rules:
            for t in cited[ident]:
                unknown.append((ident, t))
    out = []
    add = out.append
    add("# Traceability matrix: %s tests" % label)
    add("")
    add("This file is produced by `scripts/traceability.sh` (E15-R03, W112). Do not edit it by hand: regenerate it and commit the result. "
        "`scripts/traceability.sh --check` fails when this file differs from a fresh run.")
    add("")
    add("Sources: the acceptance criteria and rules of the epic files and `wbs-map.md` in the meta repository `docs/spec`; the %s test names of this repository (`Exx_ACnn_*` proves a criterion, `Exx_Rnn_*` a rule, per `docs/standards/testing.md`)." % label)
    add("")
    add("## Totals")
    add("")
    add("| Measure | Count |")
    add("| --- | --- |")
    add("| Acceptance criteria in the specification (withdrawn excluded) | %d |" % len(live))
    add("| With at least one %s test named for the criterion (proof) | %d |" % (label, len(proven)))
    add("| With no such test, only %s tests named for a rule the criterion cites (not counted as proof) | %d |" % (label, len(rule_only)))
    add("| With no %s test at all | %d |" % (label, len(none)))
    add("| Withdrawn criteria (listed below, not counted) | %d |" % len(withdrawn))
    add("| %s tests citing an id that is not in the specification | %d |" % (label, len(unknown)))
    add("")
    add("## Matrix")
    add("")
    add("Work items are those the criterion names, or that the work breakdown names it under; `via rules` is the owner of a rule the criterion cites; `epic` means neither is known and only the epic's work items are listed, so the FR ids are those of the whole epic (prefixed `epic:`). "
        "The rule-cited column lists tests named for a rule the criterion cites: that is context, not proof.")
    add("")
    add("| BRS FR | Epic | Criterion | Text | Work item(s) | %s tests that prove it | Tests citing a cited rule (not counted) |" % label)
    add("| --- | --- | --- | --- | --- | --- | --- |")
    for c in live:
        add("| %s | %s | %s | %s | %s | %s | %s |" % (
            cell(frs_text(c, wbs)), c["epic"], c["id"], cell(short(c["text"])),
            cell(items_text(c)), names_cell(c["tests"]), names_cell(c["rule_tests"]) if c["rule_tests"] else "none"))
    add("")
    add("## Criteria with no %s test" % label)
    add("")
    if none or rule_only:
        add("| Criterion | Text | Evidence |")
        add("| --- | --- | --- |")
        for c in sorted(none + rule_only, key=lambda c: natural(c["id"])):
            add("| %s | %s | %s |" % (c["id"], cell(short(c["text"])),
                                      "rule-named tests only" if c["rule_tests"] else "none"))
    else:
        add("None.")
    add("")
    add("## Tests citing an id that is not in the specification")
    add("")
    if unknown:
        add("| Id cited | Test |")
        add("| --- | --- |")
        for ident, t in unknown:
            add("| %s | %s |" % (ident, cell(t)))
    else:
        add("None.")
    add("")
    add("## Withdrawn criteria")
    add("")
    if withdrawn:
        add("| Criterion | %s tests naming it |" % label)
        add("| --- | --- |")
        for c in withdrawn:
            add("| %s | %s |" % (c["id"], names_cell(c["tests"]) if c["tests"] else "none"))
    else:
        add("None.")
    add("")
    return "\n".join(out)


def build(kind, root, spec_dir):
    criteria, rules, epic_items = parse_spec(spec_dir)
    wbs = parse_wbs(spec_dir)
    link_work_items(criteria, rules, wbs, epic_items)
    tests = collect_api_tests(root) if kind == "api" else collect_web_tests(root)
    cited = index_tests(tests)
    evaluate(criteria, rules, cited)
    return criteria, rules, wbs, cited


def detect_kind(root):
    if os.path.isdir(os.path.join(root, "tests")) and any(n.endswith(".sln") for n in os.listdir(root)):
        return "api"
    if os.path.isfile(os.path.join(root, "package.json")):
        return "web"
    sys.exit("traceability: cannot tell whether %s is the API or the web repository; pass --kind" % root)


def main(argv=None):
    parser = argparse.ArgumentParser(description="Generate the traceability matrix of this repository's tests.")
    parser.add_argument("--spec", default=os.environ.get("IFALINK_SPEC"),
                        help="the meta repository docs/spec folder (default: $IFALINK_SPEC, else ../docs/spec)")
    parser.add_argument("--kind", choices=("api", "web"), help="api or web (default: detected)")
    parser.add_argument("--out", help="output file (default: tests/TRACEABILITY.md for the API, TRACEABILITY.md for the web)")
    parser.add_argument("--check", action="store_true", help="fail when the committed file differs from the generated one")
    args = parser.parse_args(argv)

    root = os.path.realpath(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    kind = args.kind or detect_kind(root)
    # The specification is read from the workspace that holds this repository (the meta repository's docs/spec), and
    # the matrix is written inside this repository; both are resolved to their real paths, and anything else is refused.
    spec_dir = within(os.path.dirname(root), args.spec or os.path.join(root, "..", "docs", "spec"), "--spec")
    if not os.path.isfile(os.path.join(spec_dir, "wbs-map.md")):
        sys.exit("traceability: no wbs-map.md in %s; pass --spec or set IFALINK_SPEC to the meta repository docs/spec" % spec_dir)
    out_path = args.out or os.path.join(root, "tests", "TRACEABILITY.md" if kind == "api" else "TRACEABILITY.md")
    if kind == "web":
        out_path = args.out or os.path.join(root, "TRACEABILITY.md")
    out_path = within(root, out_path, "--out")

    criteria, rules, wbs, cited = build(kind, root, spec_dir)
    text = render(kind, criteria, rules, cited, wbs)
    if args.check:
        current = read(out_path) if os.path.isfile(out_path) else ""
        if current != text:
            sys.stderr.write("traceability: %s is out of date; run scripts/traceability.sh and commit it\n" % out_path)
            diff = difflib.unified_diff(current.split("\n"), text.split("\n"), "committed", "generated", lineterm="", n=0)
            for number, line in enumerate(diff):
                if number >= 40:
                    sys.stderr.write("...\n")
                    break
                sys.stderr.write(line + "\n")
            return 1
        print("traceability: %s is up to date" % out_path)
        return 0
    with open(out_path, "w", encoding="utf-8", newline="\n") as handle:
        handle.write(text)
    print("traceability: wrote %s" % out_path)
    return 0


if __name__ == "__main__":
    sys.exit(main())
