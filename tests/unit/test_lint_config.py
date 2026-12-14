from pathlib import Path


def test_claude_worktrees_are_excluded_from_eslint() -> None:
    config = Path(__file__).parents[2] / "eslint.config.js"

    assert '"**/.claude/worktrees/**"' in config.read_text()
