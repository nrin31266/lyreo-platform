"""Run the learner browser suite against disposable loopback-only services."""

import argparse
import base64
import hashlib
from http.client import HTTPConnection
import json
import math
import os
from pathlib import Path
import secrets
import shutil
import signal
import socket
import struct
import subprocess
import sys
import tempfile
import time
from urllib.request import urlopen
from uuid import UUID
import wave
import xml.etree.ElementTree as ET

APP = Path(__file__).resolve().parents[1]
ROOT = APP.parents[1]
CORE = 'http://127.0.0.1:18080'
KEYCLOAK = 'http://localhost:18081'
ISSUER = KEYCLOAK + '/realms/lyreo'


def classpath():
    # shortcut: use the verified reactor until Core has a packaged executable jar.
    target = ROOT / 'apps/core-service/target'
    report = next(target.glob('failsafe-reports/TEST-*.xml'), None)
    if report is None:
        raise SystemExit('Run make verify-java first.')
    paths = ET.parse(report).find('.//property[@name="java.class.path"]').get('value')
    runtime = []
    for path in paths.split(os.pathsep):
        if path.endswith('test-classes') or any(part in path for part in (
            'spring-boot-test', '/junit', '/testcontainers/', '/assertj/', '/mockito/', '/jacoco/',
        )):
            continue
        artifact = Path(path)
        if artifact.parent.name == 'target' and artifact.suffix == '.jar':
            artifact = artifact.parent / 'classes'
        if not artifact.exists():
            raise SystemExit('Stale Core classpath. Run make verify-java again.')
        runtime.append(str(artifact))
    if str(target / 'classes') not in runtime:
        raise SystemExit('Core classpath belongs to another checkout. Run make verify-java.')
    return os.pathsep.join(runtime)


def api(path, body=None, token=None, method=None, expected=200):
    headers = {'Content-Type': 'application/json'}
    if token:
        headers['Authorization'] = 'Bearer ' + token
    # Never follow a redirect with fixture credentials.
    client = HTTPConnection('127.0.0.1', 18080, timeout=25)
    try:
        client.request(method or ('POST' if body else 'GET'), '/api/v1/' + path,
                       json.dumps(body) if body else None, headers)
        response = client.getresponse()
        if response.status != expected:
            raise SystemExit(f'Fixture {path} expected HTTP {expected}, got {response.status}')
        return json.loads(response.read() or b'{}')
    finally:
        client.close()


def seed_audio(project, base, storage):
    lesson = '80000000-0000-4000-8000-000000000005'
    key = 'qa-clip.wav'
    # A canonical audio file is already trimmed. Only the source timestamps are absolute.
    with wave.open(str(storage / key), 'wb') as clip:
        clip.setparams((1, 2, 16000, 0, 'NONE', 'not compressed'))
        clip.writeframes(b''.join(
            struct.pack('<h', round(3000 * math.sin(math.tau * 440 * frame / 16000)))
            for frame in range(1200 * 16, 5200 * 16)
        ))
    sql = f"""
        INSERT INTO lesson(id, title, source_type, canonical_audio_object_key, status)
        VALUES ('{lesson}', 'Local audio fixture', 'AUDIO', '{key}', 'PUBLISHED');
        INSERT INTO lesson_authoring(lesson_id, source_start_ms, source_end_ms, approved_revision, published_at)
        VALUES ('{lesson}', 1200, 5200, 0, now());
        UPDATE lesson_metadata SET visible=true WHERE lesson_id='{lesson}';
    """
    subprocess.run(['docker', 'exec', project + '-postgres', 'psql', '-U', 'lyreo_qa',
                    '-d', 'lyreo_qa', '-v', 'ON_ERROR_STOP=1', '-c', sql], env=base, check=True)


def seed_lexicon(project, base, storage):
    audio = (storage / 'qa-clip.wav').read_bytes()
    subprocess.run(['docker', 'exec', '-i', project + '-postgres', 'psql', '-U', 'lyreo_qa', '-d', 'lyreo_qa',
                    '-v', 'ON_ERROR_STOP=1', '-v', 'sha=' + hashlib.sha256(audio).hexdigest(),
                    '-v', f'bytes={len(audio)}'], input=(APP / 'scripts/lexicon.sql').read_bytes(), env=base, check=True)


def fill_card_quota(project, base, learner_id):
    sql = f"""
        INSERT INTO vocabulary_card(id, learner_id, term, dedup_key, next_review_at)
        SELECT gen_random_uuid(), '{UUID(learner_id)}', 'QA term ' || n, 'qa:' || n, now()
        FROM entitlement_quota_policy, LATERAL generate_series(1, max_amount) n
        WHERE feature_key='vocabulary.saved-cards' AND tier='FREE';
    """
    subprocess.run(['docker', 'exec', project + '-postgres', 'psql', '-U', 'lyreo_qa',
                    '-d', 'lyreo_qa', '-v', 'ON_ERROR_STOP=1', '-c', sql], env=base, check=True)


def decode(cp, recording):
    if not recording.is_file() or recording.is_symlink():
        raise SystemExit('Missing synthetic browser recording. Expected a regular mic.webm file.')
    subprocess.run(['java', '-cp', cp, APP / 'scripts/DecodeRecording.java', recording], check=True)


def seed(project, base):
    # A public, terminal snapshot exercises SSE without an authoring job or provider call.
    fixture = '80000000-0000-4000-8000-000000000004'
    subprocess.run(['docker', 'exec', project + '-postgres', 'psql', '-U', 'lyreo_qa',
                    '-d', 'lyreo_qa', '-v', 'ON_ERROR_STOP=1', '-c',
                    f"INSERT INTO lesson(id,title,source_type,status) VALUES ('{fixture}','Local stream fixture','TEXT','PUBLISHED'); "
                    f"UPDATE lesson_metadata SET visible=true WHERE lesson_id='{fixture}';"], env=base, check=True)

    password = 'Qa1' + secrets.token_hex(20)
    users = {
        'LEARNER_QA_EMAIL': 'web-ready@example.test',
        'LEARNER_QA_DICT_EMAIL': 'web-dictionary@example.test',
        'LEARNER_QA_QUOTA_EMAIL': 'web-quota@example.test',
        'LEARNER_QA_SECOND_EMAIL': 'web-second@example.test',
        'LEARNER_QA_LOCKED_EMAIL': 'web-locked@example.test',
        'LEARNER_QA_WRONG_EMAIL': 'web-wrong@example.test',
    }
    admin = ['docker', 'exec', project + '-keycloak', '/opt/keycloak/bin/kcadm.sh']
    for key, email in users.items():
        tokens = api('auth/register', dict(email=email, password=password, displayName='QA Learner'), expected=201)
        token = tokens['accessToken']
        me = api('me', token=token)
        profile = api('learner/profile', token=token)
        if profile['userId'] != me['id'] or profile['onboarded']:
            raise SystemExit('Expected one new learner identity')
        if key == 'LEARNER_QA_LOCKED_EMAIL':
            # The IdP still accepts sign-in while Core blocks access pending synchronization.
            sql = f"UPDATE app_user SET account_locked=true, account_sync_pending=true WHERE id='{UUID(me['id'])}'"
            subprocess.run(['docker', 'exec', project + '-postgres', 'psql', '-U', 'lyreo_qa',
                            '-d', 'lyreo_qa', '-c', sql], env=base, check=True)
        elif key == 'LEARNER_QA_WRONG_EMAIL':
            # Remove the composite granting LEARNER, retaining offline access for Mobile login.
            user = ['-r', 'lyreo', '--uid', me['subject']]
            subprocess.run([*admin, 'remove-roles', *user, '--rolename', 'default-roles-lyreo',
                            '--rolename', 'LEARNER'], env=base, check=True)
            subprocess.run([*admin, 'add-roles', *user, '--rolename', 'ADMIN',
                            '--rolename', 'offline_access'], env=base, check=True)
        else:
            api('learner/onboarding', dict(goal='WORK', currentLevel='B1', dailyMinutes=20), token, 'PUT')
            if key == 'LEARNER_QA_EMAIL':
                subprocess.run(['docker', 'exec', '-i', project + '-postgres', 'psql', '-U', 'lyreo_qa',
                                '-d', 'lyreo_qa', '-v', 'ON_ERROR_STOP=1', '-v', f"learner={UUID(me['id'])}"],
                               input=(APP / 'scripts/lessons.sql').read_bytes(), env=base, check=True)
            if key == 'LEARNER_QA_QUOTA_EMAIL':
                fill_card_quota(project, base, me['id'])
        api('auth/logout', {'refreshToken': tokens['refreshToken']}, expected=204)

    for key, reason in [('LEARNER_QA_LOCKED_EMAIL', 'ACCOUNT_LOCKED'),
                        ('LEARNER_QA_WRONG_EMAIL', 'LEARNER_ROLE_REQUIRED')]:
        result = api('auth/login', dict(identifier=users[key], password=password), expected=403)
        if result.get('code') != reason:
            raise SystemExit(f'Expected {reason} from Mobile login')
    return {**users, 'LEARNER_QA_PASSWORD': password}


def wait_for_core(core):
    for _ in range(100):
        if core.poll() is not None:
            raise SystemExit('Isolated Core exited during startup. Check make verify-java.')
        try:
            with urlopen(CORE + '/actuator/health', timeout=2) as response:
                if json.load(response)['status'] == 'UP':
                    return
        except OSError:
            pass
        time.sleep(1)
    raise SystemExit('Timed out waiting for isolated Core')


def run(directory, check_only):
    cp = classpath()
    project = 'lyreoqa' + secrets.token_hex(8)
    override = directory / 'override.yml'
    override.write_text(f"""services:
  postgres:
    container_name: {project}-postgres
    ports: !override ["127.0.0.1:15432:5432"]
  keycloak:
    container_name: {project}-keycloak
    ports: !override ["127.0.0.1:18081:8080"]
""")
    compose = ['docker', 'compose', '-p', project, '--env-file', os.devnull,
               '-f', str(ROOT / 'compose.dev.yml'), '-f', str(override)]
    base = {key: os.environ[key] for key in ('PATH', 'HOME')}
    infra = dict(base, POSTGRES_DB='lyreo_qa', POSTGRES_USER='lyreo_qa', POSTGRES_PASSWORD=secrets.token_hex(24),
                 KEYCLOAK_DB='lyreo_keycloak_qa', KEYCLOAK_ADMIN='qaadmin', KEYCLOAK_ADMIN_PASSWORD=secrets.token_hex(24),
                 KEYCLOAK_CONTAINER=project + '-keycloak', KEYCLOAK_URL=KEYCLOAK,
                 LYREO_CORE_CLIENT_SECRET=secrets.token_hex(24))
    config = json.loads(subprocess.check_output([*compose, 'config', '--format', 'json'], env=infra))
    if set(config['services']) != {'postgres', 'keycloak'} or any(
        service['container_name'] != project + '-' + name or len(service['ports']) != 1
        or service['ports'][0]['host_ip'] != '127.0.0.1'
        for name, service in config['services'].items()
    ) or any(volume.get('external') or not volume['name'].startswith(project + '_')
             for volume in config['volumes'].values()):
        raise SystemExit('Unsafe isolated Compose configuration')
    if not shutil.which('ffmpeg'):
        raise SystemExit('Install FFmpeg for Core recording validation.')
    if check_only:
        print('Prepared Core classpath, FFmpeg and isolated Compose configuration verified.')
        return

    qa = Path(os.environ.get('LEARNER_QA_DIR') or directory / 'qa').resolve()
    recording = qa / 'mic.webm'
    if qa.is_relative_to(ROOT) or recording.exists() or recording.is_symlink():
        raise SystemExit('Choose a fresh LEARNER_QA_DIR outside the checkout without an existing mic.webm')
    qa.mkdir(mode=0o700, parents=True, exist_ok=True)

    for port in (4174, 15432, 18080, 18081):
        for family, address in ((socket.AF_INET, '127.0.0.1'), (socket.AF_INET6, '::1')):
            if family == socket.AF_INET6 and not socket.has_ipv6:
                continue
            with socket.socket(family) as probe:
                if probe.connect_ex((address, port)) == 0:
                    raise SystemExit(f'Port {port} in use. Refusing to connect to existing services.')

    backend = dict(base, DATABASE_URL='jdbc:postgresql://127.0.0.1:15432/lyreo_qa', DATABASE_USERNAME='lyreo_qa',
                   DATABASE_PASSWORD=infra['POSTGRES_PASSWORD'], KEYCLOAK_ISSUER_URI=ISSUER,
                   KEYCLOAK_ADMIN_REALM_URL=ISSUER, KEYCLOAK_JWK_SET_URI=ISSUER + '/protocol/openid-connect/certs',
                   KEYCLOAK_ADMIN_CLIENT_SECRET=infra['LYREO_CORE_CLIENT_SECRET'],
                   MASTER_ENCRYPTION_KEY=base64.b64encode(secrets.token_bytes(32)).decode(),
                   STORAGE_MODE='local', LOCAL_STORAGE_ROOT=str(directory / 'storage'),
                   AI_SERVICE_BASE_URL='http://127.0.0.1:1', AI_SERVICE_INTERNAL_TOKEN=secrets.token_hex(24),
                   API_RATE_LIMIT_TOKENS_PER_MINUTE='600', API_AUTH_RATE_LIMIT_TOKENS_PER_MINUTE='100',
                   LYREO_JOBS_SCHEDULER_ENABLED='false',
                   SERVER_ADDRESS='127.0.0.1', SERVER_PORT='18080')
    core = None
    try:
        subprocess.run([*compose, 'up', '-d', '--wait'], env=infra, check=True)
        subprocess.run([ROOT / 'infra/keycloak/scripts/bootstrap-keycloak.sh'], env=infra, check=True)
        core = subprocess.Popen(['java', '-Xmx768m', '-cp', cp, 'com.lyreo.LyreoApplication'],
                                env=backend, cwd=directory, stdout=subprocess.DEVNULL)
        wait_for_core(core)
        frontend = dict(os.environ, VITE_CORE_ORIGIN=CORE, VITE_KEYCLOAK_ISSUER=ISSUER)
        frontend.pop('PLAYWRIGHT_BASE_URL', None)
        subprocess.run(['pnpm', 'build'], cwd=APP, env=frontend, check=True)
        seed_audio(project, base, directory / 'storage')
        seed_lexicon(project, base, directory / 'storage')
        frontend.update(LEARNER_AUTH_E2E='isolated', **seed(project, base))
        frontend['LEARNER_QA_DIR'] = str(qa)
        frontend['LEARNER_QA_PROJECT'] = project
        subprocess.run(['pnpm', 'e2e'], cwd=APP, env=frontend, check=True)
        decode(cp, recording)
    finally:
        if core and core.poll() is None:
            core.terminate()
            try:
                core.wait(timeout=30)
            except subprocess.TimeoutExpired:
                core.kill()
                core.wait()
        subprocess.run([*compose, 'down', '--volumes'], env=infra, check=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--decode', type=Path, help='Check an existing synthetic recording with Core')
    mode.add_argument('--check', action='store_true', help='Validate prerequisites without starting services')
    args = parser.parse_args()
    if args.decode:
        decode(classpath(), args.decode)
        sys.exit(0)
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(143))
    with tempfile.TemporaryDirectory(prefix='lyreo-auth-') as work:
        run(Path(work), args.check)
