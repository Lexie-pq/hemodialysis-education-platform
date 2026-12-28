import json
import sqlite3
from unittest.mock import patch

import pytest
from fastapi import HTTPException

from backend.app.main import contextual, prior_turns


def test_followup_scope_and_window():
    db = sqlite3.connect(":memory:")
    db.row_factory = sqlite3.Row
    db.execute("CREATE TABLE answers(id INTEGER PRIMARY KEY, owner TEXT, original TEXT)")
    for i in range(1, 8):
        item = {"question": f"turn{i}", "parent_id": i - 1, "answer": {"conclusion": "draft"}}
        db.execute("INSERT INTO answers VALUES(?,?,?)", (i, "a", json.dumps(item)))
    with patch("backend.app.main.record", side_effect=lambda db, row, nested: json.loads(row["original"])):
        turns = prior_turns(db, "a", 7)
        assert [t["id"] for t in turns] == [3, 4, 5, 6, 7]
        query = contextual("follow", turns)
        assert "turn7" in query and "draft" not in query and query.endswith("follow")
        assert contextual("new", []) == "new"
        with pytest.raises(HTTPException) as err:
            prior_turns(db, "b", 7)
        assert err.value.status_code == 404
    db.close()
