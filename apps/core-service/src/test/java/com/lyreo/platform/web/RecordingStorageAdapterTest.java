package com.lyreo.platform.web;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import com.lyreo.platform.storage.S3ObjectStorageAdapter;
import java.time.Duration;
import org.junit.jupiter.api.Test;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.*;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;

class RecordingStorageAdapterTest {
    @Test void conditionalCachePutNeverOverwritesAndKeepsLegacyUploadUnchanged() {
        var client=mock(S3Client.class);
        when(client.putObject(any(PutObjectRequest.class),any(RequestBody.class))).thenAnswer(call -> {
            PutObjectRequest request=call.getArgument(0);
            if(request.key().startsWith("lexicon-audio/")) {
                assertThat(request.ifNoneMatch()).isEqualTo("*");
                assertThat(request.overrideConfiguration()).isPresent();
                throw S3Exception.builder().statusCode(412).build();
            }
            assertThat(request.ifNoneMatch()).isNull();
            return PutObjectResponse.builder().eTag("etag").build();
        });
        var adapter=new S3ObjectStorageAdapter(client,mock(S3Presigner.class),"isolated-fixture");
        assertThat(adapter.putIfAbsent("lexicon-audio/test/hash","audio/mpeg",new byte[]{1},Duration.ofSeconds(3)).size()).isEqualTo(1);
        assertThat(adapter.put("media/legacy","audio/mpeg",new byte[]{1}).eTag()).isEqualTo("etag");
        verify(client,times(2)).putObject(any(PutObjectRequest.class),any(RequestBody.class));
        verify(client,never()).deleteObject(any(DeleteObjectRequest.class));
    }
    @Test void permissionFailureIsNotMistakenForAnExistingCachedObject() {
        var client=mock(S3Client.class);
        when(client.putObject(any(PutObjectRequest.class),any(RequestBody.class))).thenThrow(S3Exception.builder().statusCode(403).build());
        var adapter=new S3ObjectStorageAdapter(client,mock(S3Presigner.class),"isolated-fixture");
        assertThatThrownBy(()->adapter.putIfAbsent("lexicon-audio/test/hash","audio/mpeg",new byte[]{1},Duration.ofSeconds(3))).isInstanceOf(S3Exception.class);
    }
}
