package io.github.ql1sty.guildboard

import android.graphics.Color
import android.graphics.drawable.GradientDrawable
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin

/**
 * The colours behind the page. With a WebView older than 140, Capacitor ends the page at the phone's bars, and the bars
 * show this ground: the theme's colour at the page's top, and at its bottom.
 */
@CapacitorPlugin(name = "Ground")
class GroundPlugin : Plugin() {

    @PluginMethod
    fun wear(call: PluginCall) {
        val colours = runCatching {
            intArrayOf(Color.parseColor(call.getString("top")), Color.parseColor(call.getString("bottom")))
        }.getOrNull()
        if (colours == null) {
            call.reject("Two colours are needed.")
            return
        }
        activity.runOnUiThread {
            activity.window.decorView.background = GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM, colours)
            call.resolve()
        }
    }
}
