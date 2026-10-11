package com.divyangjan.calculator;

/**
 * Everything about the one-time unlock that the rest of the app needs, stated
 * once so the product id and the price rule cannot drift.
 */
final class Unlock {

    /**
     * The single product id. Must match the in-app product created in the Play
     * Console exactly; it is a non-consumable, so it is never consumed.
     */
    static final String PRODUCT_ID = "full_unlock";

    private Unlock() { }
}
