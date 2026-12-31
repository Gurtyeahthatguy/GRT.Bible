# GRT Bible

A Bible reader for the 73-book Catholic canon that runs on your own computer.

- **Offline.** Reading, search, parallel reading, notes and highlights need no
  network.
- **Nothing social.** No account, no sharing, no streaks. Reading plans
  keep no score.
- **Public domain texts inside.** Other translations can be imported from files
  you already have; study packs published beside the program say their own
  licence.
- **Study material from files.** Commentaries, cross-references, dictionaries
  and books install from a file, and appear beside the verse you are reading.
- **The day's liturgy.** The Roman calendar of Italy, computed offline, with
  the readings of each Mass opened in any installed translation.
- **Greek and Hebrew word by word.** With the original-language packs, every
  word shows its lemma, transliteration, gloss, morphology and Strong's number,
  and every lemma can be studied and searched.
- **Your data is one file.** Position, history, notes, highlights, bookmarks,
  reading plans, saved videos and video lists live in a single `.grt` file you
  can copy anywhere, and merge between a phone and a computer.

Ready-made programs for Linux, Windows and Android are attached to each release.
Building and installing: [INSTALL.md](INSTALL.md).

It belongs to the GRT family, beside [GRT
Office](https://github.com/Gurtyeahthatguy/GRT.Office) and [GRT
Sentry](https://github.com/Gurtyeahthatguy/GRT.Sentry). Office promises it never
touches the network; this program has one section that does, described below.

## What leaves the machine

| What | Where | When |
|---|---|---|
| A video link | Your web browser opens it | Only when you press **Open in browser**, with the video section switched on |
| Nothing else | | |

The program itself opens no connection. The video section is off until you say
yes to it, and a link opens only if its site is on the list in
[crates/grtb/src/catalog.rs](crates/grtb/src/catalog.rs). No reading position,
search or note is ever sent anywhere. See [Checking the claims](#checking-the-claims).

## Translations

| Abbreviation | Text | Language | Books | Source |
|---|---|---|---|---|
| VUL | Clementine Vulgate, with the Glossa Ordinaria as notes | Latin | 73 | eBible.org `latVUC` |
| MAR | Antonio Martini, 1781 | Italian | 73 | archive.org `bibbia-martini` |
| WEBC | World English Bible, Catholic Edition | English | 73 | eBible.org `eng-web-c` |
| DRA | Douay-Rheims, Challoner revision | English | 73 | eBible.org `engDRA` |
| RIV | Riveduta, 1927 | Italian | 66 | eBible.org `ita1927` |
| LXX | Septuagint, Brenton's Greek text | Greek | 46 | eBible.org `grcbrent` |
| N1904 | Nestle 1904 | Greek | 27 | biblicalhumanities.org, CC0 |
| WLC | Westminster Leningrad Codex | Hebrew | 39 | eBible.org `hebwlc` |

The Septuagint is Brenton's Greek rather than Swete's: no complete digital
Swete is in the public domain. Martini comes from a digital edition whose RTF
marks every verse; a short list of slips in it is corrected in
[crates/grtb-convert/src/martini.rs](crates/grtb-convert/src/martini.rs).
Martini's notes are left out: they survive only in scans of the 1833 to 1847
editions, whose text misreads about one word in eight and most references. His
summaries of each chapter are there, above the chapter.

Books a translation lacks are listed, greyed out, not hidden.

## Study packs

Attached to each release as separate files, installed from the library:

| File | Kind | Source | Licence |
|---|---|---|---|
| `TSK.grtb` | Cross-references: the Treasury of Scripture Knowledge, 66,726 groups | CrossWire SWORD module `TSK` 1.4 | Public domain |
| `SBLGNT.grtb` | The SBL Greek New Testament, every word with lemma, gloss, morphology, Strong's number and its role in the clause | `morphgnt/sblgnt` and `morphgnt/morphological-lexicon`; syntax from `Clear-Bible/macula-greek` | Text CC BY 4.0, Society of Biblical Literature and Logos Bible Software; parsing CC BY-SA 3.0, MorphGNT; syntax CC BY 4.0, MACULA Greek Linguistic Datasets, Biblica |
| `OSHB.grtb` | The Westminster Leningrad Codex, every word with lemma, transliteration, gloss, morphology, Strong's number and its role in the clause | `openscriptures/morphhb`; syntax from `Clear-Bible/macula-hebrew` | Text public domain; lemmas and morphology CC BY 4.0, Open Scriptures Hebrew Bible Project; syntax CC BY 4.0, MACULA Hebrew Linguistic Datasets, Biblica |
| `BDB.grtb` | Brown-Driver-Briggs, Hebrew and English lexicon, 11,845 entries | `openscriptures/HebrewLexicon` | Text public domain; transcription CC BY 4.0, Open Scriptures Hebrew Bible Project |
| `STRONGG.grtb`, `STRONGH.grtb` | Strong's Greek and Hebrew dictionaries | CrossWire `StrongsGreek` 2.0, `StrongsHebrew` 1.2 | Public domain |
| `ABBOTT.grtb` | Abbott-Smith, Manual Greek Lexicon of the New Testament | CrossWire `AbbottSmith` 4.1 | Public domain |
| `HAYDOCK.grtb` | Commentary: Haydock's Catholic Bible Commentary, 1859, on every book | `CodeBlue519/drb`, `commentary/haydock.tsv` | Public domain |
| `CATENA.grtb` | Commentary: Thomas Aquinas, Catena Aurea on the four Gospels, Newman's translation of 1841 | `HistoricalChristianFaith/Commentaries-Database` | Public domain |
| `FATHERS.grtb` | Commentary: the Fathers on Scripture, excerpts from the Ante-Nicene and Nicene and Post-Nicene Fathers | `HistoricalChristianFaith/Commentaries-Database` | Public domain |
| `EASTON.grtb`, `SMITH.grtb` | Dictionaries: Easton's Bible Dictionary, 1897, and Smith's, 1884 | CrossWire `Easton` 2.0.1, `Smith` 1.3 | Public domain |
| `NAVE.grtb` | Topical index: Nave's Topical Bible, 1896 | CrossWire `Nave` 3.0 | Public domain |
| `SBLGNTAPP.grtb` | The apparatus of the SBLGNT: 6,934 places where Westcott-Hort, Tregelles, the NIV's Greek, Robinson-Pierpont or Nestle-Aland read otherwise | `LogosBible/SBLGNT`, `data/sblgntapp` | CC BY 4.0, Society of Biblical Literature and Logos Bible Software |
| `EUSEBIUS.grtb` | The Eusebian canons: the sections of the Gospels and the ten tables of parallels | `adamb924/eusebian-canons`, from the tables of Kevin P. Edgecomb | Public domain |
| `ATLAS.grtb` | 1,261 places with their position and verses, 490 dated events, and the outline of the lands from Spain to Persia | `robertrouse/theographic-bible-metadata`; outlines from Natural Earth | CC BY-SA 4.0, Theographic; outlines public domain |
| `PEOPLE.grtb` | 3,067 people with their verses, parents, partners, children and siblings, and Easton's article where there is one | `robertrouse/theographic-bible-metadata` | CC BY-SA 4.0, Theographic; articles public domain |
| `CATECHISM.grtb` | Book: the Catechism of the Council of Trent, Donovan's translation, with its references as links to the verses | archive.org `thecatechismofth00donouoft` | Public domain |
| `SAINTS.grtb` | Book: Butler's Lives of the Saints abridged by Shea, 1894, one life for every day of the year | archive.org `livesofsaintswit00butl` | Public domain |
| `ANF.grtb`, `NPNF1.grtb`, `NPNF2.grtb` | Books: the Ante-Nicene Fathers and both series of the Nicene and Post-Nicene Fathers, complete, with their notes | CCEL's edition of 2004, as tertullian.org mirrors it | Public domain |

The program and the eight translations inside it are MIT and public domain.
The packs are separate files; six of them carry Creative Commons licences,
which ask that their authors be named, and `SBLGNT.grtb`, `ATLAS.grtb` and
`PEOPLE.grtb` are shared under the same licence as their sources. Each module states its licence, and the library
shows it. The exact commits the packs were built from are listed in
`scripts/convert-packs.sh`.

The Fathers come from a database that also holds recent translations under a
claim of fair use. `FATHERS.grtb` keeps only the excerpts taken from the
nineteenth-century Ante-Nicene and Nicene and Post-Nicene series, as published
by New Advent and CCEL, and `CATENA.grtb` only Newman's Catena Aurea; the rest
is left out. `ANF.grtb`, `NPNF1.grtb` and `NPNF2.grtb` hold the whole of the
three series instead, every work cut into its chapters as the edition cuts it.
Volume 9 of the Ante-Nicene Fathers, Origen's commentaries and the later
finds, is not in the mirror and is missing.

The Catechism and the lives of the saints come from scans read by OCR. The
Catechism was rebuilt from the place of every word on the page, so the notes in
the margin, the running heads and the footnotes are told apart from the text;
misread words remain in both books.

Every pack is signed with a key that stays on the machine that builds them.
The library checks the signature when a pack is installed: a pack changed after
it was signed is refused, and an unsigned or unknown one is installed and says
so. The public key, `4f4d 552e 5af3 eacd`, is in `crates/grtb/src/signing.rs`.

[MODULES.md](MODULES.md) explains, step by step, how to install these and any
SWORD or USFM module on Linux, Windows and Android.

## Verse numbers

Translations number verses differently: the Psalms of the Vulgate run one
behind the Hebrew, English Bibles leave psalm titles unnumbered, Daniel and
Esther carry Greek additions in different places. Every note, highlight,
bookmark and history entry is stored in one internal scheme, Hebrew numbering
with Esther in sixteen chapters, Daniel in fourteen and the Letter of Jeremiah
as Baruch 6, and converted when shown. A note taken in the Vulgate appears on
the same verse in any other translation.

The conversion tables are in [crates/grtb/data/versification](crates/grtb/data/versification),
one line per difference:

```
Ps.22.1-6 = Ps.23.1-6
```

They start from the Paratext versification files published by the United Bible
Societies under the MIT licence, corrected where a text departs from them.

## Using it

| Key | Action |
|---|---|
| `Left` `Right` | previous or next chapter |
| `[` `]` | previous or next book |
| `Ctrl+K` | go to a passage |
| `Ctrl+F` | search |
| `Ctrl+C` | copy the selection with its reference |
| `Ctrl+P` | print |
| `Ctrl +` `Ctrl -` | text size |
| `Esc` | close, or clear the selection |

**Go to a passage** accepts `Gv 3,16`, `Gv 3,16-18`, `sir 24`, `1mac 2,15-20`,
`Ps 23`, `Giovanni 3 16` and `John 3:16`, in Italian, Latin or English, with any
separator. Numbers are read in the translation you are reading. `Gn` is Genesis
in Latin and Jonah in Italian, so it asks.

**Click a verse** to select it, click its neighbours to extend, Shift-click for
a range. The bar that appears copies, highlights, adds a note or a bookmark,
shows the references and commentary on it, or prints it. Copied text ends with
the reference, `Gv 3,16-17 (MAR)`; where the reference goes, and whether the
abbreviation and verse numbers come with it, is in Settings. The copy also
carries the quotation as HTML, which GRT Paper pastes as a quote with its
reference.

**Compare** puts up to four translations side by side, aligned verse by verse.
With **Differences** on, the words where a translation parts from the first
column are marked, in translations of the same language: Martini against
Riveduta, Douay-Rheims against the World English Bible, Nestle 1904 against the
SBLGNT.

**Keyboard.** Tab reaches every control; the arrow keys turn the chapter, or,
with a verse selected, move the selection, and Shift stretches it. Enter selects
the verse at the top of the page. In the panels the arrow keys move between
tabs.

**Search** matches words without regard to case, accents, Greek breathings or
Hebrew points. Quotes keep a phrase together. In a module with tagged words it
also finds `G25` or `H7225` by Strong's number, `lemma:ἀγαπάω` in every form,
and `morph:"aorist imperative"` or `morph:qal,perfect` by form; `+` puts two
conditions on one word, `lemma:ἀγαπάω+morph:imperative`. `AND`, `OR`, `NOT`,
parentheses and `G25 NEAR/3 G2316` combine them. A search can run within the
results of the last one, and kept searches are saved in your `.grt` file.
**Commentaries, dictionaries and books** searches every installed pack of
those kinds, titles first, with the words around each match; **My notes**
searches your notes, their tags and the places they belong to. The word index of
a pack is built the first time it is searched and kept in the program's cache.

**Words** appears in the toolbar for a module with tagged words: SBLGNT, OSHB,
or a SWORD Bible with Strong's numbers such as the KJV. It shows the chapter
word by word, with the lemma, its transliteration, a gloss, the morphology and
Strong's number under each word. For a translation, the lemma comes from an
installed original-language pack. Clicking a word opens it in the library:
every occurrence counted by book, its forms, what each installed lexicon says,
and an export of the occurrences that GRT Grid opens with Import CSV.

Greek accents and breathings, Hebrew vowel points and cantillation marks can
each be turned off in Settings.

**Study** holds the day's liturgy and the verse of the day, your notes,
reading plans, highlights, bookmarks and history. The file is `user.grt` in the
program's data folder; Settings exports and imports it.

**Today** shows the day in the Roman calendar with the proper of Italy: the
celebration, its rank and colour, the season and the cycles, and the
references of each Mass, the evening Mass of a vigil included. Each reference
opens in the translation you are reading, and the arrows move a day at a time.
The calendar is computed in the program: Easter and the feasts that follow it,
the transfers of solemnities, the patrons of Italy and of Europe as feasts.
With the video section on, the videos about the day's Gospel are listed
beneath.

**Notes** belong to a verse or, when you select some words inside one verse
before choosing Note, to those words, which are then underlined. In another
translation the note stays on the verse, and says so when the words are not
there. Notes take tags and links to other notes, which show both ways, and the
search above them finds words, places and `#tags`. They export as one Markdown
file that GRT Notes and other Markdown notebooks open; each note carries a
hidden marker, so the file edited there comes back with **Import…** and
updates text, tags and links.

**Plans** reads the whole Bible in one or two years, the New Testament in 90
days, the Gospels in 40 or the Psalms in 30, cut where the verses even out.
Each day is ticked by hand. **Send to Dates…** writes the plan as one task a
day in an `.ics` file that GRT Dates opens; tick the tasks there, and **Update
from Dates…** reads the same file back and marks those days read.

**Library** shows what the installed material says about the selected verse,
or the first one in view: its cross-references, each opening a preview of the
passage in your translation, and the chosen commentaries, up to four side by
side, each stepping from one comment to the next. Below them, **In the
dictionaries** lists the entries of Easton, Smith or Nave that cite the verse.
With the packs installed, the same tab shows how the verse is numbered in each
translation when the numbers differ, the variants of the Greek editions behind
a New Testament verse, the parallel passages of the other Gospels side by side
in your translation, and the places named in the chapter. **Study sheet…** puts
the passage, your notes on it, the commentaries shown, the variants and, for up
to ten verses, the Greek or Hebrew words on printable pages, and **Send to
Paper…** saves the same sheet as a `.fodt` document that GRT Paper opens.
**Send to Graphs…** saves the verse and its cross-references as a canvas that
GRT Graphs opens; the Notes tab does the same for your notes and their links.

Dictionaries are looked up by headword; a lexicon numbered by Strong also by
`G26`, by `26` or by the Greek word. **Map** shows the places of the chapter
on an outline of the lands of the Bible, from Spain to Persia; a place opens
with every verse that names it, and any place can be found by name. **Timeline**
lists the dated events of the Bible in order and marks those of the chapter.
Books are read by section, and the **Installed** tab lists every module with
its kind, language, licence, source, the file it came from and who signed it.

**Print** lays the chapter, the selected verses, the comparison or all your
notes on pages of a fixed size, A4, A5 or Letter, with a header of our own and
page numbers, and shows them before anything is printed. On Linux the pages go
to GTK's print dialog with the paper already set; on Windows to the system's.

## On a phone

The Android build is the same program on a smaller screen: the tools sit in a bar
along the bottom, a sideways swipe turns the chapter, and the back button closes
whatever is open before it leaves the app. The first start takes a few seconds,
while the texts are unpacked from the package into the app's own storage.

It asks Android for no permission at all, the internet included, so the system
itself will not let it open a connection. A video link is handed to your browser
or video app, which has its own. Nothing is copied to a Google account either:
backup is off, and your `.grt` file is exported from Settings as anywhere else.

Two things work differently from the desktop. A SWORD or USFM folder cannot be
chosen, only a file, because Android hands over single documents. And the file
picker offers every file, since it filters by media type and `.grtb` and `.grt`
have none. Printing goes to Android's print service, which also saves a PDF.

## Installing modules

Library, then **Installed**: **Install a .grtb file…** takes a module as it is;
**Convert a SWORD or USFM module…** reads a SWORD module of any of the five
kinds (the ZIP CrossWire distributes, or its folder) or USFM files (a ZIP, a
folder or one file). The program suggests the verse numbering that fits, and
offers a commentary made mostly of references as cross-references. Strong's
numbers and morphology in an imported Bible are kept in the module for the
study of the original languages. Nothing is downloaded: you choose a file
already on your computer, and you are responsible for the right to use it.
Every step, on every system, is in [MODULES.md](MODULES.md).

## The video section

The catalog lists 4,675 videos from five Catholic channels, sorted into three
categories:

| Channel | Videos |
|---|---|
| [The Counsel of Trent](https://www.youtube.com/@TheCounselofTrent) | 613 |
| [Jesus and Whatnot](https://www.youtube.com/@Jesus.andwhatnot) | 146 |
| [Nicholas Bowling](https://www.youtube.com/@NicholasBowling) | 335 |
| [Distinguo](https://www.youtube.com/@Distinguo) | 25 |
| [Matt Fradd, Pints With Aquinas](https://www.youtube.com/@pintswithaquinas) | 3,556 |

**Debates** holds debates, rebuttals and replies to critics; **Doctrine** the
teaching of the Church, from the sacraments and Mary to the papacy and moral
questions; **Theology** everything else. The sorting reads titles, so a video
can land in the wrong place: change its `category` in `catalog/catalog.json`
and the correction survives the next refresh. A video whose title names a
passage, such as "James 2", also appears on that chapter. Finer topics, such as
Scripture, Mary and the saints, the sacraments or the moral life, are read from
the titles as well, and filter the list.

Any video can be linked to the verses you have selected, and then shows as a
small mark beside them; videos can also be kept in lists of your own. Both are
saved in your `.grt` file.

GRT Bible is not affiliated with any of these channels. The list is one
reader's selection, made from what the channels publish in the open; none of
them has been asked, told, or has agreed to anything, and none of them has any
say in what is listed here.

The catalog is a `.grt` package holding a JSON list, and optionally
thumbnails, so the screen never fetches anything. Shorts are left out, and so
are thumbnails and descriptions, which belong to the channels.

To refresh it from the channels in `catalog/channels.json`, then package it:

```bash
node scripts/collect-videos.mjs
cargo run --release -p grtb-convert -- catalog catalog -o catalog/videos.grt
```

The collector reads the channels' public pages, as a browser would. It is a
tool for whoever keeps the catalog and is not part of the program; so is
`node scripts/check-videos.mjs`, which lists the links that no longer answer.

## Where things are

| What | Linux | Windows | Android |
|---|---|---|---|
| Your file, `user.grt`, and installed modules | `~/.local/share/org.grt.bible/` | `%APPDATA%\org.grt.bible\` | inside the application |
| Settings | `~/.config/org.grt.bible/settings.json` | `%APPDATA%\org.grt.bible\settings.json` | inside the application |
| The translations that come with it | inside the package | inside the package | unpacked out of the package at the first start |

Export in Settings writes that same file wherever you choose, and importing one
replaces what is there. **Merge…** reads another copy, from your phone for
instance, and joins the two item by item: of each note, highlight, bookmark,
list, kept search and reading plan the later change wins, and what was deleted
on one side stays deleted. Once a day, and before every import, merge or
restore, a copy of the file goes to `backups/` beside it; the last ten are
kept, and **Earlier copies…** puts one back. What you wrote after that copy comes
back at the next merge, if another device still holds it. Building the program
from source, and what the `.grtb` files are made from, are in
[INSTALL.md](INSTALL.md).

## Checking the claims

```bash
./scripts/check-build.sh target/release/grt-bible
./scripts/check-network.sh target/release/grt-bible
```

The first reads the release binary for build paths, addresses outside
[scripts/allowed-strings.txt](scripts/allowed-strings.txt), telemetry libraries
and debug symbols. The second runs the program under `strace` and lists every
address it connects to.

```bash
./scripts/check-apk.sh
```

reads the package a phone would get: the permissions it asks for, which should be
none, and its library the same way.

```bash
./scripts/check-weight.sh
```

checks the binary, the packages built here and each study pack against
[scripts/weight-budget.txt](scripts/weight-budget.txt), then opens every module
and reads from each, and checks the time and memory that took.

```bash
cargo deny check
cargo audit
npm audit
```

check every Rust and npm dependency for known vulnerabilities, licences and
sources; [deny.toml](deny.toml) names the few advisories that pass and why, all
of them crates Tauri's GTK 3 and D-Bus stack brings in. CI runs them on every
push, every Monday, and before every release.

```bash
./scripts/check-reproducible.sh
```

builds the release binary twice, in two target folders, and fails if the two
differ by a byte.

Each release carries a CycloneDX SBOM per system, written by
[scripts/sbom.py](scripts/sbom.py): every crate with its licence and checksum,
every module with its hash. `SHA256SUMS.sig` is signed with the pack key on the
maintainer's machine and checks against [release-key.pem](release-key.pem):

```bash
openssl pkeyutl -verify -pubin -inkey release-key.pem -rawin -in SHA256SUMS -sigfile SHA256SUMS.sig
```

```bash
python3 -I scripts/check-lectionary.py <folder of pages>
```

compares the computed lectionary with the daily pages of the Italian bishops'
conference, saved from chiesacattolica.it/liturgia-del-giorno as `YYYYMMDD.html`.
For the liturgical year from Advent 2025 to Advent 2026, the readings agree on
all 348 days the site shows; 8 pages carry another day's readings, a slip of
the site, and 8 have none. The pages are not in the repository.

```bash
cargo test --workspace
npm test
./scripts/preview.sh
```

293 tests cover the reference parser, the versification tables, the module and
user file formats, a user file written by every earlier version, the merging of
two copies, the SWORD readers for every kind of module, the morphology
codes and the search grammar, archives and markup built to break the importer,
and the interface running against a stubbed backend. One of them counts forms
straight from the MorphGNT files and checks that a morphological search over
`SBLGNT.grtb` finds the same number. The preview serves the real interface in a browser, with a few
chapters of every module and of the study packs, so it can be looked at
without building.

## Limits

- The Windows build has never been run by a person. It compiles, the workflow
  produces it, and what it shares with Linux is covered by the tests. Treat it as
  one to try rather than one to rely on, and say so in an issue if it misbehaves.
- The phone build is Android only. An iPhone one needs a Mac to compile.
- The Septuagint stops where Brenton's text stops, and Nestle 1904 is the New
  Testament alone. What a translation lacks is listed and greyed out rather than
  hidden.
- A highlight and a bookmark belong to a verse. A note can belong to words
  inside one verse; in another translation, where other words are used, it
  stays on the verse.
- The first search through the commentaries, dictionaries and books builds
  their word index, once. With every pack installed that takes under 3 seconds
  on the computer it was measured on, and the indexes take about 100 MB of
  cache, most of it for the packs of the Fathers; they keep word positions, so
  that a phrase in quotes can be found.
- The apparatus is that of the SBLGNT: it sets editions side by side, not
  manuscripts. Tischendorf's apparatus, which names the manuscripts, has no
  free digital edition.
- The places come from Theographic, which takes most positions from
  OpenBible.info; many are rough, and some are disputed. The dates of the
  timeline follow a traditional chronology built from the Bible, close to
  Ussher's, and are not those of most historians for the earlier periods.
- The Eusebian canons come as Kevin P. Edgecomb typed them: 15 of the 1,169
  sections are missing from the tables or sit in another canon, among them
  Matthew 5:2-3, so those verses show no parallels.
- Differences are marked word by word between translations of one language;
  between languages the comparison is left to the reader.
- The study sheet adds the words of the original only for up to ten verses.
- The Hebrew text shows the qere where a word is written one way and read
  another; the ketiv is not shown.
- Thayer's Greek lexicon is not among the packs: CrossWire does not publish it.
  Abbott-Smith and Strong's cover the same ground.
- Hebrew glosses come from the lexical index of the Open Scriptures project and
  are short: Brown-Driver-Briggs has the full entry.
- The video catalog is sorted by reading titles, so a video sits in the wrong
  category until someone corrects it.
- The calendar is that of Italy, with the Epiphany on 6 January and the
  Ascension and Corpus Christi on Sunday. Readings are those of the Lectionary
  of 1981 as the Lectio project lists them, with the Italian Lectionary's own
  readings for three Marian memorials and the three Masses of All Souls. Where
  the Italian Lectionary adds a verse at the start, as Ez 33:1 before 33:7-9,
  the reference here leaves it out. Optional memorials keep the weekday's
  readings, and offer their own where they have them.
- Only the Mass is covered. The psalms of the Liturgy of the Hours are not:
  no free source lists the four-week psalter.

## People

- Max Hughes ([MaxHughesAnCap](https://github.com/MaxHughesAnCap)), creative collaborator.
- [sofialas](https://github.com/sofialas), design.

## Licence

MIT. See [LICENSE](LICENSE). The texts are in the public domain. The
versification data derived from Paratext is MIT, United Bible Societies; the
chapter and verse counts the SWORD importer needs were read from CrossWire's
canon tables. The study packs' licences are listed under Study packs. The
calendar and lectionary data in `crates/grtb/data/liturgy.json` come from the
Liturgical Calendar API, Apache-2.0, and from Lectio, MIT; their notices are in
[crates/grtb/data/LITURGY-NOTICE.txt](crates/grtb/data/LITURGY-NOTICE.txt). The font for dyslexic
readers, Atkinson Hyperlegible, is the Braille Institute's, under the SIL Open
Font License: [src/fonts/OFL.txt](src/fonts/OFL.txt).
