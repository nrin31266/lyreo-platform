from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

ROOT = Path(__file__).resolve().parents[2]


class AudioNamespaceInitTest(unittest.TestCase):
    def test_init_backfills_missing_or_empty_and_preserves_custom_namespace(self):
        for value in [None, '', "''", '""', '" "', 'lexicon-audio/developer-owned']:
            with self.subTest(value=value), tempfile.TemporaryDirectory() as directory:
                target = Path(directory)
                (target / 'scripts').mkdir()
                shutil.copyfile(ROOT / 'scripts/init-dev-env.sh', target / 'scripts/init-dev-env.sh')
                for owner in ['infra/docker', 'infra/keycloak', 'apps/core-service', 'apps/ai-service',
                              'apps/admin-web', 'apps/learner-web', 'apps/mobile', 'tools/data-import']:
                    (target / owner).mkdir(parents=True)
                    shutil.copyfile(ROOT / owner / '.env.example', target / owner / '.env.example')
                core = target / 'apps/core-service/.env'
                core.write_text('STORAGE_MODE=r2\nR2_SECRET_ACCESS_KEY=fixture-only\n' +
                                ('' if value is None else f'LYREO_LEXICON_AUDIO_NAMESPACE={value}\n'))
                result = subprocess.run(['bash', str(target / 'scripts/init-dev-env.sh')], capture_output=True, text=True)
                self.assertEqual(result.returncode, 0, result.stderr)
                expected = value if value == 'lexicon-audio/developer-owned' else 'lexicon-audio/runtime-v1'
                self.assertIn(f'LYREO_LEXICON_AUDIO_NAMESPACE={expected}\n', core.read_text())
                self.assertIn('R2_SECRET_ACCESS_KEY=fixture-only\n', core.read_text())
                self.assertNotIn('fixture-only', result.stdout + result.stderr)
                again = subprocess.run(['bash', str(target / 'scripts/init-dev-env.sh')], capture_output=True, text=True)
                self.assertEqual(again.returncode, 0)
                self.assertEqual(core.read_text().count('LYREO_LEXICON_AUDIO_NAMESPACE='), 1)
