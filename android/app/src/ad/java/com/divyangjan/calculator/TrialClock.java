package com.divyangjan.calculator;

/**
 * A clock that can be faked in unit tests.
 *
 * <p>The trial arithmetic must be testable without a device, so the trial never
 * reads {@code System.currentTimeMillis()} directly. Two implementations exist:
 * {@link SystemClock} in the app, and a fixed clock in the tests.
 */
interface TrialClock {

    /** Epoch milliseconds, according to the phone. */
    long now();

    /** Fixed stand-in for tests. */
    final class Fixed implements TrialClock {
        private final long t;
        public Fixed(long t) { this.t = t; }
        @Override public long now() { return t; }
    }

    /** The real thing. */
    final class SystemClock implements TrialClock {
        @Override public long now() { return System.currentTimeMillis(); }
    }
}
