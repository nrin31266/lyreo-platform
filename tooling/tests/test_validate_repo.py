from __future__ import annotations

import json
import tempfile
import unittest
from pathlib import Path

from tooling.repo_checks.backend import (
    check_business_package_topology,
    check_clean_architecture_and_boundaries,
    check_jackson2_databind,
)
from tooling.repo_checks.frontend import (
    check_i18n_parity_and_keys,
    check_mobile_dependencies,
    check_raw_colors_and_primitives,
)
from tooling.repo_checks.repository import check_env_contracts, check_lockfiles


class ValidateRepoTest(unittest.TestCase):
    def create_fixture(self, files: dict[str, str]) -> Path:
        temp_dir = tempfile.TemporaryDirectory()
        self.addCleanup(temp_dir.cleanup)
        root = Path(temp_dir.name)
        for rel_path, content in files.items():
            file_path = root / rel_path
            file_path.parent.mkdir(parents=True, exist_ok=True)
            file_path.write_text(content, encoding="utf-8")
            if rel_path.startswith("modules/"):
                module_root = root / "modules" / Path(rel_path).parts[1]
                pom = module_root / "pom.xml"
                if not pom.exists():
                    pom.write_text("<project/>\n", encoding="utf-8")
        return root

    def test_missing_required_lockfile_fails(self) -> None:
        """Missing required lockfiles must produce explicit validation errors."""
        root = self.create_fixture({
            "pnpm-lock.yaml": "lockfileVersion: '9.0'\nimporters:\n  apps/admin-web:\n  apps/mobile:\n  packages/i18n:\n",
            "apps/ai-service/pyproject.toml": "[project]\nname = \"ai-service\"\n",
            "tools/data-import/pyproject.toml": "[project]\nname = \"data-import\"\n",
        })
        errors: list[str] = []
        check_lockfiles(root, errors)

        self.assertTrue(any("missing required lockfile: apps/ai-service/uv.lock" in err for err in errors))
        self.assertTrue(any("missing required lockfile: tools/data-import/uv.lock" in err for err in errors))

    def test_legacy_jackson2_production_import_fails(self) -> None:
        """Production Java code importing Jackson 2 databind must be rejected."""
        root = self.create_fixture({
            "modules/lesson/src/main/java/com/lyreo/lesson/Foo.java": (
                "package com.lyreo.lesson;\n"
                "import com.fasterxml.jackson.databind.ObjectMapper;\n"
                "public class Foo {}\n"
            ),
            "modules/lesson/src/test/java/com/lyreo/lesson/FooTest.java": (
                "package com.lyreo.lesson;\n"
                "import com.fasterxml.jackson.databind.ObjectMapper;\n"
                "public class FooTest {}\n"
            ),
        })
        errors: list[str] = []
        check_jackson2_databind(root, errors)

        self.assertEqual(len(errors), 1)
        self.assertIn("production Java code must not import com.fasterxml.jackson.databind", errors[0])
        self.assertIn("Foo.java", errors[0])

    def test_business_module_importing_platform_infrastructure_fails(self) -> None:
        """Business code in modules/**/src/main/java must not import platform infrastructure internals (WS5)."""
        root = self.create_fixture({
            "modules/lesson/src/main/java/com/lyreo/lesson/package-info.java": "package com.lyreo.lesson;\n",
            "modules/lesson/src/main/java/com/lyreo/lesson/infrastructure/LessonRepo.java": (
                "package com.lyreo.lesson.infrastructure;\n"
                "import com.lyreo.platform.config.infrastructure.RuntimeConfigRepository;\n"
                "public class LessonRepo {}\n"
            ),
        })
        errors: list[str] = []
        check_clean_architecture_and_boundaries(root, errors)

        self.assertTrue(
            any("business module must not import platform infrastructure internals" in err for err in errors),
            f"Expected platform infrastructure import failure; got: {errors}",
        )

    def test_valid_repository_fixture_passes(self) -> None:
        """A valid repository fixture with compliant imports, lockfiles, and dependencies must pass without errors."""
        root = self.create_fixture({
            "pnpm-lock.yaml": (
                "lockfileVersion: '9.0'\n"
                "importers:\n"
                "  apps/admin-web:\n"
                "  apps/mobile:\n"
                "  packages/i18n:\n"
            ),
            "apps/ai-service/uv.lock": "version = 1\n",
            "tools/data-import/uv.lock": "version = 1\n",
            "modules/lesson/src/main/java/com/lyreo/lesson/package-info.java": "package com.lyreo.lesson;\n",
            "modules/lesson/src/main/java/com/lyreo/lesson/application/LessonService.java": (
                "package com.lyreo.lesson.application;\n"
                "import com.lyreo.platform.config.application.RuntimeConfigService;\n"
                "import com.lyreo.platform.jobs.application.BackgroundJobService;\n"
                "import tools.jackson.databind.ObjectMapper;\n"
                "public class LessonService {}\n"
            ),
            "apps/mobile/package.json": json.dumps({
                "dependencies": {
                    "expo-router": "~57.0.99",
                    "expo-constants": "~57.0.17",
                    "expo-linking": "~57.0.9",
                    "expo-status-bar": "~57.0.1",
                    "react-native-safe-area-context": "~5.7.0",
                    "react-native-screens": "~4.26.0",
                    "expo-auth-session": "~57.0.11",
                    "expo-crypto": "~57.0.2",
                    "nativewind": "^4.1.23",
                    "tailwindcss": "^3.4.17",
                    "tailwindcss-animate": "^1.0.7",
                    "@rn-primitives/portal": "^1.1.0",
                }
            }),
        })

        errors: list[str] = []
        check_lockfiles(root, errors)
        check_jackson2_databind(root, errors)
        check_clean_architecture_and_boundaries(root, errors)
        check_mobile_dependencies(root, errors)

        self.assertEqual([], errors)

    def test_exact_dependency_patch_version_change_passes(self) -> None:
        """Patch or minor version changes in package.json dependencies must NOT fail validation."""
        root = self.create_fixture({
            "apps/mobile/package.json": json.dumps({
                "dependencies": {
                    "expo-router": "~57.0.99",  # Bumped patch version
                    "expo-constants": "~57.0.25",
                    "expo-linking": "~57.0.15",
                    "expo-status-bar": "~57.0.5",
                    "react-native-safe-area-context": "~5.8.0",
                    "react-native-screens": "~4.27.0",
                    "expo-auth-session": "~57.0.99",
                    "expo-crypto": "~57.0.99",
                    "nativewind": "^4.2.0",
                    "tailwindcss": "^3.4.18",
                    "tailwindcss-animate": "^1.0.8",
                    "@rn-primitives/portal": "^1.2.0",
                }
            })
        })
        errors: list[str] = []
        check_mobile_dependencies(root, errors)
        self.assertEqual([], errors)

        # Confirm that missing a required package DOES fail
        root_missing = self.create_fixture({
            "apps/mobile/package.json": json.dumps({
                "dependencies": {
                    "expo-constants": "~57.0.17",
                }
            })
        })
        missing_errors: list[str] = []
        check_mobile_dependencies(root_missing, missing_errors)
        self.assertTrue(any("Mobile Expo Router direct dependency missing: expo-router" in err for err in missing_errors))

    def test_learner_workspace_must_be_locked(self) -> None:
        root = self.create_fixture({
            "pnpm-workspace.yaml": "packages:\n  - apps/learner-web\n",
            "apps/learner-web/package.json": "{}",
            "pnpm-lock.yaml": "importers:\n  apps/admin-web:\n  apps/mobile:\n",
        })
        errors: list[str] = []
        check_lockfiles(root, errors)
        self.assertEqual(["pnpm-lock.yaml is stale/incomplete; missing workspace importers: apps/learner-web"], errors)

    def test_each_client_rejects_exposed_secrets_and_unused_keys(self) -> None:
        for app, adapter, prefix in (
            ("admin-web", "src/config/env.ts", "VITE_"),
            ("learner-web", "src/env.ts", "VITE_"),
            ("mobile", "src/config/env.ts", "EXPO_PUBLIC_"),
        ):
            with self.subTest(app=app):
                example = f"apps/{app}/.env.example"
                root = self.create_fixture({
                    example: f"{prefix}API_KEY=fixture\n{prefix}CORE_ORIGIN=http://localhost:8080\n",
                    f"apps/{app}/{adapter}": f"env.{prefix}API_KEY; env.{prefix}CORE_ORIGIN_ALT;",
                })
                errors: list[str] = []
                check_env_contracts(root, errors)
                self.assertEqual([
                    f"frontend secret-looking env key in {example}: {prefix}API_KEY",
                    f"frontend env key has no adapter consumer: {example}:{prefix}CORE_ORIGIN",
                ], errors)

    def test_each_client_checks_default_namespace_and_shared_copy(self) -> None:
        for app, namespace in (("admin-web", "admin"), ("learner-web", "learner"), ("mobile", "mobile")):
            with self.subTest(app=app):
                screen = f"apps/{app}/src/features/Home.tsx"
                locales = "packages/i18n/src/locales"
                root = self.create_fixture({
                    f"{locales}/en/{namespace}.json": '{"home":{"title":"Home"}}',
                    f"{locales}/vi/{namespace}.json": '{}',
                    f"{locales}/en/common.json": '{"back":"Back"}',
                    f"{locales}/vi/common.json": '{"back":"Quay lại"}',
                    screen: 't("home.title"); t("home.typo"); t("common:back"); t("common:typo");',
                })
                errors: list[str] = []
                check_i18n_parity_and_keys(root, errors)
                self.assertEqual([
                    f"i18n key drift in {namespace}: missing vi=['home.title'], missing en=[]",
                    f"missing literal i18n key in {screen}: home.typo",
                    f"missing literal i18n key in {screen}: common:typo",
                ], errors)

    def test_equivalent_frontend_theme_implementation_passes(self) -> None:
        root = self.create_fixture({
            "apps/mobile/src/providers/AppThemeProvider.tsx": (
                "export const theme = semanticThemes[preferredMode];\n"
                "export const style = makeNativeVariables(theme);\n"
            ),
        })
        errors: list[str] = []
        check_raw_colors_and_primitives(root, errors)
        self.assertEqual([], errors)

    def test_raw_feature_color_fails(self) -> None:
        root = self.create_fixture({
            "apps/mobile/src/features/lesson/LessonCard.tsx": "export const color = '#ff0000';\n",
        })
        errors: list[str] = []
        check_raw_colors_and_primitives(root, errors)
        self.assertTrue(any("raw frontend color literal" in error for error in errors))

    def test_platform_theme_owners_accept_raw_colors(self) -> None:
        root = self.create_fixture({
            "apps/learner-web/src/styles/tokens.css": ":root { --success: #2E7D5B; }\n",
            "apps/admin-web/src/styles/globals.css": ":root { --success: #2E7D5B; }\n",
            "apps/mobile/src/theme/primitives.ts": "export const primitiveColors = { white: '#ffffff' };\n",
            "apps/mobile/src/theme/semantic.ts": (
                "import { primitiveColors } from './primitives';\n"
                "export const theme = { surface: primitiveColors.white, overlay: 'rgba(0, 0, 0, 0.5)' };\n"
            ),
        })
        errors: list[str] = []
        check_raw_colors_and_primitives(root, errors)
        self.assertEqual([], errors)

    def test_theme_folder_does_not_exempt_other_files(self) -> None:
        root = self.create_fixture({
            "apps/mobile/src/theme/overrides.ts": "export const color = '#ff0000';\n",
            "apps/mobile/src/features/lesson/LessonCard.tsx": (
                "import { primitiveColors } from '../../theme/primitives';\n"
            ),
            "apps/learner-web/src/styles/page.css": ".page { color: rgb(255, 0, 0); }\n",
            "apps/admin-web/src/styles/page.css": ".page { color: #ff0000; }\n",
        })
        errors: list[str] = []
        check_raw_colors_and_primitives(root, errors)
        self.assertEqual(4, len(errors), errors)
        self.assertTrue(any("apps/learner-web/src/styles/page.css" in error for error in errors))
        self.assertTrue(any("primitiveColors directly" in error for error in errors))

    def test_cross_module_infrastructure_import_fails(self) -> None:
        """Importing another business module's infrastructure must fail."""
        root = self.create_fixture({
            "modules/lesson/src/main/java/com/lyreo/lesson/package-info.java": "package com.lyreo.lesson;\n",
            "modules/lesson/src/main/java/com/lyreo/lesson/application/LessonService.java": (
                "package com.lyreo.lesson.application;\n"
                "import com.lyreo.ai.infrastructure.persistence.JdbcAiRouteRepository;\n"
                "public class LessonService {}\n"
            ),
        })
        errors: list[str] = []
        check_clean_architecture_and_boundaries(root, errors)
        self.assertTrue(
            any("cross-module infrastructure import" in e for e in errors),
            f"Expected cross-module infrastructure import violation; got: {errors}",
        )

    def test_cross_module_application_port_import_fails(self) -> None:
        """Importing another business module's application port must fail."""
        root = self.create_fixture({
            "modules/lesson/src/main/java/com/lyreo/lesson/package-info.java": "package com.lyreo.lesson;\n",
            "modules/lesson/src/main/java/com/lyreo/lesson/application/practice/LessonPracticeService.java": (
                "package com.lyreo.lesson.application.practice;\n"
                "import com.lyreo.identity.application.port.AppUserRepository;\n"
                "public class LessonPracticeService {}\n"
            ),
        })
        errors: list[str] = []
        check_clean_architecture_and_boundaries(root, errors)
        self.assertTrue(
            any("cross-module application port import" in e for e in errors),
            f"Expected cross-module application port import violation; got: {errors}",
        )

    def test_new_business_module_is_checked_without_inventory_edit(self) -> None:
        root = self.create_fixture({
            "modules/new-capability/pom.xml": "<project/>",
            "modules/new-capability/src/main/java/com/lyreo/newcapability/application/port/Bad.java": (
                "package com.lyreo.newcapability.application.port;\n"
                "import com.lyreo.lesson.infrastructure.persistence.LessonEntity;\n"
            ),
        })
        errors: list[str] = []
        check_clean_architecture_and_boundaries(root, errors)
        self.assertTrue(any("cross-module infrastructure import" in error for error in errors))

    def test_business_package_topology_valid_nested_passes(self) -> None:
        """Valid nested semantic packages under direct child architecture concerns must pass."""
        root = self.create_fixture({
            "modules/lesson/src/main/java/com/lyreo/lesson/package-info.java": "package com.lyreo.lesson;\n",
            "modules/lesson/src/main/java/com/lyreo/lesson/application/build/CreateLessonBuildService.java": (
                "package com.lyreo.lesson.application.build;\npublic class CreateLessonBuildService {}\n"
            ),
            "modules/lesson/src/main/java/com/lyreo/lesson/domain/content/Lesson.java": (
                "package com.lyreo.lesson.domain.content;\npublic class Lesson {}\n"
            ),
            "modules/lesson/src/main/java/com/lyreo/lesson/infrastructure/integration/ExternalCommandYoutubeSourceMaterializer.java": (
                "package com.lyreo.lesson.infrastructure.integration;\npublic class ExternalCommandYoutubeSourceMaterializer {}\n"
            ),
        })
        errors: list[str] = []
        check_business_package_topology(root, errors)
        self.assertEqual([], errors)

    def test_business_package_topology_root_java_file_fails(self) -> None:
        """A root java file other than package-info.java placed directly in a business module root must fail."""
        root = self.create_fixture({
            "modules/lesson/src/main/java/com/lyreo/lesson/package-info.java": "package com.lyreo.lesson;\n",
            "modules/lesson/src/main/java/com/lyreo/lesson/LessonService.java": (
                "package com.lyreo.lesson;\npublic class LessonService {}\n"
            ),
        })
        errors: list[str] = []
        check_business_package_topology(root, errors)
        self.assertTrue(
            any("invalid root java file in business module" in e for e in errors),
            f"Expected root java file error; got: {errors}",
        )

    def test_business_package_topology_invalid_direct_child_fails(self) -> None:
        """Invalid direct child packages (e.g. services, repositories, common) must fail."""
        root = self.create_fixture({
            "modules/lesson/src/main/java/com/lyreo/lesson/package-info.java": "package com.lyreo.lesson;\n",
            "modules/lesson/src/main/java/com/lyreo/lesson/services/LessonService.java": (
                "package com.lyreo.lesson.services;\npublic class LessonService {}\n"
            ),
        })
        errors: list[str] = []
        check_business_package_topology(root, errors)
        self.assertTrue(
            any("invalid direct child package `services`" in e for e in errors),
            f"Expected invalid direct child package error; got: {errors}",
        )

    def test_business_package_topology_missing_optional_layer_passes(self) -> None:
        """A module missing optional layers (e.g. domain or api) must pass."""
        root = self.create_fixture({
            "modules/chat/src/main/java/com/lyreo/chat/package-info.java": "package com.lyreo.chat;\n",
            "modules/chat/src/main/java/com/lyreo/chat/api/EnglishTutorController.java": (
                "package com.lyreo.chat.api;\npublic class EnglishTutorController {}\n"
            ),
            "modules/chat/src/main/java/com/lyreo/chat/application/EnglishTutorService.java": (
                "package com.lyreo.chat.application;\npublic class EnglishTutorService {}\n"
            ),
            "modules/chat/src/main/java/com/lyreo/chat/infrastructure/ChatConfiguration.java": (
                "package com.lyreo.chat.infrastructure;\npublic class ChatConfiguration {}\n"
            ),
        })
        errors: list[str] = []
        check_business_package_topology(root, errors)
        self.assertEqual([], errors)

    def test_business_package_topology_application_port_accepted(self) -> None:
        """application/port must be accepted by the business package topology guard."""
        root = self.create_fixture({
            "modules/lesson/src/main/java/com/lyreo/lesson/package-info.java": "package com.lyreo.lesson;\n",
            "modules/lesson/src/main/java/com/lyreo/lesson/application/port/LessonRepository.java": (
                "package com.lyreo.lesson.application.port;\npublic interface LessonRepository {}\n"
            ),
        })
        errors: list[str] = []
        check_business_package_topology(root, errors)
        self.assertEqual([], errors)

    def test_business_package_topology_infrastructure_persistence_accepted(self) -> None:
        """infrastructure/persistence must be accepted by the business package topology guard."""
        root = self.create_fixture({
            "modules/lesson/src/main/java/com/lyreo/lesson/package-info.java": "package com.lyreo.lesson;\n",
            "modules/lesson/src/main/java/com/lyreo/lesson/infrastructure/persistence/JdbcLessonRepository.java": (
                "package com.lyreo.lesson.infrastructure.persistence;\npublic class JdbcLessonRepository {}\n"
            ),
        })
        errors: list[str] = []
        check_business_package_topology(root, errors)
        self.assertEqual([], errors)

    def test_wildcard_internal_import_fails(self) -> None:
        """Wildcard imports of another module's internal packages must be rejected."""
        root = self.create_fixture({
            "modules/lesson/src/main/java/com/lyreo/lesson/package-info.java": "package com.lyreo.lesson;\n",
            "modules/lesson/src/main/java/com/lyreo/lesson/infrastructure/Foo.java": (
                "package com.lyreo.lesson.infrastructure;\n"
                "import com.lyreo.ai.infrastructure.*;\n"
                "public class Foo {}\n"
            ),
        })
        errors: list[str] = []
        check_clean_architecture_and_boundaries(root, errors)
        self.assertTrue(
            any("wildcard" in e or "infrastructure" in e for e in errors),
            f"Expected wildcard import violation; got: {errors}",
        )

    def test_static_internal_import_fails(self) -> None:
        """Static imports of another module's internal infrastructure types must be rejected."""
        root = self.create_fixture({
            "modules/lesson/src/main/java/com/lyreo/lesson/package-info.java": "package com.lyreo.lesson;\n",
            "modules/lesson/src/main/java/com/lyreo/lesson/infrastructure/Bar.java": (
                "package com.lyreo.lesson.infrastructure;\n"
                "import static com.lyreo.ai.infrastructure.FastApiAiExecutionGateway.TIMEOUT;\n"
                "public class Bar {}\n"
            ),
        })
        errors: list[str] = []
        check_clean_architecture_and_boundaries(root, errors)
        self.assertTrue(
            any("static" in e or "infrastructure" in e for e in errors),
            f"Expected static import violation; got: {errors}",
        )

    def test_cross_owner_sql_reference_in_lesson_fails(self) -> None:
        """Lesson module SQL or Java files must not reference background_job (platform/jobs owned)."""
        from tooling.repo_checks.backend import check_cross_owner_sql
        root = self.create_fixture({
            "modules/lesson/src/main/java/com/lyreo/lesson/infrastructure/Query.java": (
                "package com.lyreo.lesson.infrastructure;\n"
                "// SELECT * FROM background_job WHERE id = ?\n"
                "public class Query {}\n"
            ),
        })
        errors: list[str] = []
        check_cross_owner_sql(root, errors)
        self.assertTrue(
            any("background_job" in e for e in errors),
            f"Expected cross-owner SQL error; got: {errors}",
        )


if __name__ == "__main__":
    unittest.main()
