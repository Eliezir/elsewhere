package dev.elsewhere.card

import android.app.PendingIntent
import android.content.Context
import android.content.res.ColorStateList
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.Typeface
import android.net.Uri
import android.os.Build
import android.os.SystemClock
import android.view.View
import android.widget.RemoteViews
import org.json.JSONObject
import kotlin.math.max

/** Draws the PC's card. What it says and its colours are decided in the app's JavaScript (`src/card.ts`, `src/notification.ts`). */
object PcCard {
  private const val ICON_PX = 114
  /** A little of the picture comes through, as in the widget. */
  private const val KEY_ALPHA = 230
  private val icons = intArrayOf(R.id.icon1, R.id.icon2, R.id.icon3, R.id.icon4)
  private val buttons = intArrayOf(R.id.button1, R.id.button2, R.id.button3)
  private val labels = intArrayOf(R.id.label1, R.id.label2, R.id.label3)
  private val fills = intArrayOf(R.id.fill1, R.id.fill2, R.id.fill3)
  /** The last one of each size. A countdown draws the same one every second. */
  private val scenes = HashMap<Boolean, Pair<String, Bitmap>>()

  fun draw(context: Context, card: JSONObject, taps: List<PendingIntent>, big: Boolean): RemoteViews {
    val views = RemoteViews(context.packageName, if (big) R.layout.pc_card_big else R.layout.pc_card_small)
    val look = card.getJSONObject("look")
    val colour = { name: String -> Color.parseColor(look.getString(name)) }
    val ink = colour("ink")
    views.setImageViewBitmap(R.id.scene, scene(context, if (look.isNull("picture")) "" else look.getString("picture"), colour("base"), big))
    for (view in intArrayOf(R.id.title, R.id.text, R.id.clock, R.id.moreLabel)) views.setTextColor(view, ink)
    views.setTextViewText(R.id.title, card.getString("title"))
    // Android draws a new card over the old one's views, so everything the card can show is set or hidden every time.
    // Closed, there is one line for either the projects or the words.
    val text = card.optString(if (big) "detail" else "text")
    // Counts down by itself, so it stays right while the app is paused.
    val left = if (card.has("until")) card.getLong("until") - System.currentTimeMillis() else 0
    show(views, R.id.text, if (left > 0) "" else text)
    views.setChronometerCountDown(R.id.clock, true)
    views.setChronometer(R.id.clock, SystemClock.elapsedRealtime() + left, "In %s", left > 0)
    views.setViewVisibility(R.id.clock, visible(left > 0))
    val progress = card.opt("progress")
    views.setProgressBar(R.id.bar, 1000, ((progress as? Number)?.toDouble()?.times(1000))?.toInt() ?: 0, progress == "busy")
    views.setViewVisibility(R.id.bar, visible(progress != null))
    // Older phones keep the layout's colours. The words say the same as the bar.
    if (Build.VERSION.SDK_INT >= 31) {
      views.setColorStateList(R.id.bar, "setProgressTintList", ColorStateList.valueOf(colour("bar")))
      views.setColorStateList(R.id.bar, "setIndeterminateTintList", ColorStateList.valueOf(colour("bar")))
      views.setColorStateList(R.id.bar, "setProgressBackgroundTintList", ColorStateList.valueOf(ink))
    }
    if (big) {
      show(views, R.id.time, card.optString("time"))
      views.setTextColor(R.id.time, ink)
    }
    val projects = card.optJSONArray("projects")
    val count = if (big || text.isEmpty()) projects?.length() ?: 0 else 0
    views.setViewVisibility(R.id.icons, visible(count > 0))
    icons.forEachIndexed { index, view ->
      if (index < count) views.setImageViewBitmap(view, icon(projects!!.getJSONObject(index)))
      views.setViewVisibility(view, visible(index < count))
    }
    show(views, R.id.more, if (count > icons.size) "+${count - icons.size}" else "", R.id.moreLabel)
    fill(views, R.id.moreFill, colour("key"), KEY_ALPHA)
    val words = card.optJSONArray(if (big) "buttons" else "short")
    buttons.take(if (big) buttons.size else 1).forEachIndexed { index, view ->
      val tap = taps.getOrNull(index)
      show(views, view, if (tap == null) "" else words?.optString(index).orEmpty(), labels[index])
      if (tap != null) views.setOnClickPendingIntent(view, tap)
      val danger = card.optBoolean("danger")
      fill(views, fills[index], colour(if (index > 0) "key" else if (danger) "danger" else "main"), if (index > 0) KEY_ALPHA else 255)
      views.setTextColor(labels[index], if (index > 0) ink else colour(if (danger) "onDanger" else "onMain"))
    }
    return views
  }

  private fun show(views: RemoteViews, id: Int, text: String, label: Int = id) {
    views.setTextViewText(label, text)
    views.setViewVisibility(id, visible(text.isNotEmpty()))
  }

  private fun visible(yes: Boolean): Int = if (yes) View.VISIBLE else View.GONE

  /** A white shape takes the colour, because Android can't recolour a background from here before version 12. */
  private fun fill(views: RemoteViews, id: Int, colour: Int, alpha: Int) {
    views.setInt(id, "setColorFilter", colour)
    views.setInt(id, "setImageAlpha", alpha)
  }

  /**
   * The middle of the picture under a veil that keeps the words readable, or only the plain colour.
   * Android drops a card whose pictures take more than 5 MB and complains at 2, so it isn't made any larger.
   */
  @Synchronized
  private fun scene(context: Context, picture: String, base: Int, big: Boolean): Bitmap {
    val key = "$picture $base"
    scenes[big]?.let { (drawn, scene) -> if (drawn == key) return scene }
    val width = 900
    val height = if (big) 480 else 210
    val scene = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(scene)
    canvas.drawColor(base)
    open(context, picture)?.let {
      val tall = it.width * height / width
      canvas.drawBitmap(it, Rect(0, (it.height - tall) / 2, it.width, (it.height + tall) / 2), Rect(0, 0, width, height), Paint(Paint.FILTER_BITMAP_FLAG))
      val veil = { alpha: Int -> Color.argb(alpha, Color.red(base), Color.green(base), Color.blue(base)) }
      canvas.drawPaint(Paint().apply {
        shader = if (big) LinearGradient(0f, 0f, 0f, height.toFloat(), veil(0xcc), veil(0x38), Shader.TileMode.CLAMP)
        else LinearGradient(0f, 0f, width.toFloat(), 0f, veil(0xcc), veil(0x80), Shader.TileMode.CLAMP)
      })
    }
    scenes[big] = key to scene
    return scene
  }

  /** A file when it came with an update, or else the name of one of the app's own resources. */
  private fun open(context: Context, picture: String): Bitmap? {
    if (picture.startsWith("file:")) return BitmapFactory.decodeFile(Uri.parse(picture).path)
    val id = if (picture.isEmpty()) 0 else context.resources.getIdentifier(picture, "drawable", context.packageName)
    return if (id == 0) null else BitmapFactory.decodeResource(context.resources, id, BitmapFactory.Options().apply { inScaled = false })
  }

  /** The project's picture as a rounded tile, or its first letter in a colour of its own. */
  private fun icon(project: JSONObject): Bitmap {
    val size = ICON_PX.toFloat()
    val tile = Bitmap.createBitmap(ICON_PX, ICON_PX, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(tile)
    val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
    canvas.clipPath(Path().apply { addRoundRect(RectF(0f, 0f, size, size), size * 0.28f, size * 0.28f, Path.Direction.CW) })
    val picture = project.optString("icon").takeIf { it.isNotEmpty() }?.let(::read)
    if (picture == null) {
      val hue = project.optInt("hue").toFloat()
      canvas.drawColor(Color.HSVToColor(floatArrayOf(hue, 0.6f, 0.42f)))
      paint.color = Color.HSVToColor(floatArrayOf(hue, 0.18f, 1f))
      paint.typeface = Typeface.DEFAULT_BOLD
      paint.textAlign = Paint.Align.CENTER
      paint.textSize = size * 0.5f
      canvas.drawText(project.optString("letter"), size / 2, size / 2 - (paint.ascent() + paint.descent()) / 2, paint)
      return tile
    }
    canvas.drawColor(Color.parseColor("#fffefa"))
    val drawn = drawnPart(picture)
    // A picture that fills its square goes to the edges, a loose logo gets some room.
    val longest = max(drawn.width(), drawn.height())
    val fills = drawn.width() * 10 > longest * 9 && drawn.height() * 10 > longest * 9 && isSolid(picture, drawn)
    val scale = (if (fills) size else size * 0.72f) / longest
    val width = if (fills) size else drawn.width() * scale
    val height = if (fills) size else drawn.height() * scale
    canvas.drawBitmap(picture, drawn, RectF((size - width) / 2, (size - height) / 2, (size + width) / 2, (size + height) / 2), paint)
    return tile
  }

  private fun read(path: String): Bitmap? {
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeFile(path, bounds)
    if (bounds.outWidth <= 0) return null
    var sample = 1
    while (max(bounds.outWidth, bounds.outHeight) / (sample * 2) >= ICON_PX * 2) sample *= 2
    return BitmapFactory.decodeFile(path, BitmapFactory.Options().apply { inSampleSize = sample })
  }

  /** Without the empty space around it. */
  private fun drawnPart(picture: Bitmap): Rect {
    val row = IntArray(picture.width)
    val part = Rect(picture.width, picture.height, 0, 0)
    for (y in 0 until picture.height) {
      picture.getPixels(row, 0, picture.width, 0, y, picture.width, 1)
      val first = row.indexOfFirst { Color.alpha(it) > 16 }
      if (first < 0) continue
      part.left = minOf(part.left, first)
      part.right = maxOf(part.right, row.indexOfLast { Color.alpha(it) > 16 } + 1)
      part.top = minOf(part.top, y)
      part.bottom = y + 1
    }
    return if (part.isEmpty) Rect(0, 0, picture.width, picture.height) else part
  }

  /** Whether nearly all of it is covered, corners aside. */
  private fun isSolid(picture: Bitmap, part: Rect): Boolean {
    var covered = 0
    for (y in 0 until 20) for (x in 0 until 20) {
      if (Color.alpha(picture.getPixel(part.left + part.width() * (2 * x + 1) / 40, part.top + part.height() * (2 * y + 1) / 40)) > 200) covered++
    }
    return covered > 360
  }
}
