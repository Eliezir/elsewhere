package dev.elsewhere.card

import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.util.Log
import expo.modules.notifications.notifications.model.Notification
import expo.modules.notifications.notifications.model.NotificationBehaviorRecord
import expo.modules.notifications.notifications.presentation.builders.ExpoNotificationBuilder
import expo.modules.notifications.service.NotificationsService
import expo.modules.notifications.service.delegates.ExpoPresentationDelegate
import expo.modules.notifications.service.delegates.SharedPreferencesNotificationCategoriesStore

/** expo-notifications as it is, except that a notification with a `card` in its data is drawn as one. */
class CardNotificationsService : NotificationsService() {
  override fun getPresentationDelegate(context: Context) = CardPresentationDelegate(context)
}

class CardPresentationDelegate(context: Context) : ExpoPresentationDelegate(context) {
  override suspend fun createNotification(notification: Notification, notificationBehavior: NotificationBehaviorRecord?): android.app.Notification =
    CardNotificationBuilder(context, notification).apply { setAllowedBehavior(notificationBehavior) }.build()
}

class CardNotificationBuilder(context: Context, notification: Notification) :
  ExpoNotificationBuilder(context, notification, SharedPreferencesNotificationCategoriesStore(context)) {

  @Suppress("DEPRECATION")
  override suspend fun build(): android.app.Notification {
    val card = notificationContent.body?.optJSONObject("card") ?: return super.build()
    val expires = card.optLong("expiresIn")
    val built = super.build().let { if (expires > 0) android.app.Notification.Builder.recoverBuilder(context, it).setTimeoutAfter(expires).build() else it }
    // Without the drawing, Android's own layout still shows the text and the buttons.
    try {
      // Straight to Tailscale. Expo's own buttons can only open this app.
      if (card.optString("tap") == "tailscale") {
        built.actions?.firstOrNull()?.actionIntent = PendingIntent.getActivity(context, 0, Intent(context, TailscaleActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK), PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
      }
      val taps = built.actions?.map { it.actionIntent }.orEmpty()
      built.contentView = PcCard.draw(context, card, taps, big = false)
      // Also without buttons, so the card keeps its height while it waits for an answer.
      built.bigContentView = PcCard.draw(context, card, taps, big = true)
    } catch (error: Exception) {
      Log.e("PcCard", "Couldn't draw the card.", error)
    }
    return built
  }
}
