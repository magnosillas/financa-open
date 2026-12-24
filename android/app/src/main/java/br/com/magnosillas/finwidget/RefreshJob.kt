package br.com.magnosillas.finwidget

import android.app.job.JobInfo
import android.app.job.JobParameters
import android.app.job.JobScheduler
import android.app.job.JobService
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context

/** Atualiza o widget sozinho a cada ~2 h, quando há internet, e volta a agendar sozinho depois de reiniciar o celular. */
class RefreshJob : JobService() {
    override fun onStartJob(params: JobParameters): Boolean {
        val ids = AppWidgetManager.getInstance(this).getAppWidgetIds(ComponentName(this, DayWidget::class.java))
        if (ids.isEmpty()) return false
        DayWidget.refresh(this, ids, sync = true) { jobFinished(params, false) }
        return true
    }

    override fun onStopJob(params: JobParameters) = true

    companion object {
        private const val ID = 4243
        private const val OLD_ID = 4242 // agendamento antigo de 30 min: cancelado para não somar com o novo

        /** Devolve null se agendou, ou o motivo se o aparelho recusou (o widget funciona sem isso, só não atualiza sozinho). */
        fun schedule(context: Context): String? = try {
            val js = context.getSystemService(JobScheduler::class.java)
            js.cancel(OLD_ID)
            if (js.getPendingJob(ID) == null) {
                val r = js.schedule(
                    JobInfo.Builder(ID, ComponentName(context, RefreshJob::class.java))
                        .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                        .setPeriodic(2 * 60 * 60 * 1000L)
                        .build()
                )
                if (r != JobScheduler.RESULT_SUCCESS) "o celular recusou o agendamento" else null
            } else null
        } catch (e: Throwable) {
            e.toString()
        }

        fun cancel(context: Context) {
            runCatching { context.getSystemService(JobScheduler::class.java).cancel(ID) }
        }
    }
}
