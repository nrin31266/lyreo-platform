#!/usr/bin/env bash
# apps/mobile/scripts/android-emulator.sh
#
# Android AVD helper for Lyreo development on Linux.
# Manages the canonical Medium_Phone (Android 36.1, google_apis_ps16k, medium_phone) emulator without Android Studio.
#
# Primary interface: Modern Android CLI (`android sdk ...`, `android emulator ...`)
# Supported fallback: Android Command-line Tools (`sdkmanager`, `avdmanager`)
#
# Usage:
#   ./apps/mobile/scripts/android-emulator.sh check
#   ./apps/mobile/scripts/android-emulator.sh create
#   ./apps/mobile/scripts/android-emulator.sh start
#   ./apps/mobile/scripts/android-emulator.sh list
#
# Requires Android SDK installed and accessible via ANDROID_HOME, ANDROID_SDK_ROOT,
# $HOME/Android/Sdk, or the `android` CLI.
# Does NOT require Android Studio.

set -euo pipefail

# ── Constants ──────────────────────────────────────────────────────────────────

AVD_NAME="${ANDROID_AVD_NAME:-Medium_Phone}"
API_LEVEL="36.1"
SYSTEM_IMAGE_TAG="google_apis_ps16k"
ABI="x86_64"
# Package identifiers:
# Modern Android CLI: system-images/android-36.1/google_apis_ps16k/x86_64
# Legacy SDKManager:   system-images;android-36.1;google_apis_ps16k;x86_64
PLATFORM_PKG="platforms/android-${API_LEVEL}"
LEGACY_PLATFORM_PKG="platforms;android-${API_LEVEL}"
SYSTEM_IMAGE_PKG="system-images/android-${API_LEVEL}/${SYSTEM_IMAGE_TAG}/${ABI}"
LEGACY_SYSTEM_IMAGE="system-images;android-${API_LEVEL};${SYSTEM_IMAGE_TAG};${ABI}"
DEVICE_PROFILE="medium_phone"

# ── SDK detection ──────────────────────────────────────────────────────────────

detect_sdk() {
  # 1. Ask the modern `android` CLI if available
  if command -v android >/dev/null 2>&1; then
    local cli_sdk
    cli_sdk="$(android info 2>/dev/null | awk '/^sdk:/{print $2}' || true)"
    if [ -n "${cli_sdk}" ] && [ -d "${cli_sdk}" ]; then
      echo "${cli_sdk}"
      return 0
    fi
  fi

  # 2. Environment variables
  if [ -n "${ANDROID_HOME:-}" ] && [ -d "${ANDROID_HOME}" ]; then
    echo "${ANDROID_HOME}"
    return 0
  fi
  if [ -n "${ANDROID_SDK_ROOT:-}" ] && [ -d "${ANDROID_SDK_ROOT}" ]; then
    echo "${ANDROID_SDK_ROOT}"
    return 0
  fi

  # 3. Standard Linux user location
  if [ -d "${HOME}/Android/Sdk" ]; then
    echo "${HOME}/Android/Sdk"
    return 0
  fi
  return 1
}

require_sdk() {
  if ! SDK_ROOT="$(detect_sdk)"; then
    echo "ERROR: Android SDK not found." >&2
    echo "" >&2
    echo "Set ANDROID_HOME to your SDK root, e.g.:" >&2
    echo "  export ANDROID_HOME=\$HOME/Android/Sdk" >&2
    echo "" >&2
    echo "Or install the Android CLI via:" >&2
    echo "  curl -fsSL https://dl.google.com/android/cli/latest/linux_x86_64/install.sh | bash" >&2
    echo "and follow docs/DEVELOPMENT.md for setup instructions." >&2
    exit 1
  fi
  export ANDROID_HOME="${SDK_ROOT}"
  export ANDROID_SDK_ROOT="${SDK_ROOT}"
}

setup_path() {
  require_sdk
  # Ensure local bin and all SDK tool directories are in PATH for this process
  export PATH="${HOME}/.local/bin:${SDK_ROOT}/cmdline-tools/latest/bin:${SDK_ROOT}/cmdline-tools/bin:${SDK_ROOT}/tools/bin:${SDK_ROOT}/tools:${SDK_ROOT}/emulator:${SDK_ROOT}/platform-tools:${PATH}"
  # Linux compatibility workaround scoped to emulator process (prevents Mesa device select layer crash in QEMU)
  export DISABLE_MESA_DEVICE_SELECT=1
}

# ── KVM check ─────────────────────────────────────────────────────────────────

check_kvm() {
  if [ "$(uname -s)" != "Linux" ]; then
    return 0  # non-Linux hosts manage virtualization differently
  fi
  if [ ! -e /dev/kvm ]; then
    echo "WARNING: /dev/kvm not found. Hardware acceleration (KVM) is unavailable." >&2
    echo "  The emulator will run but will be significantly slower." >&2
    echo "  To enable KVM, ensure your CPU supports virtualization and it is" >&2
    echo "  enabled in BIOS/UEFI, then run: sudo modprobe kvm_intel  (or kvm_amd)" >&2
    return 0
  fi
  if [ ! -r /dev/kvm ] || [ ! -w /dev/kvm ]; then
    echo "WARNING: /dev/kvm exists but current user lacks read/write access." >&2
    echo "  Add your user to the kvm group (no sudo needed after that):" >&2
    echo "    sudo usermod -aG kvm \$(whoami)" >&2
    echo "    # then log out and back in" >&2
    return 0
  fi
  echo "  KVM: /dev/kvm accessible — hardware acceleration enabled."
}

# ── Helper: check if AVD exists ────────────────────────────────────────────────

avd_exists() {
  local name="$1"
  if command -v android >/dev/null 2>&1; then
    if android emulator list 2>/dev/null | grep -qx "${name}"; then
      return 0
    fi
  fi
  if command -v avdmanager >/dev/null 2>&1; then
    if avdmanager list avd -c 2>/dev/null | grep -qx "${name}"; then
      return 0
    fi
  fi
  if command -v emulator >/dev/null 2>&1; then
    if emulator -list-avds 2>/dev/null | grep -qx "${name}"; then
      return 0
    fi
  fi
  if [ -f "${HOME}/.android/avd/${name}.ini" ]; then
    return 0
  fi
  return 1
}

set_avd_prop() {
  local config_file="$1"
  local key="$2"
  local value="$3"
  local tmp_file="${config_file}.tmp"
  if grep -q "^${key}=" "${config_file}" 2>/dev/null; then
    awk -v k="${key}" -v v="${value}" '
      BEGIN { FS=OFS="=" }
      $1 == k { print k, v; next }
      { print }
    ' "${config_file}" > "${tmp_file}" && mv "${tmp_file}" "${config_file}"
  else
    printf '%s=%s\n' "${key}" "${value}" >> "${config_file}"
  fi
}

running_avd_serial() {
  local target_avd="$1"
  command -v adb >/dev/null 2>&1 || return 1
  local serial avd_name
  while read -r serial _; do
    [[ "${serial}" == emulator-* ]] || continue
    avd_name=$(adb -s "${serial}" shell getprop ro.boot.qemu.avd_name 2>/dev/null | tr -d '\r' || true)
    if [ -z "${avd_name}" ]; then
      avd_name=$(adb -s "${serial}" shell getprop ro.kernel.qemu.avd_name 2>/dev/null | tr -d '\r' || true)
    fi
    if [ "${avd_name}" = "${target_avd}" ]; then
      echo "${serial}"
      return 0
    fi
  done < <(adb devices 2>/dev/null | awk 'NR>1 && $2 == "device" { print $1, $2 }')
  return 1
}

# ── Commands ───────────────────────────────────────────────────────────────────

cmd_check() {
  echo "=== Android environment check ==="
  echo ""

  setup_path
  echo "  SDK root: ${SDK_ROOT}"

  # Android CLI (modern unified tool)
  if command -v android >/dev/null 2>&1; then
    local cli_ver
    cli_ver="$(android info 2>/dev/null | awk '/^version:/{print $2}' || true)"
    echo "  android CLI : found (${cli_ver:-available})"
  else
    echo "  android CLI : NOT FOUND (recommended: curl -fsSL https://dl.google.com/android/cli/latest/linux_x86_64/install.sh | bash)"
  fi

  # adb
  if command -v adb >/dev/null 2>&1; then
    echo "  adb         : $(adb version 2>&1 | head -1)"
  else
    echo "  adb         : NOT FOUND (install platform-tools)"
  fi

  # emulator
  if command -v emulator >/dev/null 2>&1; then
    echo "  emulator    : $(emulator -version 2>&1 | head -1)"
  else
    echo "  emulator    : NOT FOUND (install emulator package)"
  fi

  # cmdline-tools (avdmanager / sdkmanager)
  if command -v avdmanager >/dev/null 2>&1; then
    echo "  avdmanager  : found"
  else
    echo "  avdmanager  : NOT FOUND (install cmdline-tools;latest)"
  fi

  echo ""
  check_kvm
  echo ""

  # List existing AVDs
  echo "  Existing AVDs:"
  cmd_list | sed 's/^/    /'
  echo ""
  if avd_exists "${AVD_NAME}"; then
    echo "  Canonical AVD '${AVD_NAME}': EXISTS"
  else
    echo "  Canonical AVD '${AVD_NAME}': not created yet (run: make emu-create)"
  fi

  echo ""
  echo "Check complete."
}

cmd_create() {
  setup_path

  # 1. Idempotency: skip if AVD already exists
  if avd_exists "${AVD_NAME}"; then
    echo "AVD '${AVD_NAME}' already exists. Nothing to do."
    echo "To start it: make emu"
    exit 0
  fi

  # 2. Ensure platform and system image are installed
  local platform_dir="${SDK_ROOT}/platforms/android-${API_LEVEL}"
  local image_dir="${SDK_ROOT}/system-images/android-${API_LEVEL}/${SYSTEM_IMAGE_TAG}/${ABI}"
  echo "Checking system image: ${SYSTEM_IMAGE_PKG}"
  if [ ! -d "${platform_dir}" ] || [ ! -d "${image_dir}" ]; then
    echo "Installing platform/system image (this may take a while)..."
    if command -v android >/dev/null 2>&1; then
      # Modern Android CLI
      android sdk install "${PLATFORM_PKG}" "${SYSTEM_IMAGE_PKG}"
    elif command -v sdkmanager >/dev/null 2>&1; then
      # Legacy sdkmanager fallback
      yes | sdkmanager "${LEGACY_PLATFORM_PKG}" "${LEGACY_SYSTEM_IMAGE}"
    else
      echo "ERROR: Neither 'android' CLI nor 'sdkmanager' found to install system image." >&2
      exit 1
    fi
  else
    echo "Platform and system image already installed at ${image_dir}."
  fi

  # 3. Create canonical AVD matching Medium_Phone (1080x2400 @ 420dpi, API 36.1 16KB)
  echo "Creating canonical AVD: ${AVD_NAME}"
  if ! command -v avdmanager >/dev/null 2>&1; then
    echo "ERROR: avdmanager is required for canonical AVD creation." >&2
    echo "Install cmdline-tools via: android sdk install cmdline-tools;latest" >&2
    exit 1
  fi

  echo "no" | avdmanager create avd \
    --name "${AVD_NAME}" \
    --package "${LEGACY_SYSTEM_IMAGE}" \
    --device "${DEVICE_PROFILE}" \
    --sdcard 512M \
    --force 2>/dev/null || {
    if ! avd_exists "${AVD_NAME}"; then
      echo "ERROR: AVD creation failed." >&2
      exit 1
    fi
  }

  local config_file="${HOME}/.android/avd/${AVD_NAME}.avd/config.ini"
  if [ -f "${config_file}" ]; then
    if [ "${AVD_NAME}" = "Medium_Phone" ]; then
      set_avd_prop "${config_file}" "avd.ini.displayname" "Medium Phone"
    fi
    set_avd_prop "${config_file}" "hw.ramSize" "3072"
    set_avd_prop "${config_file}" "hw.cpu.ncore" "4"
    set_avd_prop "${config_file}" "disk.dataPartition.size" "10G"
    set_avd_prop "${config_file}" "hw.keyboard" "yes"
    set_avd_prop "${config_file}" "hw.gpu.enabled" "yes"
    set_avd_prop "${config_file}" "hw.gpu.mode" "auto"
    set_avd_prop "${config_file}" "showDeviceFrame" "yes"
    set_avd_prop "${config_file}" "skin.dynamic" "yes"
    set_avd_prop "${config_file}" "fastboot.forceColdBoot" "no"
    set_avd_prop "${config_file}" "fastboot.forceFastBoot" "yes"
    set_avd_prop "${config_file}" "runtime.network.latency" "none"
    set_avd_prop "${config_file}" "runtime.network.speed" "full"
  fi

  echo ""
  echo "AVD '${AVD_NAME}' created successfully."
  echo "  API level : Android ${API_LEVEL}"
  echo "  ABI       : ${ABI}"
  echo "  Image     : ${SYSTEM_IMAGE_TAG} (16 KB Page Size Google APIs)"
  echo "  Device    : ${DEVICE_PROFILE}"
  echo ""
  echo "Start it with: make emu"
}

cmd_start() {
  setup_path

  if ! avd_exists "${AVD_NAME}"; then
    echo "ERROR: AVD '${AVD_NAME}' does not exist." >&2
    echo "  Create it first: make emu-create" >&2
    exit 1
  fi

  local running_serial
  if running_serial="$(running_avd_serial "${AVD_NAME}")"; then
    echo "Emulator '${AVD_NAME}' is already running (${running_serial})."
    exit 0
  fi

  check_kvm
  local gpu_mode="${ANDROID_EMULATOR_GPU:-auto}"
  if [ "$(uname -s)" = "Linux" ]; then
    export PIPEWIRE_LATENCY="${PIPEWIRE_LATENCY:-1024/48000}"
    export PIPEWIRE_QUANTUM="${PIPEWIRE_QUANTUM:-1024/48000}"
    export PULSE_LATENCY_MSEC="${PULSE_LATENCY_MSEC:-100}"
    local pw_core_rule="${HOME}/.config/pipewire/pipewire.conf.d/99-android-emulator.conf"
    local pw_pulse_rule="${HOME}/.config/pipewire/pipewire-pulse.conf.d/99-android-emulator.conf"
    if pgrep -x pipewire-pulse >/dev/null 2>&1 && { [ ! -f "${pw_core_rule}" ] || [ ! -f "${pw_pulse_rule}" ]; }; then
      echo "TIP: Create ${pw_core_rule} and ${pw_pulse_rule} to force PipeWire min-quantum >= 1024/48000 for qemu-system-x86_64 if emulator audio crackles."
    fi
  fi
  echo ""
  echo "Starting emulator: ${AVD_NAME}"
  echo "  Graphics : ${gpu_mode} (override with ANDROID_EMULATOR_GPU=software if needed)"
  echo "  KVM      : enabled when /dev/kvm is accessible"
  if [ "$(uname -s)" = "Linux" ]; then
    echo "  Audio    : PIPEWIRE_LATENCY=${PIPEWIRE_LATENCY}, PIPEWIRE_QUANTUM=${PIPEWIRE_QUANTUM}, PULSE_LATENCY_MSEC=${PULSE_LATENCY_MSEC}"
  fi
  echo "  Press Ctrl-C to stop."
  echo ""

  if ! command -v emulator >/dev/null 2>&1; then
    echo "ERROR: emulator binary not found in PATH or SDK." >&2
    exit 1
  fi

  local -a extra_flags=()
  if [ "${ANDROID_EMULATOR_COLD:-0}" = "1" ]; then
    extra_flags+=("-no-snapshot-load")
  fi
  if [ -n "${ANDROID_EMULATOR_AUDIO:-}" ]; then
    extra_flags+=("-audio" "${ANDROID_EMULATOR_AUDIO}")
  fi

  exec emulator \
    -avd "${AVD_NAME}" \
    -gpu "${gpu_mode}" \
    -netdelay none \
    -netspeed full \
    "${extra_flags[@]}"
}

cmd_list() {
  setup_path
  if command -v android >/dev/null 2>&1; then
    android emulator list 2>/dev/null || echo "(none)"
  elif command -v avdmanager >/dev/null 2>&1; then
    avdmanager list avd -c 2>/dev/null || echo "(none)"
  elif command -v emulator >/dev/null 2>&1; then
    emulator -list-avds 2>/dev/null || echo "(none)"
  else
    echo "(tools not found to list AVDs)"
  fi
}

cmd_sdk_path() {
  detect_sdk || echo "${HOME}/Android/Sdk"
}

# ── Dispatch ───────────────────────────────────────────────────────────────────

COMMAND="${1:-help}"

case "${COMMAND}" in
  check)    cmd_check   ;;
  create)   cmd_create  ;;
  start)    cmd_start   ;;
  list)     cmd_list    ;;
  sdk-path) cmd_sdk_path ;;
  help|--help|-h)
    echo "Usage: $0 <command>"
    echo ""
    echo "Commands:"
    echo "  check   Verify Android CLI tools, KVM, and AVD status"
    echo "  create  Create the canonical Lyreo AVD (idempotent)"
    echo "  start   Start the canonical Lyreo emulator (software GPU, no host GPU needed)"
    echo "  list    List all available AVDs"
    ;;
  *)
    echo "ERROR: Unknown command '${COMMAND}'" >&2
    echo "Run '$0 help' for usage." >&2
    exit 1
    ;;
esac
