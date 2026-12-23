"""packaged_traveler_expect.py, its fixture and model_stand_in.py, checked without the app."""
import copy
import http.client
import json
import socket
import time
import unittest

from model_stand_in import COUNTS, StandIn, reply
import packaged_traveler_expect as expect
import packaged_traveler_windows as windows
import packaged_work_expect as work

WHO = "crew-" + "0123456789abcdef" * 2
ORDER = ["create", "note", "remember", "allow ollama", "allow local_model", "allow local_worker", "ask", "answer", "queue", "dispatch",
         "finish", "queue again", "approve", "take back", "ask again", "answer again"]


def app(effect, before):
    """What an app would have on disk after `effect`, with new times and random numbers where the rule reads them."""
    found = copy.deepcopy(work.EMPTY if before is None else before)
    now, stamp = time.time(), time.strftime("%Y-%m-%dT%H:%M:%S", time.gmtime())
    if effect == "create":
        found["custom_crew"] = {"version": 1, "members": [{"id": WHO, "name": "anything"}]}
    elif effect == "remember":
        found["crew_memory"] = {WHO: [{"at": stamp}]}
    elif effect.startswith("allow "):
        policy = found["agent_policy"]
        policy.setdefault("audit", []).append({"utc": stamp})
        policy.setdefault("rules", {}).setdefault(WHO, {})["worker_epoch"] = f"{len(policy['audit']):032x}"
    elif effect == "approve":
        found["worker_handoff"] = {"at": now, "expires": now + 600}
    elif effect not in ("note", "take back"):
        if effect not in ("queue", "queue again"):
            found["model_usage"].setdefault("days", {}).setdefault(stamp[:10], {})["changed"] = effect
        if effect.startswith("answer"):
            found["crew_chat"].setdefault(WHO, []).append({"at": stamp})
        elif not effect.startswith("ask"):
            found["workbench"].setdefault("events", []).append({"time": stamp})
    return found


def go(*effects, profile=None, change=None):
    for effect in effects:
        found = app(effect, profile)
        if change and effect == effects[-1]:
            change(found)
        profile = expect.after(effect, profile, found, time.time() - 5)
    return profile


def upto(effect):
    return go(*ORDER[:ORDER.index(effect)])


class Fixture(unittest.TestCase):
    def steps(self):
        return [step for part in ("first", "restart") for step in expect.FIXTURE[part]]

    def test_its_savings_are_the_journey_in_order(self):
        self.assertEqual([step["saves"] for step in self.steps() if "saves" in step], ORDER)
        self.assertEqual([step["saves"] for step in expect.FIXTURE["restart"] if "saves" in step], ORDER[13:])

    def test_every_answer_is_waited_for_without_a_key(self):
        self.assertEqual([step["saves"] for step in self.steps() if "wait" in step], list(expect.ANSWERS))
        self.assertTrue(all("key" not in step for step in self.steps() if "wait" in step))

    def test_every_key_is_one_both_rehearsals_can_send(self):
        for step in self.steps():
            if "wait" in step:
                continue
            self.assertIn(step["key"], ("F6", "Tab", "shift+Tab", "Return", "Down", "space", "ctrl+m", "type"), step["name"])
            self.assertEqual(len(windows.Quarters.presses(expect, step)), step["times"], step["name"])
            self.assertGreaterEqual(step["times"], 1, step["name"])

    def test_the_typed_words_are_the_rules_words(self):
        typed = [step["text"] for step in self.steps() if step.get("key") == "type"]
        self.assertEqual(typed, [expect.NAME, *expect.NOTE, expect.MODEL, expect.CHATS[0], expect.TITLES[0], expect.MODEL, expect.PROMPTS[1],
                                 expect.TITLES[1], expect.MODEL, expect.PROMPTS[2], expect.MODEL, expect.CHATS[1]])

    def test_no_step_names_the_travelers_identity(self):
        for step in self.steps():
            self.assertNotRegex(step["focus"], r"[0-9a-f]{8}", step["name"])


class Rule(unittest.TestCase):
    def test_the_whole_journey_and_what_it_leaves(self):
        end = go(*ORDER)
        model = StandIn()
        model.posts = list(expect.POSTS)
        self.assertEqual(expect.told(end, model)["requests"], 3)
        for posts in (expect.POSTS[:2], expect.POSTS + [("/api/chat", [], expect.body(expect.PROMPTS[2]))],
                      [("/api/chat", [("Authorization", "Bearer x")], post[2]) for post in expect.POSTS]):
            model.posts = posts
            with self.assertRaises(AssertionError):
                expect.told(end, model)

    def test_nothing_is_asked_without_its_permission(self):
        bare = go("create", "note", "remember")
        for effect in ("ask", "queue"):
            with self.assertRaises((AssertionError, KeyError)):
                expect.after(effect, bare, app(effect, bare), time.time() - 5)

    def test_a_kept_worker_number_and_a_misshapen_one_are_refused(self):
        before = upto("allow local_worker")
        old = before["agent_policy"]["rules"][WHO]["worker_epoch"]
        for number in (old, "", "g" * 32):
            with self.assertRaises(AssertionError):
                go("allow local_worker", profile=before, change=lambda found: found["agent_policy"]["rules"][WHO].update(worker_epoch=number))

    def test_an_approval_is_signed_over_the_travelers_number_and_lasts_ten_minutes(self):
        before = upto("approve")
        other = copy.deepcopy(before)
        other["agent_policy"]["rules"][WHO]["worker_epoch"] = "f" * 32
        proofs = {go("approve", profile=profile)["worker_handoff"]["request_proof"] for profile in (before, other)}
        self.assertEqual(len(proofs), 2)
        with self.assertRaises(AssertionError):
            go("approve", profile=before, change=lambda found: found["worker_handoff"].update(expires=found["worker_handoff"]["at"] + 6000))

    def test_a_true_saved_as_a_number_is_refused(self):
        before = upto("allow ollama")
        saved = go("allow ollama", profile=before)
        saved["agent_policy"]["audit"][0]["enabled"] = 1
        with self.assertRaises(AssertionError):
            expect.after("allow ollama", before, saved, time.time() - 5)

    def test_an_uncounted_answer_is_told(self):
        before = upto("answer")
        with self.assertRaisesRegex(AssertionError, "not counted once"):
            go("answer", profile=before, change=lambda found: found["model_usage"].update(copy.deepcopy(before["model_usage"])))

    def test_an_answer_is_over_only_once_it_is_saved(self):
        for effect in ("answer", "finish"):
            before = upto(effect)
            counted = copy.deepcopy(before)
            counted["model_usage"]["days"] = {}
            self.assertFalse(expect.answered(before, counted), effect)
            self.assertTrue(expect.answered(before, go(effect, profile=before)), effect)

    def test_no_request_names_the_traveler_or_what_is_theirs(self):
        for _path, _key, body in expect.POSTS:
            for word in (expect.NAME, "crew-", *expect.NOTE, *expect.TITLES):
                self.assertNotIn(word.encode(), body)


class Stand(unittest.TestCase):
    def setUp(self):
        with socket.socket() as free:
            free.bind(("127.0.0.1", 0))
            self.address = free.getsockname()

    def ask(self, connection, prompt, **more):
        body = expect.body(prompt)
        connection.putrequest("POST", "/api/chat", skip_accept_encoding=True)
        for name, value in {"Content-Type": "application/json", "Accept": "application/json", "User-Agent": "GodotEngine/4.8", "Content-Length": len(body), **more}.items():
            connection.putheader(name, value)
        connection.endheaders(body)

    def test_it_answers_what_the_app_accepts_and_keeps_what_it_was_sent(self):
        with StandIn(address=self.address) as model:
            connection = http.client.HTTPConnection(*self.address, timeout=10)
            self.ask(connection, "hello")
            said = json.loads(connection.getresponse().read())
            connection.close()
        self.assertEqual((said["done"], said["message"]), (True, {"role": "assistant", "content": reply("hello")}))
        self.assertEqual((said["prompt_eval_count"], said["eval_count"]), (COUNTS["input"], COUNTS["output"]))
        self.assertEqual(model.posts, expect.POSTS[:1])

    def test_it_keeps_a_strange_header_and_every_other_method(self):
        with StandIn(address=self.address) as model:
            connection = http.client.HTTPConnection(*self.address, timeout=10)
            self.ask(connection, "hello", Traveler="rowan")
            connection.getresponse().read()
            for method in ("GET", "HEAD", "PUT", "DELETE", "PATCH", "OPTIONS"):
                connection = http.client.HTTPConnection(*self.address, timeout=10)
                connection.request(method, "/rowan")
                connection.getresponse().read()
                connection.close()
        self.assertEqual([post[1] for post in model.posts], [[("Traveler", "rowan")]])
        self.assertEqual(model.others, [(method, "/rowan") for method in ("GET", "HEAD", "PUT", "DELETE", "PATCH", "OPTIONS")])

    def test_a_held_answer_comes_only_when_it_is_let_go(self):
        with StandIn(hold=True, address=self.address) as model:
            connection = http.client.HTTPConnection(*self.address, timeout=0.5)
            self.ask(connection, "hello")
            with self.assertRaises(TimeoutError):
                connection.getresponse()
            self.assertEqual(len(model.posts), 1)
            connection.close()
            model.answer()
            model.answer()
            connection = http.client.HTTPConnection(*self.address, timeout=10)
            self.ask(connection, "again")
            self.assertEqual(connection.getresponse().status, 200)
            connection.close()

    def test_it_does_not_start_where_something_answers(self):
        with StandIn(address=self.address):
            with self.assertRaises(SystemExit):
                StandIn(address=self.address).__enter__()


if __name__ == "__main__":
    unittest.main()
