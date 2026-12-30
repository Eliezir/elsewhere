package dev.elsewhere.card

import android.annotation.SuppressLint
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.service.quicksettings.Tile
import android.service.quicksettings.TileService
import androidx.core.content.ContextCompat

/** The PC in the quick settings. What it says and what a tap does is decided in the app's JavaScript (`src/tile.ts`) and kept here. */
class PcTileService : TileService() {
  override fun onStartListening() {
    listening = this
    show()
    if (System.currentTimeMillis() - saved(this).getLong("at", 0) > FRESH_MS) JsTaskService.start(this, TASK, "CHECK")
  }

  override fun onStopListening() {
    if (listening === this) listening = null
  }

  override fun onClick() {
    // Whoever picks up a locked phone shouldn't get to put the PC to sleep.
    if (isLocked) unlockAndRun(::tap) else tap()
  }

  private fun tap() {
    when (val action = saved(this).getString("action", null)) {
      "TAILSCALE" -> open(Intent(this, TailscaleActivity::class.java))
      null, "OPEN" -> packageManager.getLaunchIntentForPackage(packageName)?.let(::open)
      "SET_UP_WAKE" -> open(Intent(Intent.ACTION_VIEW, Uri.parse("elsewhere:///wake")).setPackage(packageName))
      else -> if (JsTaskService.start(this, TASK, action)) {
        qsTile?.apply {
          subtitle("Asking…")
          updateTile()
        }
      }
    }
  }

  @SuppressLint("StartActivityAndCollapseDeprecated")
  private fun open(intent: Intent) {
    intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    if (Build.VERSION.SDK_INT >= 34) startActivityAndCollapse(PendingIntent.getActivity(this, 0, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE))
    else @Suppress("DEPRECATION") startActivityAndCollapse(intent)
  }

  private fun show() {
    val saved = saved(this)
    qsTile?.apply {
      label = saved.getString("label", null) ?: "PC"
      subtitle(saved.getString("detail", null) ?: "Open Elsewhere")
      state = if (saved.getBoolean("on", false)) Tile.STATE_ACTIVE else Tile.STATE_INACTIVE
      updateTile()
    }
  }

  private fun Tile.subtitle(text: String) {
    if (Build.VERSION.SDK_INT >= 29) subtitle = text
    contentDescription = "$label, $text"
  }

  companion object {
    private const val TASK = "elsewhere-tile"
    private const val FRESH_MS = 10_000
    @SuppressLint("StaticFieldLeak") // Only while the quick settings are open.
    @Volatile
    private var listening: PcTileService? = null

    private fun saved(context: Context) = context.getSharedPreferences("pc_tile", Context.MODE_PRIVATE)

    fun set(context: Context, label: String, detail: String, on: Boolean, action: String) {
      saved(context).edit().putString("label", label).putString("detail", detail).putBoolean("on", on).putString("action", action).putLong("at", System.currentTimeMillis()).apply()
      listening?.let { ContextCompat.getMainExecutor(it).execute { if (listening === it) it.show() } }
    }
  }
}
