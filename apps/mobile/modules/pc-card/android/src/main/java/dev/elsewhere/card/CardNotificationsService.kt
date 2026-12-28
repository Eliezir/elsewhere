package dev.elsewhere.card

import android.content.Context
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
    val built = super.build()
    val card = notificationContent.body?.optJSONObject("card") ?: return built
    // Without the drawing, Android's own layout still shows the text and the buttons.
    try {
      val taps = built.actions?.map { it.actionIntent }.orEmpty()
      val small = PcCard.draw(context, card, taps, big = false)
      built.contentView = small
      built.bigContentView = if (taps.isEmpty()) small else PcCard.draw(context, card, taps, big = true)
    } catch (error: Exception) {
      Log.e("PcCard", "Couldn't draw the card.", error)
    }
    return built
  }
}
