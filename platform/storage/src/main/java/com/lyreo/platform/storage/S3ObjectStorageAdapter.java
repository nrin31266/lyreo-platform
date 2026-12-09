package com.lyreo.platform.storage;

import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.net.URI;
import java.time.Duration;
import software.amazon.awssdk.core.exception.SdkClientException;
import software.amazon.awssdk.core.sync.RequestBody;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.model.DeleteObjectRequest;
import software.amazon.awssdk.services.s3.model.GetObjectRequest;
import software.amazon.awssdk.services.s3.model.NoSuchKeyException;
import software.amazon.awssdk.services.s3.model.PutObjectRequest;
import software.amazon.awssdk.services.s3.model.S3Exception;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;
import software.amazon.awssdk.services.s3.presigner.model.GetObjectPresignRequest;

public final class S3ObjectStorageAdapter implements ObjectStoragePort {
    private final S3Client client;
    private final S3Presigner presigner;
    private final String bucket;

    public S3ObjectStorageAdapter(S3Client client, S3Presigner presigner, String bucket) {
        this.client = client;
        this.presigner = presigner;
        this.bucket = bucket;
    }

    @Override
    public StoredObject put(String objectKey, String contentType, byte[] content) {
        var request = PutObjectRequest.builder()
            .bucket(bucket).key(objectKey).contentType(contentType).build();
        var response = client.putObject(request, RequestBody.fromBytes(content));
        return new StoredObject(objectKey, content.length, response.eTag());
    }

    @Override
    public InputStream get(String objectKey) {
        var bytes = client.getObjectAsBytes(
            GetObjectRequest.builder().bucket(bucket).key(objectKey).build());
        return new ByteArrayInputStream(bytes.asByteArray());
    }

    @Override
    public InputStream openStream(String objectKey) {
        try {
            return client.getObject(GetObjectRequest.builder().bucket(bucket).key(objectKey).build());
        } catch (NoSuchKeyException missing) {
            throw new IllegalStateException("Missing object: " + objectKey, missing);
        } catch (S3Exception failure) {
            if (failure.statusCode() == 404) {
                throw new IllegalStateException("Missing object: " + objectKey, failure);
            }
            throw new StorageUnavailableException("Unable to read object: " + objectKey, failure);
        } catch (SdkClientException failure) {
            throw new StorageUnavailableException("Unable to reach object storage: " + objectKey, failure);
        }
    }

    @Override
    public InputStream openRange(String objectKey, long startInclusive, long endInclusive) {
        if (startInclusive < 0 || endInclusive < startInclusive) {
            throw new IllegalArgumentException("Invalid byte range");
        }
        try {
            return client.getObject(GetObjectRequest.builder()
                .bucket(bucket)
                .key(objectKey)
                .range("bytes=" + startInclusive + "-" + endInclusive)
                .build());
        } catch (NoSuchKeyException missing) {
            throw new IllegalStateException("Missing object: " + objectKey, missing);
        } catch (S3Exception failure) {
            if (failure.statusCode() == 404) {
                throw new IllegalStateException("Missing object: " + objectKey, failure);
            }
            throw new StorageUnavailableException("Unable to read object range: " + objectKey, failure);
        } catch (SdkClientException failure) {
            throw new StorageUnavailableException("Unable to reach object storage range: " + objectKey, failure);
        }
    }

    @Override
    public InputStream get(String key, Duration timeout) {
        return client.getObject(GetObjectRequest.builder().bucket(bucket).key(key)
            .overrideConfiguration(o -> o.apiCallTimeout(timeout).apiCallAttemptTimeout(timeout)).build());
    }

    @Override
    public boolean exists(String key, Duration timeout) {
        try {
            client.headObject(software.amazon.awssdk.services.s3.model.HeadObjectRequest.builder().bucket(bucket).key(key)
                .overrideConfiguration(o -> o.apiCallTimeout(timeout).apiCallAttemptTimeout(timeout)).build());
            return true;
        } catch (software.amazon.awssdk.services.s3.model.S3Exception failure) {
            if (failure.statusCode()==404) return false;
            throw failure;
        }
    }

    @Override
    public StoredObject putIfAbsent(String key, String mime, byte[] bytes, Duration timeout) {
        try {
            var response=client.putObject(PutObjectRequest.builder().bucket(bucket).key(key).contentType(mime)
                .ifNoneMatch("*").overrideConfiguration(o -> o.apiCallTimeout(timeout).apiCallAttemptTimeout(timeout)).build(),RequestBody.fromBytes(bytes));
            return new StoredObject(key,bytes.length,response.eTag());
        } catch (software.amazon.awssdk.services.s3.model.S3Exception failure) {
            // No overwrite, even when another instance won the same content-addressed key.
            if (failure.statusCode()!=412) throw failure;
            return new StoredObject(key,bytes.length,null);
        }
    }

    @Override
    public boolean exists(String objectKey) {
        try {
            client.headObject(software.amazon.awssdk.services.s3.model.HeadObjectRequest.builder().bucket(bucket).key(objectKey)
                .overrideConfiguration(options->options.apiCallTimeout(Duration.ofSeconds(5)).apiCallAttemptTimeout(Duration.ofSeconds(3))).build());
            return true;
        } catch(software.amazon.awssdk.services.s3.model.S3Exception failure) {
            if(failure.statusCode()==404) return false;
            throw failure;
        }
    }

    @Override
    public void delete(String objectKey) {
        client.deleteObject(DeleteObjectRequest.builder().bucket(bucket).key(objectKey).build());
    }

    @Override
    public URI createDownloadUrl(String objectKey, Duration ttl) {
        var get = GetObjectRequest.builder().bucket(bucket).key(objectKey).build();
        var request = GetObjectPresignRequest.builder()
            .signatureDuration(ttl).getObjectRequest(get).build();
        return URI.create(presigner.presignGetObject(request).url().toString());
    }
}
