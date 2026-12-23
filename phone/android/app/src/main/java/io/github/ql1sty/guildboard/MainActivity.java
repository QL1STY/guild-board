package io.github.ql1sty.guildboard;

import android.os.Bundle;

import androidx.activity.EdgeToEdge;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(KeepPlugin.class);
        registerPlugin(GroundPlugin.class); // both before super.onCreate, which builds the bridge
        super.onCreate(savedInstanceState);
        // Android 15 does it by itself; before it the page would end at the bars. After super.onCreate, which sets the theme with no title bar.
        EdgeToEdge.enable(this);
    }
}
