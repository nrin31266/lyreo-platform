package com.lyreo.platform.storage;

import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;

final class BoundedRangeInputStream extends FilterInputStream {
    private long remaining;

    BoundedRangeInputStream(InputStream delegate, long maxBytes) {
        super(delegate);
        this.remaining = Math.max(0L, maxBytes);
    }

    @Override
    public int read() throws IOException {
        if (remaining <= 0) return -1;
        int value = super.read();
        if (value >= 0) remaining -= 1;
        return value;
    }

    @Override
    public int read(byte[] b, int off, int len) throws IOException {
        if (len == 0) return 0;
        if (remaining <= 0) return -1;
        int toRead = (int) Math.min(len, remaining);
        int count = super.read(b, off, toRead);
        if (count > 0) remaining -= count;
        return count;
    }

    @Override
    public long skip(long n) throws IOException {
        if (n <= 0 || remaining <= 0) return 0L;
        long skipped = super.skip(Math.min(n, remaining));
        if (skipped > 0) remaining -= skipped;
        return skipped;
    }

    @Override
    public int available() throws IOException {
        return (int) Math.min(super.available(), remaining);
    }
}
