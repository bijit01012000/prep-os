#!/bin/bash
# run coverage per guide/prod unit, print one line each
cd /Users/bijitsahu/Desktop/AAA_Final_preparation_site/prep-os
for s in "$@"; do node tools/coverage.mjs "$s" --show=6 | grep -v "Full report" | grep -v '^$'; done
