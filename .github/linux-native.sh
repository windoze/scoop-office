#!/usr/bin/env bash
# Run the native compiler and its linker as the normal Actions user. Keep
# the runner itself outside the memory pressure of the build process tree.
set -euo pipefail
group="/sys/fs/cgroup/office-build-$$"
if [[ -e /sys/fs/cgroup/cgroup.controllers ]] &&
    sudo mkdir "$group" &&
    [[ -e "$group/memory.high" ]] &&
    echo $((12 * 1024 * 1024 * 1024)) | sudo tee "$group/memory.high" >/dev/null &&
    echo "$$" | sudo tee "$group/cgroup.procs" >/dev/null; then
  echo "Build memory.high: $(cat "$group/memory.high")"
else
  echo "::warning::Memory pressure control unavailable on this runner"
fi

# Scoop sizes its compiler worker pool from the available CPUs. Constrain
# both test and production builds, including their native code generators.
export MALLOC_ARENA_MAX=2
cpus=$(python -c 'import os; print(",".join(map(str, sorted(os.sched_getaffinity(0))[:2])))')
echo "Build CPUs: $cpus"
trap 'free -h; df -h .; if [[ -r "$group/memory.peak" ]]; then cat "$group/memory.peak" "$group/memory.events"; fi' EXIT
taskset --cpu-list "$cpus" "$@"
