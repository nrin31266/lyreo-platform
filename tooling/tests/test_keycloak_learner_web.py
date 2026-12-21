import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest

KEYCLOAK = Path(__file__).resolve().parents[2] / "infra/keycloak"
REALM = json.loads((KEYCLOAK / "import/lyreo-realm.json").read_text())
CLIENT = next(c for c in REALM["clients"] if c["clientId"] == "lyreo-learner-web")


class LearnerWebClientTest(unittest.TestCase):
    def test_browser_flows_and_core_audience(self):
        self.assertTrue(REALM["registrationAllowed"])
        self.assertIn("LEARNER", REALM["defaultRoles"])
        self.assertNotIn("ADMIN", REALM["defaultRoles"])
        self.assertTrue(CLIENT["publicClient"])
        self.assertTrue(CLIENT["standardFlowEnabled"])
        self.assertNotIn("secret", CLIENT)
        for key in ["directAccessGrantsEnabled", "implicitFlowEnabled", "serviceAccountsEnabled"]:
            self.assertFalse(CLIENT[key])
        self.assertEqual(CLIENT["attributes"]["pkce.code.challenge.method"], "S256")
        origins = {"http://localhost:5174", "http://localhost:4174"}
        self.assertEqual(set(CLIENT["webOrigins"]), origins)
        self.assertEqual(set(CLIENT["redirectUris"]), {o + "/auth/callback" for o in origins})
        self.assertEqual(set(CLIENT["attributes"]["post.logout.redirect.uris"].split("##")),
                         {o + "/auth/logout" for o in origins})
        mapper, = CLIENT["protocolMappers"]
        self.assertEqual(mapper["protocolMapper"], "oidc-audience-mapper")
        self.assertEqual(mapper["config"]["included.client.audience"], "lyreo-core-service")
        self.assertEqual(mapper["config"]["access.token.claim"], "true")
        self.assertEqual(mapper["config"]["id.token.claim"], "false")

    def test_targeted_bootstrap_only_writes_the_learner_web_client(self):
        for uuid, command in [("", "create clients"), ("existing", "update clients/existing")]:
            with self.subTest(command=command), tempfile.TemporaryDirectory() as directory:
                work = Path(directory)
                docker = work / "docker"
                docker.write_text("""#!/usr/bin/env bash
case "$*" in
  *"config credentials "*) ;;
  *"get clients -r lyreo -q clientId=lyreo-learner-web "*) echo "$UUID" ;;
  *"$EXPECTED -r lyreo -f -") cat >> payload.json ;;
  *) exit 1 ;;
esac
""")
                docker.chmod(0o755)
                (work / "curl").symlink_to("/bin/true")
                subprocess.run(
                    [KEYCLOAK / "scripts/bootstrap-keycloak.sh", "--learner-web-only"],
                    cwd=work,
                    env={"PATH": f"{directory}:{os.defpath}", "UUID": uuid,
                         "EXPECTED": command, "KEYCLOAK_ADMIN_PASSWORD": "fixture"},
                    check=True,
                    capture_output=True,
                )
                self.assertEqual(json.loads((work / "payload.json").read_text()), CLIENT)


class GoogleBootstrapTest(unittest.TestCase):
    def test_optional_and_incomplete_config_do_not_contact_keycloak(self):
        for client, secret, status in [("", "", 0), ("test", "", 2), ("", "test", 2), (" ", "test", 2)]:
            with self.subTest(client=client, secret=secret):
                result = subprocess.run(
                    [KEYCLOAK / "scripts/bootstrap-keycloak.sh", "--google-only"],
                    env={"PATH": os.defpath, "KEYCLOAK_GOOGLE_CLIENT_ID": client,
                         "KEYCLOAK_GOOGLE_CLIENT_SECRET": secret},
                    capture_output=True, text=True, timeout=3,
                )
                self.assertEqual(result.returncode, status)
                self.assertNotIn("test", result.stdout + result.stderr)

    def test_google_credentials_only_on_stdin_and_safe_account_linking(self):
        with tempfile.TemporaryDirectory() as directory:
            work = Path(directory)
            docker = work / "docker"
            docker.write_text("""#!/usr/bin/env bash
echo "$*" >> argv
case "$*" in
  *"config credentials "*) ;;
  *"get identity-provider/instances "*) echo '[]' ;;
  *"create identity-provider/instances -r lyreo -f -") cat > provider.json ;;
  *) exit 1 ;;
esac
""")
            docker.chmod(0o755)
            (work / "curl").symlink_to("/bin/true")
            result = subprocess.run(
                [KEYCLOAK / "scripts/bootstrap-keycloak.sh", "--google-only"],
                cwd=work,
                env={"PATH": f"{directory}:{os.defpath}", "KEYCLOAK_ADMIN_PASSWORD": "fixture",
                     "KEYCLOAK_GOOGLE_CLIENT_ID": "dummy-id", "KEYCLOAK_GOOGLE_CLIENT_SECRET": "dummy-secret"},
                check=True, text=True, capture_output=True,
            )
            self.assertNotIn("dummy-", (work / "argv").read_text() + result.stdout + result.stderr)
            provider = json.loads((work / "provider.json").read_text())
            self.assertEqual(provider["providerId"], "google")
            self.assertEqual(provider["config"]["clientId"], "dummy-id")
            self.assertEqual(provider["config"]["clientSecret"], "dummy-secret")
            self.assertEqual(provider["firstBrokerLoginFlowAlias"], "first broker login")
            self.assertFalse(provider["trustEmail"])
            self.assertFalse(provider["storeToken"])
            self.assertFalse(provider["addReadTokenRoleOnCreate"])
