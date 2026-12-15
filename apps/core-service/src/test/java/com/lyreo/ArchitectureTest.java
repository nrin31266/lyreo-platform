package com.lyreo;

import static org.assertj.core.api.Assertions.assertThat;

import com.lyreo.ai.application.execution.AiExecutionException;
import com.lyreo.ai.application.execution.AiExecutionResult;
import com.lyreo.ai.application.execution.AiInvocationService;
import com.lyreo.ai.application.port.AiAdminRepository;
import com.lyreo.ai.application.port.AiExecutionGateway;
import com.lyreo.ai.application.port.AiRouteRepository;
import com.lyreo.ai.application.routing.AiRoutingSnapshotService;
import com.lyreo.ai.domain.AiCapability;
import com.lyreo.ai.domain.AiRoute;
import com.lyreo.identity.application.AppUserProvisioningService;
import com.lyreo.identity.application.ProvisionedUser;
import com.lyreo.identity.application.port.AppUserRepository;
import com.lyreo.entitlement.api.CapacityUsageProvider;
import com.lyreo.entitlement.api.EntitlementService;
import com.lyreo.entitlement.api.FeatureAccessProvider;
import com.lyreo.entitlement.api.FeatureKey;
import com.lyreo.entitlement.application.port.UserEntitlementGrantRepository;
import org.junit.jupiter.api.Test;
import org.springframework.modulith.core.ApplicationModule;
import org.springframework.modulith.core.ApplicationModules;

class ArchitectureTest {

    @Test
    void verifiesModularStructure() {
        ApplicationModules.of(LyreoApplication.class).verify();
    }

    @Test
    void contentStorageNeverDependsOnLexiconInternals() {
        var classes = new com.tngtech.archunit.core.importer.ClassFileImporter()
            .withImportOption(com.tngtech.archunit.core.importer.ImportOption.Predefined.DO_NOT_INCLUDE_TESTS)
            .importPackages("com.lyreo");
        com.tngtech.archunit.lang.syntax.ArchRuleDefinition.noClasses()
            .that().resideInAPackage("com.lyreo.platform.content..")
            .should().dependOnClassesThat().resideInAPackage("com.lyreo.lexicon..")
            .check(classes);
    }

    @Test
    void verifiesExactExposedAndInternalTypes() {
        ApplicationModules modules = ApplicationModules.of(LyreoApplication.class);

        ApplicationModule identity = modules.getModuleByType(AppUserProvisioningService.class)
            .orElseThrow(() -> new AssertionError("identity module not found"));
        assertThat(identity.isExposed(AppUserProvisioningService.class)).isTrue();
        assertThat(identity.isExposed(ProvisionedUser.class)).isTrue();
        assertThat(identity.isExposed(AppUserRepository.class)).isFalse();

        ApplicationModule entitlement = modules.getModuleByType(EntitlementService.class)
            .orElseThrow(() -> new AssertionError("entitlement module not found"));
        assertThat(entitlement.isExposed(EntitlementService.class)).isTrue();
        assertThat(entitlement.isExposed(FeatureKey.class)).isTrue();
        assertThat(entitlement.isExposed(CapacityUsageProvider.class)).isTrue();
        assertThat(entitlement.isExposed(FeatureAccessProvider.class)).isTrue();
        assertThat(entitlement.isExposed(UserEntitlementGrantRepository.class)).isFalse();

        ApplicationModule ai = modules.getModuleByType(AiInvocationService.class)
            .orElseThrow(() -> new AssertionError("ai module not found"));
        assertThat(ai.isExposed(AiInvocationService.class)).isTrue();
        assertThat(ai.isExposed(AiRoutingSnapshotService.class)).isTrue();
        assertThat(ai.isExposed(AiExecutionResult.class)).isTrue();
        assertThat(ai.isExposed(AiExecutionException.class)).isTrue();
        assertThat(ai.isExposed(AiCapability.class)).isTrue();

        assertThat(ai.isExposed(AiExecutionGateway.class)).isFalse();
        assertThat(ai.isExposed(AiRouteRepository.class)).isFalse();
        assertThat(ai.isExposed(AiAdminRepository.class)).isFalse();
        assertThat(ai.isExposed(AiRoute.class)).isFalse();
    }
}
