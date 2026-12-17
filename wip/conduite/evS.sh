#!/bin/bash
# usage: evS.sh <variant.js>: 8o lines on the bed + shift times
S=scratch/; cd $S/conduite
cp $1 banc/src/core/vehicle.js
(cd banc && node --test --test-name-pattern="8o" test/acceptance/drive.test.js > ../o8_$1.txt 2>&1); grep -E "^    - " o8_$1.txt | sed 's/the sound comes back //'
UPONLY=7 node ../diag/shiftsound.js banc test-v8 nissan-gtr-r35 2>&1 | grep -E "^test|->" | cut -c1-120
