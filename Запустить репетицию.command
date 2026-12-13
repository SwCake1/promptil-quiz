#!/bin/zsh
set -eu
cd -- "${0:A:h}"
export QUIZ_MODE=rehearsal PORT=8795
exec './Запустить квиз.command'
