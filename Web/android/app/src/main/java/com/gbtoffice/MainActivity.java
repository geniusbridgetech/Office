package com.gbtoffice;

import android.content.Intent;
import android.os.Build;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    /** The app is on screen: chat notifications are then left to the app's own pop-up. */
    static volatile boolean visible = false;

    @Override
    public void onResume() { super.onResume(); visible = true; }

    @Override
    public void onPause() { visible = false; super.onPause(); }

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(ImagePlugin.class); // copy and share chat pictures to other apps
        super.onCreate(savedInstanceState);
        showOverLockScreen(getIntent());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        showOverLockScreen(intent);
    }

    /** Opened from a ringing call: show over the lock screen and turn the screen on (only then). */
    private void showOverLockScreen(Intent i) {
        if (i == null || !"1".equals(i.getStringExtra("gbt_call"))) return;
        if (i.getStringExtra("call_id") != null) CallAlert.stop(this, i.getStringExtra("call_id"));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) { setShowWhenLocked(true); setTurnScreenOn(true); }
    }
}
