import json
from pathlib import Path

SEED = Path(__file__).resolve().parents[2] / "seed"


def load(name):
    return json.loads((SEED / name).read_text(encoding="utf-8"))


def test_staff_seed():
    staff = load("staff.json")
    assert len(staff) == 16
    assert all({"name", "designation", "group"} <= set(s) for s in staff)


def test_sample_rows_reference_known_staff():
    names = {s["name"] for s in load("staff.json")}
    rows = load("sample_duty_arrangements.json")
    assert rows
    assert all(r["name"] in names for r in rows)
    assert all(r["kind"] in {"leave", "cover", "roster", "cancelled"} for r in rows)
