#include <gtk/gtk.h>
#include "../raster/page.h"

typedef struct {
    OfficeDrawPage paint;
    void *context;
    int failed;
} OfficeJob;

int office_print_page(void *target, int width, int height, const unsigned char *rgba) {
    GtkPrintContext *context = target;
    cairo_t *cr = gtk_print_context_get_cairo_context(context);
    double w = gtk_print_context_get_width(context);
    double h = gtk_print_context_get_height(context);
    if (!cr || w <= 0 || h <= 0 || width < 1 || height < 1 ||
        width > 4096 || height > 4096) return 0;
    // Use Cairo-owned storage. The print backend can retain its recording
    // after the caller's RGBA buffer has gone out of scope.
    cairo_surface_t *image = cairo_image_surface_create(CAIRO_FORMAT_RGB24, width, height);
    if (cairo_surface_status(image) != CAIRO_STATUS_SUCCESS) {
        cairo_surface_destroy(image);
        return 0;
    }
    cairo_surface_flush(image);
    unsigned char *data = cairo_image_surface_get_data(image);
    int stride = cairo_image_surface_get_stride(image);
    for (int row = 0; row < height; ++row)
        office_copy_page(data + row * stride, rgba + row * width * 4, width);
    cairo_surface_mark_dirty(image);
    double scale = MIN(w / width, h / height);
    cairo_save(cr);
    cairo_translate(cr, (w - width * scale) / 2, (h - height * scale) / 2);
    cairo_scale(cr, scale, scale);
    cairo_set_source_surface(cr, image, 0, 0);
    cairo_paint(cr);
    cairo_restore(cr);
    cairo_surface_destroy(image);
    return cairo_status(cr) == CAIRO_STATUS_SUCCESS;
}

static void draw_page(GtkPrintOperation *op, GtkPrintContext *target, int page, gpointer data) {
    OfficeJob *job = data;
    if (job->failed || !job->paint(job->context, target, page)) {
        job->failed = 1;
        gtk_print_operation_cancel(op);
    }
}

int office_print_dialog(void *parent, int count, OfficeDrawPage paint, void *context) {
    if (count < 1) return -1;
    OfficeJob job = {paint, context, 0};
    GtkPrintOperation *op = gtk_print_operation_new();
    gtk_print_operation_set_job_name(op, "Scoop Office");
    gtk_print_operation_set_allow_async(op, FALSE);
    gtk_print_operation_set_unit(op, GTK_UNIT_POINTS);
    gtk_print_operation_set_embed_page_setup(op, TRUE);
    gtk_print_operation_set_n_pages(op, count);
    gulong signal = g_signal_connect(op, "draw-page", G_CALLBACK(draw_page), &job);
    GError *error = NULL;
    GtkPrintOperationResult result = gtk_print_operation_run(
        op, GTK_PRINT_OPERATION_ACTION_PRINT_DIALOG, GTK_WINDOW(parent), &error);
    g_signal_handler_disconnect(op, signal);
    g_object_unref(op);
    if (error) {
        g_error_free(error);
        return -1;
    }
    if (job.failed) return -1;
    if (result == GTK_PRINT_OPERATION_RESULT_CANCEL) return 0;
    return result == GTK_PRINT_OPERATION_RESULT_APPLY ? 1 : -1;
}
