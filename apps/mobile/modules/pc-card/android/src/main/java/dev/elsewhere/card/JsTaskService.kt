package dev.elsewhere.card

import android.content.Context
import android.content.Intent
import android.util.Log
import com.facebook.react.HeadlessJsTaskService
import com.facebook.react.bridge.Arguments
import com.facebook.react.jstasks.HeadlessJsTaskConfig

/** Runs one of the app's JavaScript tasks without a screen. Android pauses an app that's put away, and this keeps it going until the task says it's done. */
class JsTaskService : HeadlessJsTaskService() {
  override fun getTaskConfig(intent: Intent?): HeadlessJsTaskConfig? {
    val task = intent?.getStringExtra("task") ?: return null
    return HeadlessJsTaskConfig(task, Arguments.createMap().apply { putString("action", intent.getStringExtra("action")) }, 2 * 60_000L, true)
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    super.onStartCommand(intent, flags, startId)
    return START_NOT_STICKY
  }

  companion object {
    /** Android only allows it while something of this app is on the screen, or a moment after. */
    fun start(context: Context, task: String, action: String = ""): Boolean = try {
      context.startService(Intent(context, JsTaskService::class.java).putExtra("task", task).putExtra("action", action)) != null
    } catch (error: IllegalStateException) {
      Log.w("PcCard", "Android didn't let $task run.", error)
      false
    }
  }
}
