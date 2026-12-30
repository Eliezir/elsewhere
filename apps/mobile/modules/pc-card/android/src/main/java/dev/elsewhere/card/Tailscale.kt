package dev.elsewhere.card

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.os.Bundle

object Tailscale {
  private const val APP = "com.tailscale.ipn"

  fun open(context: Context): Boolean {
    context.startActivity(context.packageManager.getLaunchIntentForPackage(APP)?.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK) ?: return false)
    return true
  }

  /** False when it isn't on this phone. It can still refuse, for example when nobody logged in to it yet. */
  fun turnOn(context: Context): Boolean {
    val connect = Intent("$APP.CONNECT_VPN").setPackage(APP).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    // A screen without looks, which also starts a Tailscale that was stopped. Versions before November 2026 only listen for a broadcast.
    if (context.packageManager.resolveActivity(connect, 0) != null) {
      context.startActivity(connect)
      return true
    }
    if (context.packageManager.getLaunchIntentForPackage(APP) == null) return false
    context.sendBroadcast(Intent("$APP.CONNECT_VPN").setClassName(APP, "$APP.IPNReceiver").addFlags(Intent.FLAG_INCLUDE_STOPPED_PACKAGES or Intent.FLAG_RECEIVER_FOREGROUND))
    return true
  }
}

/**
 * Turns Tailscale on from the notification, the widget and the quick settings, without Elsewhere's own screen. Android only lets
 * something on the screen start another app, so this is an activity, one that nobody sees.
 */
class TailscaleActivity : Activity() {
  override fun onCreate(state: Bundle?) {
    super.onCreate(state)
    val started = try {
      Tailscale.turnOn(this)
    } catch (error: RuntimeException) {
      android.util.Log.w("PcCard", "Tailscale didn't open.", error)
      false
    }
    JsTaskService.start(this, "elsewhere-tailscale", if (started) "STARTED" else "MISSING")
    finish()
  }
}
