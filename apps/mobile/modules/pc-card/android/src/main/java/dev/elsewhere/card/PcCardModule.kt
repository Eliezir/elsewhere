package dev.elsewhere.card

import android.app.StatusBarManager
import android.content.ComponentName
import android.graphics.drawable.Icon
import android.os.Build
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class PcCardModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("PcCard")

    // Only works while the app is open, or a moment after. Without it the card still counts down and takes itself away.
    Function("keepRunning") { JsTaskService.start(appContext.reactContext ?: return@Function false, "elsewhere-see-off") }

    // False when Tailscale isn't on this phone.
    Function("turnOnTailscale") { Tailscale.turnOn(appContext.reactContext ?: return@Function false) }

    // Only recent versions have an address of their own to open them with.
    Function("openTailscale") { Tailscale.open(appContext.reactContext ?: return@Function false) }

    Function("setTile") { label: String, detail: String, on: Boolean, action: String ->
      appContext.reactContext?.let { PcTileService.set(it, label, detail, on, action) }
      Unit
    }

    // Asks whether to put the tile in the quick settings. False on phones older than Android 13, where people add it by hand.
    Function("addTile") {
      val context = appContext.reactContext
      if (context == null || Build.VERSION.SDK_INT < 33) return@Function false
      context.getSystemService(StatusBarManager::class.java).requestAddTileService(ComponentName(context, PcTileService::class.java), "PC", Icon.createWithResource(context, R.drawable.pc_tile), context.mainExecutor) {}
      true
    }
  }
}
