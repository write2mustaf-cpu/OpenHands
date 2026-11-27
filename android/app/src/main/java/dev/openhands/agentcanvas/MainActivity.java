package dev.openhands.agentcanvas;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

import dev.openhands.agentcanvas.nativebridge.AgentCanvasNativePlugin;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(AgentCanvasNativePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
