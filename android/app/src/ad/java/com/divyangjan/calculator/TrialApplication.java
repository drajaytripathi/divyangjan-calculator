package com.divyangjan.calculator;

import android.app.Application;
import android.util.Log;

import com.google.firebase.FirebaseApp;
import com.google.firebase.appcheck.FirebaseAppCheck;
import com.google.firebase.appcheck.debug.DebugAppCheckProviderFactory;
import com.google.firebase.appcheck.playintegrity.PlayIntegrityAppCheckProviderFactory;

/**
 * Switches on Firebase App Check for the monetised edition, so only this genuine
 * app can talk to the Firestore database.
 *
 * <p>Release builds use the Play Integrity provider, which is what protects the
 * database in production. Debug builds use the debug provider, because Play
 * Integrity cannot verify an APK that is not signed the way Play distributes it.
 *
 * <p>This class exists only in the `ad` source set, so the personal edition never
 * initialises Firebase at all.
 */
public class TrialApplication extends Application {

    private static final String TAG = "TrialApplication";

    @Override public void onCreate() {
        super.onCreate();
        try {
            if (FirebaseApp.getApps(this).isEmpty()) return;
            FirebaseAppCheck check = FirebaseAppCheck.getInstance();
            if ((getApplicationInfo().flags
                    & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0) {
                check.installAppCheckProviderFactory(
                        DebugAppCheckProviderFactory.getInstance());
            } else {
                check.installAppCheckProviderFactory(
                        PlayIntegrityAppCheckProviderFactory.getInstance());
            }
        } catch (Exception e) {
            // App Check failing to start must never stop the app from running: the
            // Firestore rules decide whether a call is allowed, and the trial
            // arithmetic still works from the last trusted values.
            Log.w(TAG, "App Check not installed", e);
        }
    }
}
