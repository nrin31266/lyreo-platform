package com.lyreo.vocabulary;

import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;
import com.lyreo.identity.application.AppUserProvisioningService;
import com.lyreo.vocabulary.api.VocabularyController;
import com.lyreo.vocabulary.application.VocabularyCommandService;
import org.junit.jupiter.api.Test;
import org.springframework.http.MediaType;
import org.springframework.core.MethodParameter;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.test.web.servlet.setup.MockMvcBuilders;
import org.springframework.web.method.support.*;
import org.springframework.web.context.request.NativeWebRequest;
import org.springframework.web.bind.support.WebDataBinderFactory;

class SavedVocabularyStatusControllerTest {
    @Test void batchEndpointRejectsAnEmptyBatchBeforeQueryingSavedCards() throws Exception {
        var commands=mock(VocabularyCommandService.class);var users=mock(AppUserProvisioningService.class);
        var jwt=Jwt.withTokenValue("test").header("alg","none").subject("test").build();
        var resolver=new HandlerMethodArgumentResolver() {
            public boolean supportsParameter(MethodParameter p) {return p.getParameterType()==Jwt.class;}
            public Object resolveArgument(MethodParameter p,ModelAndViewContainer m,NativeWebRequest w,WebDataBinderFactory b) {return jwt;}
        };
        var mvc=MockMvcBuilders.standaloneSetup(new VocabularyController(commands,users)).setCustomArgumentResolvers(resolver).build();
        mvc.perform(post("/api/v1/vocabulary/saved-items/status").contentType(MediaType.APPLICATION_JSON).content("{\"targets\":[]}"))
            .andExpect(status().isBadRequest());
        verifyNoInteractions(commands,users);
    }
}
