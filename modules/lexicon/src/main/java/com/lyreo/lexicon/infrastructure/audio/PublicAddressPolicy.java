package com.lyreo.lexicon.infrastructure.audio;

import java.net.InetAddress;

/** Fail closed for special-use, private, transition and non-global IPv4/IPv6 space. */
final class PublicAddressPolicy {
    private PublicAddressPolicy() {}
    static boolean isPublic(InetAddress address) {
        byte[] b=address.getAddress();
        if (address.isAnyLocalAddress() || address.isLoopbackAddress() || address.isLinkLocalAddress()
            || address.isSiteLocalAddress() || address.isMulticastAddress()) return false;
        int a=b[0]&255, c=b[1]&255;
        if (b.length==4) return !(a==0 || a==10 || a==127 || a>=224 || a==169 && c==254
            || a==100 && c>=64 && c<=127 || a==172 && c>=16 && c<=31
            || a==192 && (c==0 || c==168) || a==198 && (c==18 || c==19 || c==51 && (b[2]&255)==100)
            || a==203 && c==0 && (b[2]&255)==113);
        if (b.length!=16 || (a&0xe0)!=0x20) return false;
        // Teredo/special-use 2001::/23, documentation, 6to4 and 3fff::/20.
        return !(a==0x20 && c==0x01 && ((b[2]&255)<2 || (b[2]&255)==0x0d && (b[3]&255)==0xb8)
            || a==0x20 && c==0x02 || a==0x3f && c==0xff && (b[2]&0xf0)==0);
    }
}
