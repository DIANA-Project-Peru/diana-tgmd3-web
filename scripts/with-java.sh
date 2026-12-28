#!/usr/bin/env sh
# Ejecuta un comando con Java 21+ (lo exige el emulador de Firestore).
# Orden: $JAVA_HOME, .tools/jre del proyecto (no versionado), java del PATH.
set -e
here=$(cd "$(dirname "$0")/.." && pwd)
if [ -z "${JAVA_HOME:-}" ] && [ -x "$here/.tools/jre/bin/java" ]; then JAVA_HOME="$here/.tools/jre"; fi
if [ -n "${JAVA_HOME:-}" ]; then export JAVA_HOME; PATH="$JAVA_HOME/bin:$PATH"; export PATH; fi
command -v java >/dev/null 2>&1 || { echo "Se necesita Java 21 o superior. Define JAVA_HOME." >&2; exit 1; }
exec "$@"
