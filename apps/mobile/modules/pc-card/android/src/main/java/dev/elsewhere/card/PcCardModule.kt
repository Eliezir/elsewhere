package dev.elsewhere.card

import android.content.Context
import android.content.Intent
import android.util.Log
import com.facebook.react.HeadlessJsTaskService
import com.facebook.react.bridge.Arguments
import com.facebook.react.jstasks.HeadlessJsTaskConfig
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class PcCardModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("PcCard")

    // Only works while the app is open, or a moment after. Without it the card still counts down and takes itself away.
    Function("keepRunning") {
      val context: Context = appContext.reactContext ?: return@Function false
      try {
        context.startService(Intent(context, KeepRunningService::class.java)) != null
      } catch (error: IllegalStateException) {
        Log.w("PcCard", "Android didn't let the app keep running.", error)
        false
      }
    }

    // False when Tailscale isn't on this phone. It can still refuse, for example when nobody logged in to it yet.
    Function("turnOnTailscale") { turnOnTailscale(appContext.reactContext ?: return@Function false) }

    // Only recent versions have an address of their own to open them with.
    Function("openTailscale") { openTailscale(appContext.reactContext ?: return@Function false) }
  }

  private fun openTailscale(context: Context): Boolean {
    context.startActivity(context.packageManager.getLaunchIntentForPackage(TAILSCALE)?.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK) ?: return false)
    return true
  }

  private fun turnOnTailscale(context: Context): Boolean {
    val connect = Intent("com.tailscale.ipn.CONNECT_VPN").setPackage(TAILSCALE).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    // A screen without looks, which also starts a Tailscale that was stopped. Versions before November 2026 only listen for a broadcast.
    if (context.packageManager.resolveActivity(connect, 0) != null) {
      context.startActivity(connect)
      return true
    }
    if (context.packageManager.getLaunchIntentForPackage(TAILSCALE) == null) return false
    context.sendBroadcast(Intent("com.tailscale.ipn.CONNECT_VPN").setClassName(TAILSCALE, "$TAILSCALE.IPNReceiver").addFlags(Intent.FLAG_INCLUDE_STOPPED_PACKAGES or Intent.FLAG_RECEIVER_FOREGROUND))
    return true
  }

  private companion object {
    const val TAILSCALE = "com.tailscale.ipn"
  }
}

/** Android pauses an app that's put away. This keeps it going while the PC leaves; `notification.ts` does the work and says when it's done. */
class KeepRunningService : HeadlessJsTaskService() {
  override fun getTaskConfig(intent: Intent?) = HeadlessJsTaskConfig("elsewhere-see-off", Arguments.createMap(), 2 * 60_000L, true)

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    super.onStartCommand(intent, flags, startId)
    return START_NOT_STICKY
  }
}
