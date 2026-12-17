package br.com.magnosillas.finwidget

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context

/** Atualiza o widget sozinho a cada ~30 min, quando há internet, e volta a agendar sozinho depois de reiniciar o celular. */
class RefreshJob : JobService() {
    override fun onStartJob(params: JobParameters): Boolean {
        val ids = AppWidgetManager.getInstance(this).getAppWidgetIds(ComponentName(this, DayWidget::class.java))
        if (ids.isEmpty()) return false
        DayWidget.refresh(this, ids) { jobFinished(params, false) }
        return true
    }

    override fun onStopJob(params: JobParameters) = true

    companion object {
        private const val ID = 4242

        fun schedule(context: Context) {
            val js = context.getSystemService(JobScheduler::class.java)
            if (js.getPendingJob(ID) != null) return
            js.schedule(
                JobInfo.Builder(ID, ComponentName(context, RefreshJob::class.java))
                    .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                    .setPeriodic(30 * 60 * 1000L)
                    .setPersisted(true)
                    .build()
            )
        }

        fun cancel(context: Context) = context.getSystemService(JobScheduler::class.java).cancel(ID)
    }
}
