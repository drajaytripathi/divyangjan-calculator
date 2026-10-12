package com.divyangjan.calculator;

import android.app.Activity;
import android.util.Log;

import androidx.annotation.NonNull;
import androidx.annotation.Nullable;

import com.android.billingclient.api.AcknowledgePurchaseParams;
import com.android.billingclient.api.BillingClient;
import com.android.billingclient.api.BillingClientStateListener;
import com.android.billingclient.api.BillingFlowParams;
import com.android.billingclient.api.BillingResult;
import com.android.billingclient.api.PendingPurchasesParams;
import com.android.billingclient.api.ProductDetails;
import com.android.billingclient.api.Purchase;
import com.android.billingclient.api.QueryProductDetailsParams;
import com.android.billingclient.api.QueryProductDetailsResult;
import com.android.billingclient.api.QueryPurchasesParams;

import java.util.List;

/**
 * Google Play Billing for the one-time unlock, Billing Library 8 or later.
 *
 * <p>Deliberate choices, all from the specification:
 * <ul>
 *   <li>pending purchases are enabled, because many Indian payment methods
 *       complete later - the unlock is granted only on {@code PURCHASED};</li>
 *   <li>a purchase is acknowledged the moment it is purchased and not yet
 *       acknowledged, because Play refunds unacknowledged purchases after three
 *       days;</li>
 *   <li>existing purchases are queried on connect and again on every
 *       {@link #onResume()}, which is how a reinstall, a second phone, a
 *       completed pending payment and a redeemed promo code are all picked
 *       up without a restart;</li>
 *   <li>"owned" is cached on the device, so a buyer is never locked out when
 *       offline, and cleared only when a successful query says the product is no
 *       longer owned - a failed query changes nothing;</li>
 *   <li>there is no server, so there is no receipt check and no credential
 *       anywhere in the app.</li>
 * </ul>
 *
 * <p>Price is always taken from {@link ProductDetails} and never hard-coded.
 */
final class Billing {

    private static final String TAG = "Billing";

    /** Called on the main thread whenever the answer to "owned?" may have changed. */
    interface Owner {
        void onOwnership(boolean owned, @Nullable String priceText, boolean pending);
    }

    private final Activity host;
    private final TrialStore store;
    private final Owner owner;

    private BillingClient client;
    private volatile boolean ready;
    private volatile String priceText;
    private volatile boolean pending;

    Billing(Activity host, TrialStore store, Owner owner) {
        this.host = host;
        this.store = store;
        this.owner = owner;
    }

    /** Connects to Play. Safe to call more than once. */
    void start() {
        client = BillingClient.newBuilder(host)
                .enablePendingPurchases(
                        PendingPurchasesParams.newBuilder().enableOneTimeProducts().build())
                .setListener((BillingResult r, @Nullable List<Purchase> ps) ->
                        handleUpdate(r, ps))
                .enableAutoServiceReconnection()
                .build();

        client.startConnection(new BillingClientStateListener() {
            @Override public void onBillingSetupFinished(@NonNull BillingResult r) {
                ready = (r.getResponseCode() == BillingClient.BillingResponseCode.OK);
                if (!ready) {
                    Log.i(TAG, "billing unavailable: " + r.getResponseCode());
                    return;
                }
                queryProduct();
                queryOwned();
            }

            @Override public void onBillingServiceDisconnected() {
                // enableAutoServiceReconnection() brings it back; until then the
                // cached answer stays in force and nothing is locked out.
                ready = false;
            }
        });
    }

    /** Re-query on every return to the foreground (reinstall, pending, promo code). */
    void onResume() {
        if (ready) { queryOwned(); }
    }

    /** The price Play returned, or null when it is not known yet. */
    @Nullable String priceText() { return priceText; }

    /** True when a purchase exists but has not completed yet. */
    boolean pending() { return pending; }

    private void queryProduct() {
        QueryProductDetailsParams p = QueryProductDetailsParams.newBuilder()
                .setProductList(List.of(QueryProductDetailsParams.Product.newBuilder()
                        .setProductId(Unlock.PRODUCT_ID)
                        .setProductType(BillingClient.ProductType.INAPP)
                        .build()))
                .build();
        // Billing 8 passes a QueryProductDetailsResult rather than a bare list.
        client.queryProductDetailsAsync(p,
                (BillingResult r, QueryProductDetailsResult result) -> {
            if (r.getResponseCode() != BillingClient.BillingResponseCode.OK) return;
            List<ProductDetails> list = result == null ? null
                    : result.getProductDetailsList();
            if (list == null || list.isEmpty()) return;
            ProductDetails.OneTimePurchaseOfferDetails offer =
                    list.get(0).getOneTimePurchaseOfferDetails();
            priceText = offer == null ? null : offer.getFormattedPrice();
            owner.onOwnership(store.owned(), priceText, pending);
        });
    }

    private void queryOwned() {
        client.queryPurchasesAsync(
                QueryPurchasesParams.newBuilder()
                        .setProductType(BillingClient.ProductType.INAPP)
                        .build(),
                (BillingResult r, List<Purchase> ps) -> {
                    // A failed query changes nothing: the cached answer stands.
                    if (r.getResponseCode() != BillingClient.BillingResponseCode.OK) return;
                    boolean owned = false;
                    boolean pend = false;
                    if (ps != null) for (Purchase p : ps) {
                        if (!Unlock.PRODUCT_ID.equals(p.getProducts().isEmpty()
                                ? null : p.getProducts().get(0))) continue;
                        int s = p.getPurchaseState();
                        if (s == Purchase.PurchaseState.PURCHASED) {
                            owned = true;
                            saveOrderId(p);
                            acknowledge(p);
                        } else if (s == Purchase.PurchaseState.PENDING) {
                            pend = true;
                        }
                    }
                    store.setOwned(owned);
                    pending = pend;
                    owner.onOwnership(owned, priceText, pend);
                });
    }

    /** Starts the purchase flow. Price comes from Play, never from the app. */
    void launch() {
        if (!ready || client == null) return;
        QueryProductDetailsParams p = QueryProductDetailsParams.newBuilder()
                .setProductList(List.of(QueryProductDetailsParams.Product.newBuilder()
                        .setProductId(Unlock.PRODUCT_ID)
                        .setProductType(BillingClient.ProductType.INAPP)
                        .build()))
                .build();
        // Billing 8 passes a QueryProductDetailsResult rather than a bare list.
        client.queryProductDetailsAsync(p,
                (BillingResult r, QueryProductDetailsResult result) -> {
            if (r.getResponseCode() != BillingClient.BillingResponseCode.OK) return;
            List<ProductDetails> list = result == null ? null
                    : result.getProductDetailsList();
            if (list == null || list.isEmpty()) return;
            client.launchBillingFlow(host, BillingFlowParams.newBuilder()
                    .setProductDetailsParamsList(List.of(
                            BillingFlowParams.ProductDetailsParams.newBuilder()
                                    .setProductDetails(list.get(0))
                                    .build()))
                    .build());
        });
    }

    private void handleUpdate(BillingResult r, @Nullable List<Purchase> ps) {
        if (ps == null) return;
        for (Purchase p : ps) {
            if (p.getPurchaseState() == Purchase.PurchaseState.PURCHASED) {
                acknowledge(p);
                saveOrderId(p);
                store.setOwned(true);
                pending = false;
                owner.onOwnership(true, priceText, false);
            } else if (p.getPurchaseState() == Purchase.PurchaseState.PENDING) {
                // Tell the user their payment is being processed; grant nothing yet.
                pending = true;
                owner.onOwnership(store.owned(), priceText, true);
            }
        }
    }

    /** Play refunds unacknowledged purchases after three days, so do it at once. */
    private void acknowledge(Purchase p) {
        if (p.isAcknowledged()) return;
        client.acknowledgePurchase(
                AcknowledgePurchaseParams.newBuilder()
                        .setPurchaseToken(p.getPurchaseToken())
                        .build(),
                ar -> { /* nothing to do: the listener already handled it */ });
    }

    /**
     * Remembers the Play order id ("GPA....") so the About tab can show it as the
     * Activation ID. This id is safe to display: the buyer already sees it in their
     * Play purchase history and it grants nothing by itself, but it lets the owner
     * or Google Play support locate the exact purchase when a licence is queried.
     */
    private void saveOrderId(Purchase p) {
        String id = p.getOrderId();
        if (id != null && !id.isEmpty()) store.setOrderId(id);
    }
}
