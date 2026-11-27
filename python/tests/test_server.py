import http.client
import json
import tempfile
import threading
import unittest
from pathlib import Path

from agent_canvas_service.server import create_server


class ServiceTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name) / "project"
        self.root.mkdir()
        (self.root / "main.py").write_text("print('hello')\n", encoding="utf-8")
        self.server = create_server("127.0.0.1", 0, roots=(self.root,), token="test-token")
        self.thread = threading.Thread(target=self.server.serve_forever, daemon=True)
        self.thread.start()
        self.port = self.server.server_port

    def tearDown(self):
        self.server.shutdown()
        self.server.server_close()
        self.thread.join(timeout=5)
        self.temp.cleanup()

    def request(self, method, path, body=None, token="test-token", origin=None):
        connection = http.client.HTTPConnection("127.0.0.1", self.port, timeout=5)
        headers = {}
        if token:
            headers["Authorization"] = f"Bearer {token}"
        if body is not None:
            headers["Content-Type"] = "application/json"
        if origin:
            headers["Origin"] = origin
        connection.request(method, path, body=json.dumps(body) if body is not None else None, headers=headers)
        response = connection.getresponse()
        payload = response.read()
        connection.close()
        return response.status, dict(response.getheaders()), payload

    def test_health_requires_token(self):
        status, _, _ = self.request("GET", "/health", token=None)
        self.assertEqual(status, 401)
        status, _, body = self.request("GET", "/health")
        self.assertEqual(status, 200)
        self.assertEqual(json.loads(body)["status"], "ok")

    def test_analyze_returns_project_summary(self):
        status, _, body = self.request("POST", "/v1/projects/analyze", {"path": str(self.root)})
        self.assertEqual(status, 200)
        payload = json.loads(body)
        self.assertEqual(payload["name"], "project")
        self.assertGreaterEqual(payload["file_count"], 1)
        self.assertIn("Python", {item["name"] for item in payload["languages"]})

    def test_rejects_path_outside_roots(self):
        status, _, body = self.request(
            "POST", "/v1/projects/analyze", {"path": "/etc"}
        )
        self.assertEqual(status, 403)
        self.assertEqual(json.loads(body)["error"], "workspace_rejected")

    def test_cors_preflight_for_canvas_origin(self):
        status, headers, _ = self.request(
            "OPTIONS", "/v1/projects/analyze", origin="https://localhost", token=None
        )
        self.assertEqual(status, 204)
        self.assertEqual(headers["Access-Control-Allow-Origin"], "https://localhost")

    def test_search_is_scoped(self):
        status, _, body = self.request(
            "POST", "/v1/projects/search", {"path": str(self.root), "query": "hello"}
        )
        self.assertEqual(status, 200)
        matches = json.loads(body)["matches"]
        self.assertEqual(matches[0]["path"], "main.py")

    def test_invalid_depth_is_a_client_error(self):
        status, _, body = self.request(
            "GET", f"/v1/projects/tree?path={self.root}&depth=nope"
        )
        self.assertEqual(status, 400)
        self.assertEqual(json.loads(body)["error"], "invalid_depth")


if __name__ == "__main__":
    unittest.main()
