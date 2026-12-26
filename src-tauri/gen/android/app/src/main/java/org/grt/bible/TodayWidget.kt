package org.grt.bible

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews
import org.json.JSONArray
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/** The verse and the readings of the day on the home screen, from days the program wrote ahead. */
class TodayWidget : AppWidgetProvider() {
  override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
    for (id in ids) manager.updateAppWidget(id, views(context))
  }

  companion object {
    private const val STORE = "today-widget"
    private const val DAYS = "days"

    /** Keeps the days the page sends and redraws every widget. */
    fun store(context: Context, json: String) {
      // Only a list of days is kept; anything else is refused.
      val days = runCatching { JSONArray(json) }.getOrNull() ?: return
      context.getSharedPreferences(STORE, Context.MODE_PRIVATE).edit().putString(DAYS, days.toString()).apply()
      val manager = AppWidgetManager.getInstance(context)
      val ids = manager.getAppWidgetIds(ComponentName(context, TodayWidget::class.java))
      for (id in ids) manager.updateAppWidget(id, views(context))
    }

    private fun views(context: Context): RemoteViews {
      val views = RemoteViews(context.packageName, R.layout.widget_today)
      val today = SimpleDateFormat("yyyy-MM-dd", Locale.ROOT).format(Date())
      val stored = context.getSharedPreferences(STORE, Context.MODE_PRIVATE).getString(DAYS, null)
      val days = stored?.let { runCatching { JSONArray(it) }.getOrNull() }
      val day = days?.let { list -> (0 until list.length()).mapNotNull { list.optJSONObject(it) }.firstOrNull { it.optString("date") == today } }
      if (day == null) {
        views.setTextViewText(R.id.widget_title, "GRT Bible")
        views.setTextViewText(R.id.widget_verse, "Open GRT Bible to fill this widget with the verse and readings of the day.")
        views.setTextViewText(R.id.widget_ref, "")
        views.setTextViewText(R.id.widget_readings, "")
      } else {
        views.setTextViewText(R.id.widget_title, day.optString("title"))
        views.setTextViewText(R.id.widget_verse, day.optString("verse"))
        views.setTextViewText(R.id.widget_ref, day.optString("ref"))
        views.setTextViewText(R.id.widget_readings, day.optString("readings"))
      }
      val open = Intent(context, MainActivity::class.java).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      val pending = PendingIntent.getActivity(context, 0, open, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
      views.setOnClickPendingIntent(R.id.widget_root, pending)
      return views
    }
  }
}
