"""Build and audit D1 vocabulary data using pinned, attributed source snapshots."""

import argparse
import collections
import csv
import gzip
import hashlib
import io
import json
import re
import sqlite3
import subprocess
import unicodedata
from pathlib import Path
from urllib.parse import quote

ROOT = Path(__file__).resolve().parents[1]
MIGRATIONS = ROOT / "BE/migrations"
SEED = MIGRATIONS / "0007_seed_vocabulary.sql"
SUPPLEMENT = MIGRATIONS / "0008_vocabulary_ko_reviewed.sql"
REVIEW_FILE = ROOT / "scripts/data/vocabulary-ko-reviewed.tsv"
REVIEW_SOURCE = "JLPT PASS/어휘 문제 한국어 뜻풀이"
REVISION = "0d1d3410bec90bd4098a7c72de820543cb4f707c"
TARGETS = {"N5": 600, "N4": 600, "N3": 1600, "N2": 1700, "N1": 3000}
HASHES = {
    "openjlpt-n1.json": "09325eb676ec26044e9019afb5ddd460a394a0d8cb51b0b34d30d03124c131ff",
    "openjlpt-n2.json": "4c7053d1b61f71ca4004252cafdf89439c65531900e7bab6c53078802acf3c5b",
    "openjlpt-n3.json": "17ca6bcbba9d212c3c9d38c38cecc2adef0fd8718cb7157bb48dd9d3a1724948",
    "openjlpt-n4.json": "b38512a6dc1e06a3615f377b3e58184c4a85b6f769c2e3f58f2a4ef0e1810927",
    "openjlpt-n5.json": "cbb221c9a3a92108fcd02fb088d9afacc70bc8c96570d5730425de0a49dad5f3",
    "jlpt-ko-wiktextract.jsonl.gz": "09d515e5f601058d0548c5cc712bf8c20b13ea6d68e5a075476ae43eb24de250",
}
KANA = re.compile(r"[ぁ-ゖァ-ヺー]+\Z")
HANGUL = re.compile(r"[가-힣]")
SOURCE = "OpenJLPT"
LICENSE = "CC-BY-SA-4.0"
WIKTIONARY = "https://ko.wiktionary.org/wiki/"
PARTS = {
    "n": "noun", "n-adv": "noun", "n-pref": "noun", "n-suf": "noun", "n-t": "noun", "pn": "pronoun",
    "adv": "adverb", "adv-to": "adverb", "exp": "expression", "prt": "particle", "conj": "conjunction",
    "int": "interjection", "pref": "prefix", "suf": "suffix", "ctr": "counter", "num": "counter",
    "aux": "expression", "aux-v": "verb", "aux-adj": "adjective", "cop": "verb",
}
WIKI_PARTS = {"adj": "adjective", "adv": "adverb", "phrase": "expression", "proverb": "expression",
              "conj": "conjunction", "pron": "pronoun", "interj": "interjection", "num": "counter",
              "counter": "counter", "particle": "particle", "prefix": "prefix", "suffix": "suffix",
              "noun": "noun", "name": "noun", "verb": "verb"}
# Dictionary forms explicitly checked against the OpenJLPT reading and English gloss.
EDITORIAL = {
    ("会う", "あう"): ("(사람을) 만나다",),
    ("青い", "あおい"): ("파랗다",),
    ("学校", "がっこう"): ("학교",),
    ("山", "やま"): ("산",),
    ("悪い", "わるい"): ("나쁘다", "좋지 않다"),
    ("朝", "あさ"): ("아침",),
    ("夜", "よる"): ("밤",),
    ("食べる", "たべる"): ("먹다",),
    ("飲む", "のむ"): ("마시다",),
    ("待つ", "まつ"): ("기다리다",),
    ("歩く", "あるく"): ("걷다",),
    ("水", "みず"): ("물",),
    ("雨", "あめ"): ("비",),
    ("先生", "せんせい"): ("선생님", "교사"),
    ("勉強", "べんきょう"): ("공부", "학습"),
    ("本", "ほん"): ("책",),
    ("電車", "でんしゃ"): ("전철", "전동차"),
    ("駅", "えき"): ("역", "정거장"),
    ("働く", "はたらく"): ("일하다",),
    ("新しい", "あたらしい"): ("새롭다",),
    ("毎日", "まいにち"): ("매일", "날마다"),
    ("時間", "じかん"): ("시간",),
    ("地震", "じしん"): ("지진",),
    ("準備", "じゅんび"): ("준비",),
    ("約束", "やくそく"): ("약속",),
    ("自分", "じぶん"): ("자기", "자신"),
    ("来る", "くる"): ("오다", "(동사 뒤에서) 계속하여 지금에 이르다"),
    ("花見", "はなみ"): ("꽃구경", "벚꽃놀이"),
    ("そろそろ", "そろそろ"): ("슬슬", "이제 곧"),
    ("気味", "きみ"): ("느낌", "기미", "(접미 표현) 조금 그런 경향이 있음"),
    ("物騒", "ぶっそう"): ("위험하고 불안함", "뒤숭숭함"),
}


def source_url(name):
    if name.endswith(".gz"):
        return "https://kaikki.org/kowiktionary/raw-wiktextract-data.jsonl.gz"
    level = name.removeprefix("openjlpt-")
    return f"https://raw.githubusercontent.com/evanclan/OpenJLPT/{REVISION}/data/json/vocab/{level}"


def verify_snapshot(path):
    checksum = hashlib.sha256()
    with path.open("rb") as file:
        for chunk in iter(lambda: file.read(1024 * 1024), b""):
            checksum.update(chunk)
    digest = checksum.hexdigest()
    if digest != HASHES[path.name]:
        raise SystemExit(f"Snapshot changed: {path}. Obtain the pinned copy or review and pin a new snapshot.")


def fetch(directory):
    directory.mkdir(parents=True, exist_ok=True)
    for name in HASHES:
        path = directory / name
        if not path.exists():
            partial = path.with_suffix(path.suffix + ".download")
            subprocess.run(["curl", "--fail", "--location", "--retry", "2", "--max-time", "120",
                            "--output", str(partial), source_url(name)], check=True)
            partial.replace(path)
        verify_snapshot(path)


def normalize(value):
    return unicodedata.normalize("NFKC", value).strip()


def hiragana(value):
    return "".join(chr(ord(char) - 96) if "ァ" <= char <= "ヶ" else char for char in normalize(value))


def part(code):
    if code.startswith("adj-"):
        return "adjective"
    if code.startswith(("v1", "v2", "v4", "v5", "vs", "vk", "vr", "vz")) or code in ("vi", "vt", "vn", "v-unspec"):
        return "verb"
    return PARTS.get(code, "other")


def comparable_romaji(value):
    return value.replace("ou", "oo").replace("ei", "ee").replace("'", "")


def ipa_to_romaji(value):
    rules = (
        ("d͡ʑ", "j"), ("t͡ɕ", "ch"), ("t͡s", "ts"), ("d͡z", "z"), ("ɴ", "n"),
        ("ŋ", "g"), ("ɡ", "g"), ("ɯ", "u"), ("ɸ", "f"), ("ɾ", "r"), ("ʨ", "ch"), ("ʦ", "ts"),
        ("ʣ", "z"), ("ʥ", "j"), ("ɕ", "sh"), ("ʑ", "j"), ("ɲ", "ny"), ("ɰ", "w"),
        ("ç", "h"), ("ʲ", "y"), ("'", ""), ("ˈ", ""), ("ˌ", ""), (".", ""),
        ("[", ""), ("]", ""), ("(", ""), (")", ""), ("/", ""), (" ", ""),
    )
    # IPA /j/ represents the y glide. Convert it before the affricates above.
    value = value.lower().replace("j", "y")
    for old, new in rules:
        value = value.replace(old, new)
    value = unicodedata.normalize("NFD", value)
    value = "".join(char for char in value if not unicodedata.combining(char))
    value = re.sub(r"([aeiou])ː", r"\1\1", value)
    value = re.sub(r"y([ie])", r"\1", value)
    return comparable_romaji(value)


def evidence(entry, source):
    word, reading = source["word"], hiragana(source["reading"])
    if KANA.fullmatch(word) and hiragana(word) == reading:
        return True
    romaji = comparable_romaji(source["romaji"].lower())
    for sound in entry.get("sounds", []):
        if any(ipa_to_romaji(value) == romaji for value in re.split(r"[,;/]", sound.get("ipa", "")) if value):
            return True
    for form in entry.get("forms", []):
        if set(form.get("tags", [])) & {"hiragana", "katakana", "reading"} and hiragana(form.get("form", "")) == reading:
            return True

    # Reconstruct words such as 高い from exact whole-word ruby or kanji ruby plus okurigana.
    stem = re.fullmatch(r"([^ぁ-ゖァ-ヺー]+)([ぁ-ゖァ-ヺー]*)", word)
    for sense in entry["senses"]:
        for example in sense.get("examples", []):
            for written, kana in example.get("ruby", []):
                if written == word and hiragana(kana) == reading:
                    return True
                if stem and written == stem[1] and hiragana(kana + stem[2]) == reading:
                    return True
    return False


def korean_glosses(entry):
    result = []
    for sense in entry["senses"]:
        if set(sense.get("tags", [])) & {"form-of", "alt-of", "no-gloss", "obsolete", "archaic"}:
            continue
        for raw in sense.get("glosses", []):
            gloss = normalize(raw).rstrip(".。")
            if (HANGUL.search(gloss) and len(gloss) <= 100 and
                not re.search(r"[a-zA-Z]|부록:|넘겨주기|동일하게|틀 참조|위키|^(?:→|⇒)", gloss) and gloss not in result):
                result.append(gloss)
    return result


def index_wiktionary(path, words):
    entries = collections.defaultdict(list)
    with gzip.open(path, "rt", encoding="utf-8") as stream:
        for line in stream:
            entry = json.loads(line)
            if entry.get("lang_code") == "ja" and entry["word"] in words and entry.get("pos") in WIKI_PARTS:
                glosses = korean_glosses(entry)
                if glosses:
                    entries[entry["word"]].append((entry, glosses))
    return entries


def load_sources(directory):
    for name in HASHES:
        verify_snapshot(directory / name)
    return {level: json.loads((directory / f"openjlpt-{level.lower()}.json").read_text(encoding="utf-8"))
            for level in TARGETS}


def load_reviewed():
    reviewed = {}
    with REVIEW_FILE.open(encoding="utf-8", newline="") as stream:
        for row in csv.DictReader(stream, delimiter="\t"):
            key = row["source_id"]
            if key in reviewed or not row["meaning_ko"].strip():
                raise SystemExit(f"Invalid reviewed entry: {key}")
            reviewed[key] = (row["word"], row["reading"], row["meaning_ko"])
    return reviewed


def collect(directory, previous):
    source = load_sources(directory)
    reviewed = load_reviewed()
    used_reviews = set()
    index = index_wiktionary(directory / "jlpt-ko-wiktextract.jsonl.gz",
                             {row["word"] for rows in source.values() for row in rows})
    selected, unresolved = [], []
    keys = set()
    previous_by_id = {row["id"]: row for row in previous}
    for level, rows in source.items():
        candidates = []
        for row in rows:
            word, reading = row["word"], row["reading"]
            parts = sorted({part(code) for code in row.get("pos", [])} or {"other"})
            meanings = EDITORIAL.get((word, reading))
            attribution = "JLPT PASS/OpenJLPT"
            preferred = 0 if meanings else 1
            if not meanings:
                matched = [(entry, glosses) for entry, glosses in index[word]
                           if WIKI_PARTS[entry["pos"]] in parts and evidence(entry, row)]
                by_part = collections.Counter(entry["pos"] for entry, _ in matched)
                if matched and max(by_part.values()) == 1:
                    meanings = list(dict.fromkeys(gloss for _, glosses in matched for gloss in glosses))
                    attribution = WIKTIONARY + quote(word, safe="") + "#일본어"
            if row["id"] in reviewed:
                written, kana, gloss = reviewed[row["id"]]
                if meanings or (written, kana) != (word, reading) or not row.get("pos"):
                    raise SystemExit(f"Recheck dictionary candidate for {row['id']}")
                meanings = [gloss]
                attribution = REVIEW_SOURCE
                used_reviews.add(row["id"])
            if not meanings or not KANA.fullmatch(reading) or row["level"] != level:
                unresolved.append((level, row["id"], word, reading, " | ".join(row["meanings"])))
                continue
            item = {"id": "oj-" + row["id"], "level": level, "word": normalize(word),
                    "reading": normalize(reading), "meaning_ko": encode(list(meanings)), "part_of_speech": encode(parts),
                    "source": SOURCE, "source_id": row["id"], "license": LICENSE, "meaning_source": attribution}
            old = previous_by_id.get(item["id"])
            if old and old["level"] != level:
                raise SystemExit(f"Level changed for {item['id']}; review the migration.")
            candidates.append((old is None, preferred, not row.get("jmdict_id"), not row.get("examples"), item))

        candidates.sort(key=lambda match: (*match[:-1], match[-1]["source_id"]))
        counts = collections.Counter(row["group_no"] for row in previous if row["level"] == level)
        added = 0
        for *_, item in candidates:
            if added == TARGETS[level]:
                break
            key = (item["word"], hiragana(item["reading"]), tuple(sorted(json.loads(item["meaning_ko"]))))
            if key in keys:
                continue
            keys.add(key)
            old = previous_by_id.get(item["id"])
            group = old["group_no"] if old else next(number for number in range(1, TARGETS[level] // 100 + 1)
                                                      if counts[number] < 100)
            if not old:
                counts[group] += 1
            selected.append({**item, "group_no": group})
            added += 1
    lost = previous_by_id.keys() - {row["id"] for row in selected}
    if lost:
        raise SystemExit(f"{len(lost)} previously seeded IDs require review before updating.")
    if used_reviews != reviewed.keys():
        raise SystemExit("Reviewed source IDs missing from the pinned input")
    return selected, unresolved


def encode(values):
    return json.dumps(values, ensure_ascii=False, separators=(",", ":"))


def sql_value(value):
    return str(value) if isinstance(value, int) else "'" + value.replace("'", "''") + "'"


def seed_sql(rows, additive=False):
    groups = sorted({(row["level"], row["group_no"]) for row in rows})
    lines = ["-- Generated by scripts/vocabulary_data.py. Attribution in FE/public/vocabulary-notice.txt.",
             "INSERT INTO vocabulary_groups (level, group_no) VALUES",
             ",\n".join(f"({sql_value(level)},{group})" for level, group in groups),
             "ON CONFLICT(level, group_no) DO NOTHING;"]
    table = "id, level, word, reading, meaning_ko, part_of_speech, source, source_id, license, meaning_source, group_no"
    # Each statement must stay comfortably below D1's 100 KB statement limit.
    for offset in range(0, len(rows), 100):
        chunk = rows[offset:offset + 100]
        lines.extend(["", f"INSERT INTO vocabulary ({table}) VALUES",
                      ",\n".join("(" + ",".join(map(sql_value, row.values())) + ")" for row in chunk),
                      "ON CONFLICT(id) DO NOTHING;" if additive else """ON CONFLICT(id) DO UPDATE SET word=excluded.word, reading=excluded.reading,
  meaning_ko=excluded.meaning_ko, part_of_speech=excluded.part_of_speech, license=excluded.license,
  meaning_source=excluded.meaning_source, updated_at=CURRENT_TIMESTAMP
WHERE vocabulary.word IS NOT excluded.word OR vocabulary.reading IS NOT excluded.reading
  OR vocabulary.meaning_ko IS NOT excluded.meaning_ko OR vocabulary.part_of_speech IS NOT excluded.part_of_speech
  OR vocabulary.license IS NOT excluded.license OR vocabulary.meaning_source IS NOT excluded.meaning_source;"""])
    return "\n".join(lines) + "\n"


def migrated_database():
    db = sqlite3.connect(":memory:")
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys = ON")
    for path in sorted(MIGRATIONS.glob("*.sql")):
        if path.name < SEED.name:
            db.executescript(path.read_text(encoding="utf-8"))
    return db


def audit(paths, strict=False, directory=None):
    with migrated_database() as db:
        sql = "\n".join(path.read_text(encoding="utf-8") for path in paths)
        db.executescript(sql)
        first = [tuple(row) for row in db.execute("SELECT * FROM vocabulary ORDER BY id")]
        db.executescript(sql)
        if first != [tuple(row) for row in db.execute("SELECT * FROM vocabulary ORDER BY id")]:
            raise SystemExit("Reapplying the seed changed rows")
        rows = db.execute("SELECT * FROM vocabulary").fetchall()
        groups = db.execute("""SELECT g.level, g.group_no, g.total, COUNT(v.id) AS actual
          FROM vocabulary_groups g LEFT JOIN vocabulary v USING (level, group_no) GROUP BY g.level, g.group_no""").fetchall()
        if any(row["total"] != row["actual"] or not 1 <= row["total"] <= 100 for row in groups):
            raise SystemExit("Incorrect group totals")
        if db.execute("PRAGMA foreign_key_check").fetchone():
            raise SystemExit("Invalid foreign keys")

    source = None if directory is None else {row["id"]: row for level_rows in load_sources(directory).values() for row in level_rows}
    keys = set()
    sources = collections.Counter()
    counts = collections.Counter()
    reviewed = load_reviewed()
    for row in rows:
        meanings = json.loads(row["meaning_ko"])
        parts = json.loads(row["part_of_speech"])
        key = (row["word"], hiragana(row["reading"]), tuple(sorted(meanings)))
        if (key in keys or not KANA.fullmatch(row["reading"]) or not meanings or len(set(meanings)) != len(meanings)
            or not all(HANGUL.search(meaning) and not re.search(r"[a-zA-Z]", meaning) for meaning in meanings)
            or not parts or row["id"] != "oj-" + row["source_id"] or row["source"] != SOURCE or row["license"] != LICENSE
            or not (row["meaning_source"] in ("JLPT PASS/OpenJLPT", REVIEW_SOURCE) or row["meaning_source"].startswith(WIKTIONARY))):
            raise SystemExit(f"Invalid or duplicate data for {row['id']}")
        if row["meaning_source"] == REVIEW_SOURCE:
            if len(meanings) != 1 or (row["word"], row["reading"], meanings[0]) != reviewed.get(row["source_id"]):
                raise SystemExit(f"Reviewed meaning mismatch for {row['id']}")
        if source:
            upstream = source[row["source_id"]]
            if (row["level"], row["word"], row["reading"]) != (upstream["level"], normalize(upstream["word"]), normalize(upstream["reading"])):
                raise SystemExit(f"Upstream data mismatch for {row['id']}")
            if parts != sorted({part(code) for code in upstream.get("pos", [])} or {"other"}):
                raise SystemExit(f"Upstream part of speech mismatch for {row['id']}")
        keys.add(key)
        counts[row["level"]] += 1
        sources["한국어 위키낱말사전" if row["meaning_source"].startswith(WIKTIONARY) else row["meaning_source"]] += 1
    if SUPPLEMENT in paths and sources[REVIEW_SOURCE] != len(reviewed):
        raise SystemExit("Checked-in supplement does not cover the reviewed dictionary")
    for level, target in TARGETS.items():
        sizes = [row["total"] for row in groups if row["level"] == level]
        if counts[level] > target or len(sizes) > target // 100 or sum(size < 100 for size in sizes) > 1:
            raise SystemExit(f"Unexpected group layout for {level}")
        print(f"{level}: {counts[level]}/{target}, {len(sizes)} groups ({sizes.count(100)} full)")
    print(f"{len(rows)}/{sum(TARGETS.values())} entries; {len(groups)}/75 groups; meanings: {dict(sources)}")
    print("No missing Korean or kana, duplicate entries or broken foreign keys; seed reapplication identical.")
    if strict and counts != TARGETS:
        raise SystemExit("Target counts are incomplete.")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    fetch_command = commands.add_parser("fetch")
    fetch_command.add_argument("directory", type=Path)
    build = commands.add_parser("build")
    build.add_argument("directory", type=Path)
    build.add_argument("--output", type=Path, required=True)
    build.add_argument("--previous-seed", type=Path, default=SEED)
    build.add_argument("--delta", action="store_true", help="Emit only inserts relative to --previous-seed")
    build.add_argument("--missing", type=Path)
    audit_command = commands.add_parser("audit")
    audit_command.add_argument("--seed", type=Path, action="append", help="Seed to apply in order (repeatable)")
    audit_command.add_argument("--strict", action="store_true")
    audit_command.add_argument("--source-directory", type=Path)
    args = parser.parse_args()
    if args.command == "fetch":
        fetch(args.directory)
    elif args.command == "audit":
        audit(args.seed or [SEED, SUPPLEMENT], strict=args.strict, directory=args.source_directory)
    else:
        if args.output.resolve() in {SEED.resolve(), args.previous_seed.resolve()}:
            raise SystemExit("Choose a separate output file to preserve the previous seed.")
        with migrated_database() as db:
            db.executescript(args.previous_seed.read_text(encoding="utf-8"))
            previous = db.execute("SELECT * FROM vocabulary").fetchall()
        selected, missing = collect(args.directory, previous)
        if args.delta:
            existing = {row["id"]: row for row in previous}
            for item in selected:
                old = existing.get(item["id"])
                if old and any(old[key] != value for key, value in item.items()):
                    raise SystemExit(f"Add-only build would change existing entry {item['id']}")
            selected = [item for item in selected if item["id"] not in existing]
        if not selected:
            raise SystemExit("No entries met the source and translation checks.")
        args.output.write_text(seed_sql(selected, additive=args.delta), encoding="utf-8")
        if args.missing:
            output = io.StringIO()
            writer = csv.writer(output)
            writer.writerow(("level", "source_id", "word", "reading", "source_glosses_en"))
            writer.writerows(missing)
            args.missing.write_text(output.getvalue(), encoding="utf-8")
        paths = [args.previous_seed, args.output] if args.delta else [args.output]
        audit(paths, directory=args.directory)


if __name__ == "__main__":
    main()
