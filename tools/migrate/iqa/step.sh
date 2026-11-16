#!/bin/sh
# usage: step.sh <key> <slug> [N]  — build, coverage, missing, review
W=/private/tmp/claude-501/-Users-bijitsahu-Desktop-AAA-Final-preparation-site/71652bcb-9295-4e83-a0ca-9a698f7598f0/scratchpad/m3
R=/Users/bijitsahu/Desktop/AAA_Final_preparation_site/prep-os
cd $R/tools/migrate/iqa && python3 build2.py $W $1 && cd $R && node tools/coverage.mjs $2 | head -1
python3 -c "
import json;r=json.load(open('content/_audit/coverage-report.json'))
for x in [x for x in r if x['slug']=='$2']:
  for m in x.get('missingSample',[]): print('MISS',m['near'],m['sentence'][:220])"
[ -n "$3" ] && python3 tools/migrate/iqa/review.py $2 $3
true
