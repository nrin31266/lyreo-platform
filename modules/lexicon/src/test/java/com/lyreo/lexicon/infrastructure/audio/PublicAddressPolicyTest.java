package com.lyreo.lexicon.infrastructure.audio;

import static org.assertj.core.api.Assertions.*;
import java.net.InetAddress;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class PublicAddressPolicyTest {
    @ParameterizedTest @ValueSource(strings={"127.0.0.1","0.0.0.0","10.1.2.3","169.254.169.254","172.16.0.1","192.168.0.1",
        "100.64.0.1","198.18.0.1","192.0.2.1","198.51.100.2","203.0.113.3","224.0.0.1","255.255.255.255",
        "::","::1","::ffff:127.0.0.1","fc00::1","fe80::1","2001:db8::1","2002:7f00:1::","3fff::1"})
    void rejectsSpecialUseAddresses(String ip) throws Exception {assertThat(PublicAddressPolicy.isPublic(InetAddress.getByName(ip))).isFalse();}
    @ParameterizedTest @ValueSource(strings={"8.8.8.8","185.15.56.240","2620:0:861:ed1a::1"})
    void acceptsPublicAddresses(String ip) throws Exception {assertThat(PublicAddressPolicy.isPublic(InetAddress.getByName(ip))).isTrue();}
}
