#!/bin/bash

cd "`dirname "$0"`"
cd ..

node tool/make_legal_texts.js

TMPDIR=`mktemp -d`
trap "rm -r $TMPDIR" EXIT

node tool/make_amo_metadata.js | jq > $TMPDIR/amo.json

[ -d web-ext-artifacts/firefox ] || mkdir -p web-ext-artifacts/firefox

web-ext build --overwrite-dest -s browser-plugin -a web-ext-artifacts/firefox

PLUGINPATH="$( readlink -f "browser-plugin" )"
ARTIFACTPATH="$( readlink -f "web-ext-artifacts" )"
LASTZIP="`ls -t web-ext-artifacts/firefox/*.zip | head -n 1`"
LASTZIPBASENAME="$( basename "$LASTZIP" )"
LASTZIPFULLPATH="$( readlink -f "$LASTZIP" )"
PACKAGENAME="${LASTZIPBASENAME%.*}"

(
    cd $TMPDIR
    mkdir $PACKAGENAME
    cd $PACKAGENAME
    unzip -q $LASTZIPFULLPATH
    jq 'del(.background.scripts)' manifest.json > manifest.tmp
    mv manifest.tmp manifest.json
    [ -d "$ARTIFACTPATH/microsoft" ] || mkdir -p "$ARTIFACTPATH/microsoft"
    web-ext build --overwrite-dest -a "$ARTIFACTPATH/microsoft/"
)

#web-ext sign \
#    --channel=unlisted \
#    -s browser-plugin \
#    --api-key=$AMO_API_KEY \
#    --api-secret=$AMO_API_SECRET \
#    --amo-metadata=$TMPDIR/amo.json \
#    -a web-ext-artifacts/firefox