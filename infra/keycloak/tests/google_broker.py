"""Disposable Keycloak integration test. Only connect to loopback, never follow Google redirects."""

from html.parser import HTMLParser
from http.client import HTTPConnection
from http.cookies import SimpleCookie
import os
from pathlib import Path
import secrets
import subprocess
import unittest
from urllib.parse import parse_qs, urlencode, urljoin, urlsplit


ROOT = Path(__file__).resolve().parents[1]
IMAGE = "quay.io/keycloak/keycloak:26.7.3"


class LoginForm(HTMLParser):
    google_href = None

    def handle_starttag(self, tag, attributes):
        attrs = dict(attributes)
        if tag == "a" and attrs.get("id") == "social-google":
            self.google_href = attrs["href"]


class GoogleBrokerTest(unittest.TestCase):
    def test_partial_credentials_fail_closed_before_contacting_keycloak(self):
        """A half-configured broker must fail before waiting for or mutating Keycloak."""
        client = "client-id-without-secret"
        result = subprocess.run(
            [ROOT / "scripts/bootstrap-keycloak.sh", "--google-only"],
            env={
                **os.environ,
                "KEYCLOAK_GOOGLE_CLIENT_ID": client,
                "KEYCLOAK_GOOGLE_CLIENT_SECRET": "",
            },
            capture_output=True,
            text=True,
        )

        self.assertEqual(result.returncode, 2)
        self.assertIn("configure both Google client ID and secret", result.stderr)
        self.assertNotIn(client, result.stdout + result.stderr)

    def test_hosted_login_redirect(self):
        admin_password = secrets.token_hex(32)
        container = subprocess.check_output([
            "docker", "run", "--pull=never", "-d", "-p", "127.0.0.1::8080",
            "-v", f"{ROOT / 'import'}:/opt/keycloak/data/import:ro",
            "-e", "KC_BOOTSTRAP_ADMIN_USERNAME=admin", "-e", "KC_BOOTSTRAP_ADMIN_PASSWORD",
            IMAGE, "start-dev", "--import-realm",
        ], env={**os.environ, "KC_BOOTSTRAP_ADMIN_PASSWORD": admin_password}, text=True).strip()
        self.addCleanup(subprocess.run, ["docker", "rm", "-fv", container], check=True, stdout=subprocess.DEVNULL)
        port = int(subprocess.check_output(["docker", "port", container, "8080/tcp"]).split(b":")[-1])
        base = f"http://localhost:{port}"
        issuer = f"{base}/realms/lyreo"
        client = secrets.token_hex(24) + ".apps.googleusercontent.com"
        secret = secrets.token_urlsafe()
        env = {
            **os.environ, "KEYCLOAK_URL": base, "KEYCLOAK_CONTAINER": container,
            "KEYCLOAK_ADMIN": "admin", "KEYCLOAK_ADMIN_PASSWORD": admin_password, "KEYCLOAK_REALM": "lyreo",
            "KEYCLOAK_GOOGLE_CLIENT_ID": client, "KEYCLOAK_GOOGLE_CLIENT_SECRET": secret,
        }
        for _ in range(2):  # Create, then reconcile the same provider.
            result = subprocess.run([ROOT / "scripts/bootstrap-keycloak.sh", "--google-only"],
                                    env=env, check=True, capture_output=True, text=True)
            self.assertTrue(all(value not in result.stdout + result.stderr for value in (secret, client)))

        # HTTPConnection never follows redirects and has a fixed loopback destination.
        connection = HTTPConnection("127.0.0.1", port, timeout=15)
        self.addCleanup(connection.close)
        headers = {"Host": f"localhost:{port}"}
        query = urlencode({
            "client_id": "lyreo-learner-web", "response_type": "code", "scope": "openid",
            "redirect_uri": "http://localhost:5174/auth/callback", "state": secrets.token_urlsafe(),
            "code_challenge_method": "S256", "code_challenge": secrets.token_urlsafe(32),
        })
        connection.request("GET", "/realms/lyreo/protocol/openid-connect/auth?" + query, headers=headers)
        response = connection.getresponse()
        self.assertEqual(response.status, 200)
        form = LoginForm()
        form.feed(response.read().decode())
        self.assertIsNotNone(form.google_href)
        broker = urlsplit(urljoin(base, form.google_href))
        self.assertEqual(broker.netloc, headers["Host"])
        self.assertEqual(broker.path, "/realms/lyreo/broker/google/login")
        cookies = SimpleCookie()
        for cookie in response.headers.get_all("Set-Cookie"):
            cookies.load(cookie)
        headers["Cookie"] = "; ".join(f"{key}={c.value}" for key, c in cookies.items())
        connection.request("GET", broker.path + "?" + broker.query, headers=headers)
        redirect = connection.getresponse()
        self.assertIn(redirect.status, (302, 303))
        target = redirect.headers["Location"]
        self.assertFalse(secret in target)
        destination = urlsplit(target)
        self.assertEqual(destination.scheme, "https")
        self.assertEqual(destination.netloc, "accounts.google.com")
        self.assertEqual(destination.path, "/o/oauth2/v2/auth")
        params = parse_qs(destination.query)
        self.assertEqual(params["client_id"], [client])
        self.assertEqual(params["redirect_uri"], [issuer + "/broker/google/endpoint"])
        self.assertEqual(params["response_type"], ["code"])
        self.assertEqual(set(params["scope"][0].split()), {"openid", "email", "profile"})
        self.assertTrue(params["state"][0])


if __name__ == "__main__":
    unittest.main()
