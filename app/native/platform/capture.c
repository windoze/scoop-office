// Run only on an explicit request. Ask the system for a region and accept a
// bounded PNG. Do not capture in the background or start a recording.
#if defined(__linux__) && !defined(_POSIX_C_SOURCE)
// Expose mkdtemp in glibc's strict C mode before any system header is read.
#define _POSIX_C_SOURCE 200809L
#endif

#ifdef _WIN32
#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <wchar.h>
#include <string.h>

int office_capture_png(unsigned char *out, int capacity) {
    if (!out || capacity <= 0) return 0;
    WCHAR exe[MAX_PATH], args[] = L"SnippingTool.exe /clip";
    UINT n = GetSystemDirectoryW(exe, MAX_PATH);
    if (!n || n + 20 >= MAX_PATH) return 0;
    memcpy(exe + n, L"\\SnippingTool.exe", sizeof(L"\\SnippingTool.exe"));
    DWORD before = GetClipboardSequenceNumber();
    STARTUPINFOW startup = { 0 };
    startup.cb = sizeof(startup);
    PROCESS_INFORMATION process = { 0 };
    if (!CreateProcessW(exe, args, NULL, NULL, FALSE, 0, NULL, NULL, &startup, &process))
        return 0;
    CloseHandle(process.hThread);
    DWORD result = WaitForSingleObject(process.hProcess, 120000);
    CloseHandle(process.hProcess);
    if (result != WAIT_OBJECT_0 || GetClipboardSequenceNumber() == before || !OpenClipboard(NULL))
        return 0;
    int count = 0;
    HANDLE png = GetClipboardData(RegisterClipboardFormatW(L"PNG"));
    if (png) {
        SIZE_T size = GlobalSize(png);
        if (size && size <= (SIZE_T)capacity) {
            const void *source = GlobalLock(png);
            if (source) {
                memcpy(out, source, size);
                GlobalUnlock(png);
                count = (int)size;
            }
        }
    }
    CloseClipboard();
    return count;
}
#elif defined(__APPLE__) || (defined(__linux__) && !defined(__OHOS__))
#include <errno.h>
#include <stdio.h>
#include <stdlib.h>
#include <spawn.h>
#include <unistd.h>
#include <sys/wait.h>
#ifdef __APPLE__
#include <crt_externs.h>
#define CAPTURE_ENV (*_NSGetEnviron())
#else
extern char **environ;
#define CAPTURE_ENV environ
#endif

int office_capture_png(unsigned char *out, int capacity) {
    if (!out || capacity <= 0) return 0;
    char directory[] = "/tmp/scoop-capture.XXXXXX";
    char path[128];
    if (!mkdtemp(directory)) return 0;
    snprintf(path, sizeof(path), "%s/region.png", directory);
#ifdef __APPLE__
    char *args[] = {"/usr/sbin/screencapture", "-i", "-s", "-x", "-t", "png", path, NULL};
    char **command = args;
#else
    char *gnome[] = {"/usr/bin/gnome-screenshot", "-a", "-f", path, NULL};
    char *kde[] = {"/usr/bin/spectacle", "-b", "-r", "-n", "-o", path, NULL};
    char **command = access(gnome[0], X_OK) == 0 ? gnome : kde;
#endif
    int count = 0, status = 0;
    pid_t child, completed;
    if (posix_spawn(&child, command[0], NULL, NULL, command, CAPTURE_ENV) == 0) {
        do { completed = waitpid(child, &status, 0); } while (completed < 0 && errno == EINTR);
        if (completed == child && WIFEXITED(status) && WEXITSTATUS(status) == 0) {
            FILE *file = fopen(path, "rb");
            if (file) {
                size_t n = fread(out, 1, (size_t)capacity, file);
                if (fgetc(file) == EOF && !ferror(file)) count = (int)n;
                fclose(file);
            }
        }
    }
    unlink(path);
    rmdir(directory);
    return count;
}
#else
int office_capture_png(unsigned char *out, int capacity) {
    (void)out;
    (void)capacity;
    return 0;
}
#endif
