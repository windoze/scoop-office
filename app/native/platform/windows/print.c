#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <commdlg.h>
#include <stdlib.h>
#include "../raster/page.h"

int office_print_page(void *target, int width, int height, const unsigned char *rgba) {
    HDC dc = (HDC)target;
    int w = GetDeviceCaps(dc, HORZRES), h = GetDeviceCaps(dc, VERTRES);
    int dpiX = GetDeviceCaps(dc, LOGPIXELSX), dpiY = GetDeviceCaps(dc, LOGPIXELSY);
    if (w < 1 || h < 1 || dpiX < 1 || dpiY < 1 ||
        width < 1 || height < 1 || width > 4096 || height > 4096) return 0;
    double sx = (double)w / dpiX / width, sy = (double)h / dpiY / height;
    double scale = sx < sy ? sx : sy;
    int dw = (int)(width * scale * dpiX + 0.5), dh = (int)(height * scale * dpiY + 0.5);
    unsigned char *pixels = malloc((size_t)width * height * 4);
    if (!pixels) return 0;
    office_copy_page(pixels, rgba, width * height);
    BITMAPINFO info = {0};
    info.bmiHeader.biSize = sizeof(BITMAPINFOHEADER);
    info.bmiHeader.biWidth = width;
    info.bmiHeader.biHeight = -height;
    info.bmiHeader.biPlanes = 1;
    info.bmiHeader.biBitCount = 32;
    info.bmiHeader.biCompression = BI_RGB;
    SetStretchBltMode(dc, HALFTONE);
    SetBrushOrgEx(dc, 0, 0, NULL);
    int rows = StretchDIBits(dc, (w - dw) / 2, (h - dh) / 2, dw, dh,
        0, 0, width, height, pixels, &info, DIB_RGB_COLORS, SRCCOPY);
    free(pixels);
    return rows > 0;
}

int office_print_dialog(void *parent, int count, OfficeDrawPage paint, void *context) {
    if (count < 1 || count > 65535) return -1;
    PRINTDLGW dialog = {0};
    dialog.lStructSize = sizeof(dialog);
    dialog.hwndOwner = (HWND)parent;
    dialog.Flags = PD_RETURNDC | PD_NOSELECTION | PD_USEDEVMODECOPIESANDCOLLATE |
                   PD_HIDEPRINTTOFILE;
    dialog.nMinPage = dialog.nFromPage = 1;
    dialog.nMaxPage = dialog.nToPage = (WORD)count;
    dialog.nCopies = 1;
    int result = -1;
    if (!PrintDlgW(&dialog)) {
        if (!CommDlgExtendedError()) result = 0;
    } else if (dialog.hDC) {
        // This branch runs only after the user accepts the system dialog.
        int first = (dialog.Flags & PD_PAGENUMS) ? dialog.nFromPage : 1;
        int last = (dialog.Flags & PD_PAGENUMS) ? dialog.nToPage : count;
        DOCINFOW job = {0};
        job.cbSize = sizeof(job);
        job.lpszDocName = L"Scoop Office";
        if (first >= 1 && first <= last && last <= count && StartDocW(dialog.hDC, &job) > 0) {
            int page = first;
            for (; page <= last; page++) {
                if (StartPage(dialog.hDC) <= 0 || !paint(context, dialog.hDC, page - 1) ||
                    EndPage(dialog.hDC) <= 0) break;
            }
            if (page <= last) AbortDoc(dialog.hDC);
            else if (EndDoc(dialog.hDC) > 0) result = 1;
        }
    }
    if (dialog.hDC) DeleteDC(dialog.hDC);
    if (dialog.hDevMode) GlobalFree(dialog.hDevMode);
    if (dialog.hDevNames) GlobalFree(dialog.hDevNames);
    return result;
}
