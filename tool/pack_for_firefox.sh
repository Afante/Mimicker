#!/bin/bash

cd "`dirname "$0"`"
cd ..

node tool/make_legal_texts.js

TMPDIR=`mktemp -d`
trap "rm -r $TMPDIR" EXIT

node tool/make_amo_metadata.js | jq > $TMPDIR/amo.json

web-ext sign \
    --channel=unlisted \
    -s browser-plugin \
    --api-key=$AMO_API_KEY \
    --api-secret=$AMO_API_SECRET \
    --amo-metadata=$TMPDIR/amo.json