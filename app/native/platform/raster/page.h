#pragma once

// Synchronous callback, zero-based page, valid only inside office_print_dialog.
typedef int (*OfficeDrawPage)(void *context, void *target, int page);

// Every page has an opaque white backing. Both top-down Windows DIBs and
// little-endian Cairo RGB24 surfaces accept the same BGRX byte order.
static void office_copy_page(unsigned char *to, const unsigned char *rgba, int pixels) {
    for (int i = 0; i < pixels; ++i, rgba += 4, to += 4) {
        to[0] = rgba[2];
        to[1] = rgba[1];
        to[2] = rgba[0];
        to[3] = 255;
    }
}
