package com.gbtoffice;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(ImagePlugin.class); // copy and share chat pictures to other apps
        super.onCreate(savedInstanceState);
    }
}
