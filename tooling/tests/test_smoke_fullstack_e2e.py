import unittest

from tools.research.smoke_fullstack_e2e import shadowing_result_checks


def scored_view(**changes):
    return {
        "status": "SUCCEEDED",
        "result": {"outcome": "SCORED", "scores": {"overall": 85.3}, "words": [{"word": "hello"}]},
        **changes,
    }


class ShadowingSmokeResultTests(unittest.TestCase):
    def test_live_needs_scored_terminal_result(self):
        self.assertTrue(shadowing_result_checks("live", 200, scored_view())[0])
        for state in ("PENDING", "RUNNING", "FAILED", "CANCELLED"):
            with self.subTest(state=state):
                self.assertFalse(shadowing_result_checks("live", 200, scored_view(status=state))[0])

    def test_live_rejects_missing_or_malformed_scoring(self):
        for result in (None, "SCORED", {"outcome": "SCORED"}):
            with self.subTest(result=result):
                self.assertFalse(shadowing_result_checks("live", 200, scored_view(result=result))[0])
        for score, words in ((True, [{"word": "hello"}]), (101, [{"word": "hello"}]), (75, [])):
            with self.subTest(score=score, words=words):
                result = {"outcome": "SCORED", "scores": {"overall": score}, "words": words}
                self.assertFalse(shadowing_result_checks("live", 200, scored_view(result=result))[0])

    def test_unavailable_owner_view_does_not_count_as_sanitized(self):
        for status, view in ((None, {}), (404, {}), (200, {})):
            passed, details = shadowing_result_checks("mock", status, view)
            self.assertFalse(passed)
            self.assertIsNone(details["provider_raw_absent"])

    def test_both_modes_require_sanitization_but_only_live_requires_a_score(self):
        self.assertTrue(shadowing_result_checks("mock", 200, {"status": "RUNNING"})[0])
        leaked = scored_view(metadata={"providerRaw": {"internal": "value"}})
        for mode in ("live", "mock"):
            self.assertFalse(shadowing_result_checks(mode, 200, leaked)[0])
