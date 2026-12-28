// The OS computes the offset for the same instant used by NOW and TODAY,
// including daylight-saving changes. No process-wide TZ mutation is needed.
#ifndef _WIN32
#ifndef _GNU_SOURCE
#define _GNU_SOURCE
#endif
#endif
#include <stdint.h>
#include <time.h>

int64_t scoop_office_local_offset(int64_t seconds) {
    struct tm civil;
#ifdef _WIN32
    __time64_t instant = (__time64_t)seconds;
    if (_localtime64_s(&civil, &instant) != 0) return 0;
    __time64_t local = _mkgmtime64(&civil);
    return local == -1 ? 0 : (int64_t)local - seconds;
#else
    time_t instant = (time_t)seconds;
    if (localtime_r(&instant, &civil) == NULL) return 0;
    return (int64_t)civil.tm_gmtoff;
#endif
}
