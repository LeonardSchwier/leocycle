import sys

from leocycle.config import default_web_dir


def test_a_bundled_backend_serves_the_web_app_it_was_packed_with(monkeypatch, tmp_path):
    monkeypatch.delenv("LEOCYCLE_WEB_DIR", raising=False)
    monkeypatch.setattr(sys, "_MEIPASS", str(tmp_path), raising=False)
    assert default_web_dir() == tmp_path / "web"
