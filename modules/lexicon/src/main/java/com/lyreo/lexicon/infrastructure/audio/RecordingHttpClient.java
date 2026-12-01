package com.lyreo.lexicon.infrastructure.audio;

import com.lyreo.lexicon.application.PronunciationAudioException;
import java.io.ByteArrayOutputStream;
import java.net.InetAddress;
import java.net.URI;
import java.net.UnknownHostException;
import java.time.Duration;
import java.time.Instant;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.Map;
import java.util.concurrent.*;
import org.apache.hc.client5.http.DnsResolver;
import org.apache.hc.client5.http.classic.methods.HttpGet;
import org.apache.hc.client5.http.config.ConnectionConfig;
import org.apache.hc.client5.http.config.RequestConfig;
import org.apache.hc.client5.http.impl.classic.CloseableHttpClient;
import org.apache.hc.client5.http.impl.classic.HttpClients;
import org.apache.hc.client5.http.impl.io.PoolingHttpClientConnectionManagerBuilder;
import org.apache.hc.core5.util.Timeout;

/** Anonymous, fixed-purpose client. Does not inherit user credentials, proxies or redirects. */
public final class RecordingHttpClient implements AutoCloseable {
    record Body(byte[] bytes, String mime) {}
    private final CloseableHttpClient client;
    private final ExecutorService dns;
    private final ScheduledExecutorService deadlines=Executors.newSingleThreadScheduledExecutor(r -> {
        Thread thread=new Thread(r,"lexicon-audio-deadlines");thread.setDaemon(true);return thread;
    });
    private final Map<String,Instant> cooldowns=new ConcurrentHashMap<>();
    private final String userAgent;

    RecordingHttpClient(CloseableHttpClient transport) {client=transport;dns=null;userAgent="Lyreo/test";}

    public RecordingHttpClient(String userAgent) {
        if (userAgent==null || userAgent.length()>300 || userAgent.codePoints().anyMatch(Character::isISOControl))
            throw new IllegalArgumentException("Invalid recording User-Agent");
        this.userAgent=userAgent;
        dns=new ThreadPoolExecutor(2,2,0,TimeUnit.SECONDS,new SynchronousQueue<>(), r -> {
            Thread t=new Thread(r,"lexicon-source-dns");t.setDaemon(true);return t;
        });
        DnsResolver resolver=new DnsResolver() {
            @Override public InetAddress[] resolve(String host) throws UnknownHostException {
                if (!allowedHost(host)) throw new UnknownHostException("Source host blocked");
                Future<InetAddress[]> result=null;
                try {
                    result=dns.submit(() -> InetAddress.getAllByName(host));
                    InetAddress[] addresses=result.get(3,TimeUnit.SECONDS);
                    if (addresses.length==0) throw new UnknownHostException("No source addresses");
                    for (var address:addresses) if (!PublicAddressPolicy.isPublic(address)) throw new UnknownHostException("Source address blocked");
                    return addresses; // These exact validated addresses are used for the connection.
                } catch (InterruptedException interrupted) { Thread.currentThread().interrupt();throw new UnknownHostException("Source DNS interrupted"); }
                  catch (ExecutionException|TimeoutException|RejectedExecutionException unavailable) { throw new UnknownHostException("Source DNS unavailable"); }
                finally { if (result!=null && !result.isDone()) result.cancel(true); }
            }
            @Override public String resolveCanonicalHostname(String host) throws UnknownHostException {
                if (!allowedHost(host)) throw new UnknownHostException("Source host blocked");return host;
            }
        };
        var manager=PoolingHttpClientConnectionManagerBuilder.create().setDnsResolver(resolver)
            .setMaxConnTotal(4).setMaxConnPerRoute(2)
            .setDefaultConnectionConfig(ConnectionConfig.custom().setConnectTimeout(Timeout.ofSeconds(3))
                .setSocketTimeout(Timeout.ofSeconds(5)).setTimeToLive(org.apache.hc.core5.util.TimeValue.ofSeconds(60)).build()).build();
        client=HttpClients.custom().setConnectionManager(manager).disableRedirectHandling().disableAutomaticRetries()
            .disableCookieManagement().disableAuthCaching().disableContentCompression().build();
    }

    private static boolean allowedHost(String host) {
        return "upload.wikimedia.org".equals(host) || "commons.wikimedia.org".equals(host);
    }

    Body get(URI uri, int maxBytes, boolean metadata, long deadlineNanos) {
        String expected=metadata ? "commons.wikimedia.org" : "upload.wikimedia.org";
        if (!"https".equals(uri.getScheme()) || !expected.equals(uri.getRawAuthority()) || uri.getRawFragment()!=null
            || metadata && !"/w/api.php".equals(uri.getRawPath()) || !metadata && uri.getRawQuery()!=null)
            throw failure("AUDIO_SOURCE_BLOCKED",503,300);
        Instant cooldown=cooldowns.get(expected);
        if (cooldown!=null && cooldown.isAfter(Instant.now()))
            throw failure("AUDIO_SOURCE_BUSY",503,(int)Duration.between(Instant.now(),cooldown).toSeconds()+1);
        long deadline=Math.min(deadlineNanos,System.nanoTime()+Duration.ofSeconds(10).toNanos());
        long remaining=deadline-System.nanoTime();
        if (remaining<=0) throw failure("AUDIO_SOURCE_TIMEOUT",503,30);
        var request=new HttpGet(uri);
        request.setConfig(RequestConfig.custom().setConnectionRequestTimeout(Timeout.ofSeconds(2))
            .setResponseTimeout(Timeout.ofMilliseconds(Math.max(1,Math.min(5000,remaining/1_000_000)))).build());
        request.setHeader("User-Agent",userAgent);
        request.setHeader("Accept",metadata ? "application/json" : "audio/mpeg");
        var timedOut=new java.util.concurrent.atomic.AtomicBoolean();
        var cancellation=deadlines.schedule(() -> {timedOut.set(true);request.cancel();},remaining,TimeUnit.NANOSECONDS);
        boolean complete=false;
        try (var response=client.executeOpen(null,request,null)) {
            try {
            int status=response.getCode();
            if (status==404 || status==410) throw failure("AUDIO_SOURCE_NOT_FOUND",404,3600);
            if (status==429) {
                int retry=retryAfter(response.getFirstHeader("Retry-After")==null?null:response.getFirstHeader("Retry-After").getValue());
                cooldowns.merge(expected,Instant.now().plusSeconds(retry),(a,b)->a.isAfter(b)?a:b);
                throw failure("AUDIO_SOURCE_BUSY",503,retry);
            }
            if (status!=200) throw failure(status>=300 && status<400 ? "AUDIO_SOURCE_REDIRECT_BLOCKED" : "AUDIO_SOURCE_UNAVAILABLE",503,60);
            var entity=response.getEntity();
            if (entity==null || entity.getContentLength()>maxBytes) throw failure("AUDIO_SOURCE_INVALID",503,300);
            String mime=entity.getContentType();
            mime=mime==null ? "" : mime.split(";",2)[0].trim().toLowerCase(java.util.Locale.ROOT);
            if (!(metadata ? "application/json".equals(mime) : "audio/mpeg".equals(mime))) throw failure("AUDIO_SOURCE_INVALID",503,300);
            try (var input=entity.getContent();var output=new ByteArrayOutputStream()) {
                byte[] buffer=new byte[8192];int size=0;
                while (true) {
                    if (System.nanoTime()>deadline) {request.cancel();throw failure("AUDIO_SOURCE_TIMEOUT",503,30);}
                    int n=input.read(buffer);
                    if (n<0) break;
                    if ((size+=n)>maxBytes) {request.cancel();throw failure("AUDIO_SOURCE_INVALID",503,300);}
                    output.write(buffer,0,n);
                }
                if (timedOut.get() || System.nanoTime()>deadline) throw failure("AUDIO_SOURCE_TIMEOUT",503,30);
                if (size==0) throw failure("AUDIO_SOURCE_INVALID",503,300);
                complete=true;
                return new Body(output.toByteArray(),mime);
            }
            } finally { if (!complete) request.cancel(); } // Abort unread/untrusted bodies; fully consumed responses return to the pool.
        } catch (PronunciationAudioException known) {throw known;}
          catch (java.io.IOException unavailable) {
              request.cancel();
              throw failure(timedOut.get() || unavailable instanceof java.io.InterruptedIOException ? "AUDIO_SOURCE_TIMEOUT" : "AUDIO_SOURCE_UNAVAILABLE",503,30);
          }
        finally {cancellation.cancel(false);}
    }

    static int retryAfter(String value) {
        try {return Math.clamp(Integer.parseInt(value),1,3600);}
        catch (RuntimeException notSeconds) {
            try {return (int)Math.clamp(Duration.between(Instant.now(),ZonedDateTime.parse(value,DateTimeFormatter.RFC_1123_DATE_TIME).toInstant()).toSeconds(),1,3600);}
            catch (RuntimeException invalid) {return 60;}
        }
    }
    private static PronunciationAudioException failure(String code,int status,int retry) {return new PronunciationAudioException(code,status,retry);}
    @Override public void close() throws java.io.IOException {try {client.close();} finally {deadlines.shutdownNow();if(dns!=null) dns.shutdownNow();}}
}
