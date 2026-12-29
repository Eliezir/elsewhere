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
