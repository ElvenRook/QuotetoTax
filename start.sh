#!/bin/sh
set -e
npx prisma migrate deploy
exec next start -p $PORT
