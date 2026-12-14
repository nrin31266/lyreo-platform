package com.lyreo.ai.application.port;

import com.lyreo.ai.domain.AiCapability;
import com.lyreo.ai.domain.AiRoute;
import java.util.List;

public interface AiRouteRepository {
    List<AiRoute> findEnabledRoutes(AiCapability capability);
    default List<AiRoute> personalSpeechRoutes() {return findEnabledRoutes(AiCapability.STT);}
    String decryptedCredentialFor(AiRoute route);
}
