#!/usr/bin/env bash
# Rebuilds the study packs in packs/. The sources live in sources/, which the
# repository leaves out; they were taken at these commits:
#   morphgnt/sblgnt                  aaed91e57c8e4a8dc9a2383e129ca5e75fe6393d  -> sources/sblgnt/*.txt
#   morphgnt/morphological-lexicon   0dca2af89f413cbb24f617ddbdc347e9d798ddf3  -> sources/morph-lexicon/lexemes.yaml
#   openscriptures/morphhb           3d15126fb1ef74867fc1434be1942e837932691f  -> sources/morphhb/*.xml (wlc/, without VerseMap.xml)
#   openscriptures/HebrewLexicon     21c9add13bc727d3a951361778e97e3ff7afd1ce  -> sources/hebrew-lexicon/
#   CodeBlue519/drb                  09d0e9dd810fb305eda529561be964dea0b3f42a  -> sources/haydock/haydock.tsv (commentary/haydock.tsv)
#   HistoricalChristianFaith/Commentaries-Database, release "latest" of 6 Nov 2026 -> sources/hcf/commentaries.sqlite
#   LogosBible/SBLGNT                d7f35adca9ec410e1d1499c63b4dd989d76c8d4d  -> sources/sblgntapp/*.txt (data/sblgntapp/text)
#   adamb924/eusebian-canons         ad27f9cbe78017cea7864b5eedf17a6b48260677  -> sources/eusebius/ (data/*-sections-aligned.txt, canon-*.txt)
#   robertrouse/theographic-bible-metadata 014222af2416edffb8ae10be783e68b009692b49 -> sources/theographic/ (CSV/Places.csv, Events.csv, People.csv, PeopleGroups.csv)
#   nvkelso/natural-earth-vector     ca96624a56bd078437bca8184e78163e5039ad19  -> sources/naturalearth/ (three geojson files)
#   archive.org livesofsaintswit00butl, livesofsaintswit00butl_djvu.txt, sha256 9fc19a14543271d86246082006b65e6014a627a6181922a3dd85786a49bee9e1 -> sources/saints/lives-1894.txt
#   archive.org thecatechismofth00donouoft, thecatechismofth00donouoft_djvu.xml, sha256 ce45284b1463afed9c535f956600243ce4f62d5b47dcf1de3fcb49e40dc0dba6 -> sources/catechism/donovan-1829_djvu.xml
#   Clear-Bible/macula-greek         8423afe47b9e8f24b7772e808af45c7159a6fe7e  -> sources/macula/greek/ (SBLGNT/lowfat only)
#   Clear-Bible/macula-hebrew        47db250bd55d0d8577f2a94fba114ef16c35b23c  -> sources/macula/hebrew/ (WLC/lowfat only)
#   www.tertullian.org/fathers2/, CCEL's HTML of 2004 -> sources/fathers/ (ANF-01 to NPNF2-14; ANF-09 is not there)
# and the CrossWire modules TSK, StrongsGreek, StrongsHebrew and AbbottSmith in sources/packs/,
# Easton, Smith and Nave in sources/dicts/. Packs are signed with the key in GRT_SIGNING_KEY,
# ~/.config/grt/pack-signing.key by default, which never leaves this machine.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SOURCES="${1:-$ROOT/sources}"
SRC="$SOURCES/packs"
OUT="$ROOT/packs"
BIN="$ROOT/target/release/grtb-convert"

cargo build --release -p grtb-convert --manifest-path "$ROOT/Cargo.toml"
mkdir -p "$OUT"
python3 -I "$ROOT/scripts/build-syntax.py" "$SOURCES"

"$BIN" sword "$SRC/TSK.zip" --as crossrefs \
  --id eng-treasury-scripture-knowledge --abbreviation TSK --title "Treasury of Scripture Knowledge" \
  --language en --year 1836 --license "Public domain" --date 2026-10-27 \
  --source "CrossWire SWORD module TSK, version 1.4" -o "$OUT/TSK.grtb"

"$BIN" morphgnt "$SOURCES/sblgnt" --lexemes "$SOURCES/morph-lexicon/lexemes.yaml" --syntax "$SOURCES/syntax-greek.tsv" \
  --id grc-sblgnt-morphgnt --abbreviation SBLGNT --title "SBL Greek New Testament, with MorphGNT" \
  --language grc --year 2010 --canon partial --versification hebrew --date 2026-12-20 \
  --license "Text CC BY 4.0, Society of Biblical Literature and Logos Bible Software; parsing and lemmas CC BY-SA 3.0, MorphGNT; syntax CC BY 4.0, MACULA Greek Linguistic Datasets, Biblica" \
  --source "github.com/morphgnt/sblgnt and morphgnt/morphological-lexicon; syntax github.com/Clear-Bible/macula-greek" -o "$OUT/SBLGNT.grtb"

"$BIN" oshb "$SOURCES/morphhb" --index "$SOURCES/hebrew-lexicon/LexicalIndex.xml" --aug "$SOURCES/hebrew-lexicon/AugIndex.xml" \
  --syntax "$SOURCES/syntax-hebrew.tsv" \
  --id hbo-oshb --abbreviation OSHB --title "Open Scriptures Hebrew Bible" \
  --language hbo --direction rtl --canon partial --versification hebrew --date 2026-12-20 \
  --license "Text public domain (Westminster Leningrad Codex); lemmas and morphology CC BY 4.0, Open Scriptures Hebrew Bible Project; syntax CC BY 4.0, MACULA Hebrew Linguistic Datasets, Biblica" \
  --source "github.com/openscriptures/morphhb; syntax github.com/Clear-Bible/macula-hebrew" -o "$OUT/OSHB.grtb"

"$BIN" bdb "$SOURCES/hebrew-lexicon/BrownDriverBriggs.xml" --index "$SOURCES/hebrew-lexicon/LexicalIndex.xml" \
  --id eng-bdb --abbreviation BDB --title "Brown-Driver-Briggs Hebrew and English Lexicon" \
  --language en --year 1906 --versification hebrew --date 2026-10-30 \
  --license "Text public domain; transcription CC BY 4.0, Open Scriptures Hebrew Bible Project" \
  --source "github.com/openscriptures/HebrewLexicon" -o "$OUT/BDB.grtb"

"$BIN" sword "$SRC/StrongsGreek.zip" \
  --id eng-strongs-greek --abbreviation STRONGG --title "Strong's Greek Dictionary" \
  --language en --year 1890 --license "Public domain" --date 2026-10-30 \
  --source "CrossWire SWORD module StrongsGreek, version 2.0" -o "$OUT/STRONGG.grtb"

"$BIN" sword "$SRC/StrongsHebrew.zip" \
  --id eng-strongs-hebrew --abbreviation STRONGH --title "Strong's Hebrew Dictionary" \
  --language en --year 1890 --license "Public domain" --date 2026-10-30 \
  --source "CrossWire SWORD module StrongsHebrew, version 1.2" -o "$OUT/STRONGH.grtb"

"$BIN" sword "$SRC/AbbottSmith.zip" \
  --id eng-abbott-smith --abbreviation ABBOTT --title "Abbott-Smith, Manual Greek Lexicon of the New Testament" \
  --language en --year 1922 --license "Public domain" --date 2026-10-30 \
  --source "CrossWire SWORD module AbbottSmith, version 4.1" -o "$OUT/ABBOTT.grtb"

DICTS="$SOURCES/dicts"

"$BIN" haydock "$SOURCES/haydock/haydock.tsv" \
  --id eng-haydock --abbreviation HAYDOCK --title "Haydock's Catholic Bible Commentary" \
  --language en --year 1859 --versification hebrew --license "Public domain" --date 2026-12-31 \
  --source "github.com/CodeBlue519/drb, commentary/haydock.tsv" -o "$OUT/HAYDOCK.grtb"

"$BIN" fathers "$SOURCES/hcf/commentaries.sqlite" --excerpts catena \
  --id eng-catena-aurea --abbreviation CATENA --title "Catena Aurea, Commentary on the Four Gospels" \
  --language en --year 1841 --versification hebrew --license "Public domain" --date 2026-11-06 \
  --source "github.com/HistoricalChristianFaith/Commentaries-Database, Newman's translation of 1841" -o "$OUT/CATENA.grtb"

"$BIN" fathers "$SOURCES/hcf/commentaries.sqlite" --excerpts fathers \
  --id eng-church-fathers --abbreviation FATHERS --title "The Fathers on Scripture" \
  --language en --versification hebrew --license "Public domain" --date 2026-11-06 \
  --source "github.com/HistoricalChristianFaith/Commentaries-Database, excerpts from the Ante-Nicene and Nicene and Post-Nicene Fathers" -o "$OUT/FATHERS.grtb"

"$BIN" sword "$DICTS/Easton.zip" \
  --id eng-easton --abbreviation EASTON --title "Easton's Bible Dictionary" \
  --language en --year 1897 --license "Public domain" --date 2026-11-06 \
  --source "CrossWire SWORD module Easton, version 2.0.1" -o "$OUT/EASTON.grtb"

"$BIN" sword "$DICTS/Smith.zip" \
  --id eng-smith --abbreviation SMITH --title "Smith's Bible Dictionary" \
  --language en --year 1884 --license "Public domain" --date 2026-11-06 \
  --source "CrossWire SWORD module Smith, version 1.3" -o "$OUT/SMITH.grtb"

"$BIN" sword "$DICTS/Nave.zip" \
  --id eng-nave --abbreviation NAVE --title "Nave's Topical Bible" \
  --language en --year 1896 --license "Public domain" --date 2026-11-06 \
  --source "CrossWire SWORD module Nave, version 3.0" -o "$OUT/NAVE.grtb"

"$BIN" apparatus "$SOURCES/sblgntapp" \
  --id grc-sblgnt-apparatus --abbreviation SBLGNTAPP --title "Apparatus for the SBL Greek New Testament" \
  --language grc --year 2010 --versification hebrew --license "CC BY 4.0, Society of Biblical Literature and Logos Bible Software" --date 2026-11-14 \
  --source "github.com/LogosBible/SBLGNT, data/sblgntapp" -o "$OUT/SBLGNTAPP.grtb"

"$BIN" harmony "$SOURCES/eusebius" \
  --id grc-eusebian-canons --abbreviation EUSEBIUS --title "The Eusebian Canons, a harmony of the Gospels" \
  --language en --versification hebrew --license "Public domain" --date 2026-11-14 \
  --source "github.com/adamb924/eusebian-canons, from the tables of Kevin P. Edgecomb" -o "$OUT/EUSEBIUS.grtb"

python3 -I "$ROOT/scripts/build-atlas.py" "$SOURCES"
"$BIN" atlas "$SOURCES/atlas.json" \
  --id eng-theographic-atlas --abbreviation ATLAS --title "Places and events of the Bible" \
  --language en --versification hebrew --license "CC BY-SA 4.0, Theographic; map outlines from Natural Earth, public domain" --date 2026-11-14 \
  --source "github.com/robertrouse/theographic-bible-metadata and Natural Earth" -o "$OUT/ATLAS.grtb"

python3 -I "$ROOT/scripts/build-people.py" "$SOURCES"
"$BIN" people "$SOURCES/people.json" \
  --id eng-theographic-people --abbreviation PEOPLE --title "People of the Bible" \
  --language en --versification hebrew --license "CC BY-SA 4.0, Theographic; articles from Easton's Bible Dictionary, public domain" --date 2026-12-05 \
  --source "github.com/robertrouse/theographic-bible-metadata" -o "$OUT/PEOPLE.grtb"

python3 -I "$ROOT/scripts/build-books.py" "$SOURCES"
"$BIN" book "$SOURCES/saints.json" \
  --id eng-butler-saints --abbreviation SAINTS --title "Lives of the Saints, one for every day of the year" \
  --language en --year 1894 --versification hebrew --license "Public domain" --date 2026-12-31 \
  --source "Butler's Lives of the Saints abridged by John Gilmary Shea, Benziger Brothers 1894, archive.org livesofsaintswit00butl" -o "$OUT/SAINTS.grtb"

"$BIN" book "$SOURCES/catechism.json" \
  --id eng-roman-catechism --abbreviation CATECHISM --title "The Catechism of the Council of Trent" \
  --language en --year 1829 --versification hebrew --license "Public domain" --date 2026-12-31 \
  --source "Translated by J. Donovan, Lucas Brothers, Baltimore; archive.org thecatechismofth00donouoft" -o "$OUT/CATECHISM.grtb"

for series in ANF NPNF1 NPNF2; do
  case "$series" in
    ANF) title="The Ante-Nicene Fathers"; year=1885 ;;
    NPNF1) title="Nicene and Post-Nicene Fathers, First Series"; year=1886 ;;
    NPNF2) title="Nicene and Post-Nicene Fathers, Second Series"; year=1890 ;;
  esac
  "$BIN" book "$SOURCES/fathers-${series,,}.json" \
    --id "eng-${series,,}" --abbreviation "$series" --title "$title" \
    --language en --year "$year" --versification hebrew --license "Public domain" --date 2026-12-07 \
    --source "Schaff and Wace, edition of CCEL as mirrored at www.tertullian.org/fathers2/" -o "$OUT/$series.grtb"
done

KEY="${GRT_SIGNING_KEY:-$HOME/.config/grt/pack-signing.key}"
if [[ -f "$KEY" ]]; then
  for pack in "$OUT"/*.grtb; do "$BIN" sign "$pack" --key "$KEY"; done
else
  echo "No signing key at $KEY: the packs are left unsigned." >&2
fi

ls -la "$OUT"
