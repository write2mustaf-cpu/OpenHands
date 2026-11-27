package dev.openhands.agentcanvas.nativebridge

import android.content.Intent
import android.content.pm.ApplicationInfo
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.view.WindowManager
import androidx.core.content.FileProvider
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import java.io.File
import java.util.Locale

@CapacitorPlugin(name = "AgentCanvasNative")
class AgentCanvasNativePlugin : Plugin() {

    @PluginMethod
    fun getDeviceInfo(call: PluginCall) {
        val context = context
        val packageInfo = context.packageManager.getPackageInfo(context.packageName, 0)
        val applicationInfo = context.applicationInfo
        val result = JSObject()
        result.put("manufacturer", Build.MANUFACTURER)
        result.put("model", Build.MODEL)
        result.put("device", Build.DEVICE)
        result.put("androidVersion", Build.VERSION.RELEASE)
        result.put("sdkInt", Build.VERSION.SDK_INT)
        result.put("supportedAbis", Build.SUPPORTED_ABIS.joinToString(","))
        result.put("locale", Locale.getDefault().toLanguageTag())
        result.put("appId", context.packageName)
        result.put("appVersion", packageInfo.versionName ?: "")
        result.put(
            "versionCode",
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                packageInfo.longVersionCode
            } else {
                @Suppress("DEPRECATION")
                packageInfo.versionCode.toLong()
            },
        )
        result.put("isDebug", (applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE) != 0)
        result.put("isEmulator", isProbablyEmulator())
        call.resolve(result)
    }

    @PluginMethod
    fun getNetworkStatus(call: PluginCall) {
        val connectivity = context.getSystemService(ConnectivityManager::class.java)
        if (connectivity == null) {
            call.reject("Connectivity service is unavailable")
            return
        }
        val network = connectivity.activeNetwork
        val capabilities = network?.let { connectivity.getNetworkCapabilities(it) }
        val result = JSObject()
        val connected = capabilities != null
        result.put("connected", connected)
        result.put("metered", connectivity.isActiveNetworkMetered)
        result.put(
            "validated",
            capabilities?.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) == true,
        )
        result.put(
            "type",
            when {
                capabilities == null -> "offline"
                capabilities.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) -> "wifi"
                capabilities.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> "cellular"
                capabilities.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) -> "ethernet"
                capabilities.hasTransport(NetworkCapabilities.TRANSPORT_VPN) -> "vpn"
                capabilities.hasTransport(NetworkCapabilities.TRANSPORT_BLUETOOTH) -> "bluetooth"
                else -> "other"
            },
        )
        call.resolve(result)
    }

    @PluginMethod
    fun shareText(call: PluginCall) {
        val text = call.getString("text")?.trim().orEmpty()
        if (text.isEmpty()) {
            call.reject("Text is required")
            return
        }
        if (text.length > 20_000) {
            call.reject("Text is too long to share")
            return
        }
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = "text/plain"
            putExtra(Intent.EXTRA_TEXT, text)
            call.getString("title")?.takeIf { it.isNotBlank() }?.let {
                putExtra(Intent.EXTRA_SUBJECT, it)
            }
        }
        val chooser = Intent.createChooser(intent, call.getString("title") ?: "Share")
        if (launch(call, chooser, "No app can handle sharing")) {
            call.resolve()
        }
    }

    @PluginMethod
    fun shareFile(call: PluginCall) {
        val rawPath = call.getString("path")
        if (rawPath.isNullOrBlank()) {
            call.reject("File path is required")
            return
        }
        val file = try {
            File(rawPath).canonicalFile
        } catch (error: Exception) {
            call.reject("Invalid file path")
            return
        }
        val allowedRoots = listOf(context.filesDir.canonicalFile, context.cacheDir.canonicalFile)
        val isAllowed = allowedRoots.any { root ->
            file.path == root.path || file.path.startsWith(root.path + File.separator)
        }
        if (!isAllowed) {
            call.reject("Only app-private files can be shared")
            return
        }
        if (!file.isFile) {
            call.reject("File does not exist")
            return
        }
        val uri = try {
            FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
        } catch (error: IllegalArgumentException) {
            call.reject("Unable to expose this file for sharing", error)
            return
        }
        val intent = Intent(Intent.ACTION_SEND).apply {
            type = call.getString("mimeType") ?: "application/octet-stream"
            putExtra(Intent.EXTRA_STREAM, uri)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        }
        val chooser = Intent.createChooser(intent, call.getString("title") ?: "Share file")
        if (launch(call, chooser, "No app can handle sharing files")) {
            call.resolve()
        }
    }

    @PluginMethod
    fun openUrl(call: PluginCall) {
        val raw = call.getString("url")?.trim().orEmpty()
        val uri = Uri.parse(raw)
        val scheme = uri.scheme?.lowercase(Locale.ROOT)
        if (scheme != "http" && scheme != "https") {
            call.reject("Only http and https URLs can be opened")
            return
        }
        val intent = Intent(Intent.ACTION_VIEW, uri).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        if (launch(call, intent, "No app can open this URL")) {
            call.resolve()
        }
    }

    @PluginMethod
    fun openAppSettings(call: PluginCall) {
        val intent = Intent(
            Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
            Uri.parse("package:${context.packageName}"),
        ).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        if (launch(call, intent, "App settings are unavailable")) {
            call.resolve()
        }
    }

    @PluginMethod
    fun setKeepScreenOn(call: PluginCall) {
        val enabled = call.getBoolean("enabled") ?: false
        getActivity().runOnUiThread {
            if (enabled) {
                getActivity().window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            } else {
                getActivity().window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            }
            call.resolve(JSObject().put("enabled", enabled))
        }
    }

    private fun launch(call: PluginCall, intent: Intent, message: String): Boolean {
        return try {
            getActivity().startActivity(intent)
            true
        } catch (error: Exception) {
            call.reject(message, error)
            false
        }
    }

    private fun isProbablyEmulator(): Boolean {
        return Build.FINGERPRINT.startsWith("generic") ||
            Build.FINGERPRINT.lowercase(Locale.ROOT).contains("emulator") ||
            Build.MODEL.contains("google_sdk") ||
            Build.MODEL.contains("Emulator") ||
            Build.MODEL.contains("Android SDK built for") ||
            Build.MANUFACTURER.contains("Genymotion") ||
            Build.PRODUCT.contains("sdk") ||
            Build.HARDWARE.contains("goldfish") ||
            Build.HARDWARE.contains("ranchu")
    }
}
